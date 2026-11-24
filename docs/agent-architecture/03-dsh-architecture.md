# 霜铃 K12 本地 Agent 技术架构

设计基准为 2026-11-24 的 K12 工作树，HEAD 为 `50e1715`。现有行为与远端证据范围见 [系统调研](01-current-system.md)。本方案专供 K12。**K12 Agent 服务与 DSH Runtime 在本机运行，模型推理使用 DeepSeek API。** 接入 DeepSeek 的凭据后续通过本机运行配置提供。第一阶段使用合成账号与示例内容。

## 目标与完成条件

现有学生对话、随页教学、只读学习查询、AI 出题、CodeLab 反馈以及自动记忆逐步切换到本地 Agent 服务。切换后从同一 K12 入口使用上述功能，每个成功结果仍由当前 K12 业务规则约束。五个模型操作复用现有语义 Schema，课程包生成继续按独立功能范围验收。通过 [分阶段验收](06-migration-and-validation.md) 后，K12 核心流程可在 Knodo 不可达的环境运行。

## 系统架构

```mermaid
flowchart LR
    UI["K12 前端和桌宠"]
    Author["DSH 创造模式"]
    DS["DeepSeek API"]
    Knodo["Knodo 过渡接入"]

    subgraph LOCAL["本机"]
        Assets["版本化 Agent 资产和 K12 契约"]
        subgraph K12["K12 业务系统"]
            API["FastAPI，身份与应用入口"]
            Work["教学、出题、CodeLab 与记忆执行器"]
            Route["Agent 网关与版本化路由"]
            KB["课程、检索与只读能力"]
            DB[("PostgreSQL，业务状态与任务")]
            Runner["CodeLab Runner"]
            API --> Work
            API --> DB
            Work --> Route
            Work --> KB
            KB --> DB
            Work --> DB
            Work --> Runner
        end
        subgraph LOCAL_AGENT["K12 Agent 服务"]
            HTTP["私有 HTTP 与结构化结果"]
            Adapter["DSH 适配、校验与进程管理"]
            Runtime["受限 DSH Runtime"]
            HTTP --> Adapter
            Adapter <-->|"SDK，stdio JSON-RPC"| Runtime
        end
        Route --> HTTP
        Assets --> Adapter
        Assets --> Runtime
    end

    UI <-->|"现有 REST 与 SSE"| API
    Author --> Assets
    Runtime -->|"经裁剪的推理上下文"| DS
    Route -.->|"仅明确选中的过渡路由"| Knodo
```

| 组件 | 归属与职责 |
| --- | --- |
| K12 API 与 Worker | 身份、CSRF、资源可见性、学段策略、教师路由、课程和题目版本、任务领取、持久化、状态变更、取消、学生投影以及现有前端 SSE |
| PostgreSQL | 课程发布、学生会话、练习与学习记录、自动记忆和手写文档的事实源。现有任务表承担长任务的进度与重试 |
| K12 Agent 服务 | 验证服务调用、请求结构、目标版本和预算。绑定已登记的角色和 DSH 运行配置，规范化运行事件和结构化输出 |
| DSH Runtime | 加载教学资产与受限工具，执行 Agent 任务，调用模型。一个逻辑调用内的临时 Session 归运行时管理 |
| DeepSeek API | 提供文本推理与经过实测的视觉推理。角色指令、工作流、权限与模型选择的策略由本地资产控制 |
| CodeLab Runner | 继续独立执行学生代码与测试，K12 根据可信结果判分。反馈任务只得到业务允许的运行快照 |

## 角色和路由

**K12 的确定性路由器负责主分派。** 学生的“霜铃教师”是对话入口的人设。Tutor、Designer、Memory Curator 作为独立角色由 K12 调用。每个角色绑定版本化 Prompt、技能、模型策略和输出 Schema。

| 角色键 | 适用操作与范围 | 需要的资产 |
| --- | --- | --- |
| `tutor-primary` | 学生 `TEACH_TURN`。共用小学角色，由 `PRIMARY_LOWER` 与 `PRIMARY_UPPER` 决定步幅、词汇和例子 | 教学核心、学段策略、随页讲解、受限查询说明 |
| `tutor-junior` | 初中 `TEACH_TURN` 与 CodeLab `CODE_FEEDBACK` | 教学核心、初中角色、概念与算法示例、分层编程反馈 |
| `tutor-senior` | 高中 `TEACH_TURN` 与 CodeLab `CODE_FEEDBACK` | 教学核心、高中角色、推理条件、反例与编程反馈 |
| `designer` | `QUIZ_DRAFT` 单批题稿。后续独立开放 `LESSON_PACKAGE_DRAFT` 草稿 | 出题 Skill、题型与来源约束。课程包启用时另外加载内容编排 Skill |
| `memory-curator` | `MEMORY_EXTRACT`，处理本次合格消息和记忆候选，不依赖学段路由 | 独立提取指令、拒采规则、可核验来源和摘要契约 |

服务按 `agent_key + asset_revision` 解析已安装资产，并检查请求的操作和学段是否匹配。K12 先按已有会话的有效绑定选择教师，再按操作、学段和明确配置的默认路由选择。出题和记忆使用各自固定角色，CodeLab 只向与已验证运行快照匹配的教师发反馈任务。客户端提交的页面线索只参与上下文构建。

原生 DSH 子 Agent 留给确有多个独立子任务的教研场景。可在课程包功能单独启用后试验并行产出讲解草稿与练习候选，由 Designer 合并成草稿，再由现有教研流程校验。学生常规问题首版为单角色单次调用。课程、成绩、发布和记忆提交始终由确定性业务流程控制。角色和工作流的能力依据见 [本地角色清单](../../platform/knodo/deployment-manifest.json) · [现有路由](../../backend/app/modules/ai/service.py#L124)。

## 五个操作的调用链

```mermaid
sequenceDiagram
    participant UI as K12 对话或桌宠
    participant K as K12 API 与 Worker
    participant DB as 课程、会话和任务库
    participant A as 本地 Agent 服务与 DSH
    participant D as DeepSeek API

    UI->>K: 提交问题与场景线索
    K->>DB: 查归属、固定版本、建教学任务
    K-->>UI: 返回原有 run ID 与 SSE 入口
    K->>A: 调用 TEACH_TURN，附授权上下文
    A->>D: 执行 Tutor 推理
    D-->>A: 模型返回
    A-->>K: final 或 lookup_request
    opt 有效查询计划
        K->>DB: 执行一批受限只读查询并生成卡片
        K->>A: 同一教学任务的 FINAL 步骤
        A->>D: 按查询结果组织讲解
        D-->>A: 模型返回
        A-->>K: final
    end
    K->>DB: 校验租约、版本、来源和动作并提交
    K-->>UI: 原有 SSE 返回进度与最终答复
```

| 操作 | 确定性编排 | Agent 的决策空间 |
| --- | --- | --- |
| `TEACH_TURN` | 请求拼装、会话快照、查询允许范围、卡片、引用和动作验证。查询按现有 PLAN/FINAL 协议最多执行一批，最多三项，解释只再调用一次 | 适龄表达、解释顺序、是否建议授权查询或下一步 |
| `QUIZ_DRAFT` | 现有 `GenerationJob` 将 1–20 道普通题分成每批最多 5 道，校验来源、题型、批次数量及重复。只重做未通过批次，全部通过后生成题组和答案隔离投影 | 为当前目标和题型生成题干、选项、解答和分层提示 |
| `CODE_FEEDBACK` | CodeLab 先在现有 Runner 判定并保存。K12 从本人运行快照构造请求，绑定运行 ID 与代码哈希，反馈使用独立结果字段 | 按可信事实解释错误和给出下一步，成绩与正式运行结果由现有规则维护 |
| `MEMORY_EXTRACT` | 记忆 Worker 合并任务、筛选消息、检查租约和当前上下文版本，按原有来源、去重和遗忘规则提交 | 从合法消息提取候选事实与摘要，也可返回空数组 |
| `LESSON_PACKAGE_DRAFT` | 现有草稿版式和审核发布保留。当前 K12 真实链路尚未开放，扩展时从草稿验收起步 | 在给定章节与资源许可内生成讲解、活动和课件规格草稿 |

[现有出题分批](../../backend/app/modules/assessment/batches.py#L29) · [代码反馈入口](../../backend/app/modules/codelab/router.py#L1656) · [记忆 Worker](../../backend/app/jobs/memory_worker.py#L23) · [课程包任务](../../backend/app/jobs/authoring_worker.py#L68)

## 技术选择与取舍

| 决策 | 推荐选项与理由 | 备选与代价 |
| --- | --- | --- |
| Agent 执行 | DSH 用于资产开发与实际执行，服务内用适配器隔开版本、Preset、事件与模型设置。独立 HTTP 入口允许 API 和 Worker 共用生命周期 | K12 直接启 SDK 少一个服务进程，但各进程重复管理 DSH。纯模型客户端适合对照简单任务，需自行实现运行编排 |
| 服务框架 | Python 3.12、FastAPI、Pydantic、`httpx`，与 K12 工程一致。DSH 绑定官方 SDK，调用面只暴露自己的 HTTP 和 Schema | TypeScript SDK 更接近 Cordis 插件，可在 Python SDK 能力不够且版本验证通过时替换服务内部适配 |
| 正式状态与任务 | 复用 PostgreSQL、现有业务 Worker 和租约。Agent 服务保持无业务状态，容易替换或重启 | Redis 与外部工作流引擎在现有任务负载不足以支撑交互时再评估，届时还需处理数据与失败恢复 |
| 节点工作流 | 用已有 Python 服务明确控制业务步骤。可选 Agent 协作仅生成候选 | DSH 插件流程可用于内容研究与审阅，迁移成本集中在工具边界和执行轨迹 |
| 教学上下文与工具 | 优先使用后端上下文注入与只读能力。API 首版用 JSON，浏览器维持 K12 SSE | MCP 和内部流式可以分别扩展。直接给模型通用工具会增加权限、重试和审计面的成本 |
| 知识检索 | 首版为现有章节、课程目录与关键词。扩展范围以检索用例证明，同库按需采用 pgvector | 单独向量库适用于索引负载和隔离确有需求的场景，额外维护同步与权限数据 |
| 模型 | 以 DeepSeek API 作为首发推理端，按任务配置模型别名与预算。模型 ID 由版本化服务配置解析 | 未来可接同能力接口的其他服务或本地推理，需重新验证响应特征、上下文预算、延迟与数据政策 |

接入细节见 [运行配置与 API 契约](04-runtime-and-api.md)。课程知识、记忆、工具和安全设计见 [数据与工具](05-data-tools-and-safety.md)。
