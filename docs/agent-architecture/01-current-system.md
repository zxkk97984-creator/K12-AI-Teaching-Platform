# 现有系统逆向分析

## 证据与当前部署状态

| 证据 | 观察 | 可以据此判断 |
| --- | --- | --- |
| 当前工作树 | `main`，HEAD `50e1715`，带已有未提交改动。分析以 `frontend/src/main.tsx`、`backend/app/main.py` 和实际实现为入口 | 当前源码支持的行为与依赖 |
| 本地资产 | `knodo-assets-1.0.0` 校验通过。清单记录 `PACKAGED / NOT_DEPLOYED`，目标和远端模型字段为空 | 预期交付的角色、提示词、Skill、知识包和契约 |
| 启动配置 | 本机私有配置的模式是 `knodo`，有服务地址及凭据，初始化 Designer 目标已填写，兼容 Tutor 初始化目标为空 | 首次初始化可用的配置。现有数据库若已注册目标，优先读数据库 |
| K12 开发服务 | 本仓库的 `k12r1` API、Worker、开发库和测试库已停止。现场另有其他项目的容器 | 本轮缺少当前 K12 数据库中教师注册表的实际启用、版本和路由证据 |
| Knodo 已配置的教研空间 | 两个已有读取接口均返回 HTTP 200。服务返回 `memoryEnabled=false`、`memoryPluginEnabled=false`。列表返回 8 个空间插件条目，其中按名称识别到 `k12-assessment-author` 和 `k12-content-author` | 该教研空间当前的记忆开关和空间级绑定。Designer 个人技能、出题时是否调用、课堂空间的相关状态均待补证据 |

Knodo 网页访问受浏览器连接阻塞。课堂空间的工作指引、模型与 Agent OS、各助手个人绑定、知识库实际导入范围、工具授权以及平台内工作流仍待后台页面确认。进入页面后优先核对小学教师与课堂空间，再核对初中、高中、记忆助手和 Designer 的差异。注册的 Bot ID、PAT、学生消息与原始对话数据均无需进入调研文档。 [接入指南](../../docs/integrations/knodo/DEPLOYMENT_GUIDE.md) · [平台读接口与提示词模板](../../backend/app/modules/ai/router.py#L88) · [Compose 服务](../../compose.yaml)

## 运行总图

```mermaid
flowchart LR
    UI["React 页面和桌宠"] --> K12["K12 FastAPI"]
    K12 --> DB[("PostgreSQL，课程、学习状态和任务")]
    DB --> W["教学与出题 Worker"]
    DB --> M["自动记忆 Worker"]
    W --> G["AgentGateway，契约校验"]
    K12 --> G
    G --> KN["Knodo Bot Chat"]
    M --> E["独立提取适配器"]
    E --> KN
    KN --> T["三位 Tutor"]
    KN --> D["Designer"]
    KN --> C["Memory Curator"]
    W --> L["本地三种只读查询"]
    L --> DB
    W --> R["独立 CodeLab Runner"]
    K12 --> R
```

运行时从 K12 配置读取路由与目标，打包资产由管理员通过平台配置入口绑定。当前主分派者是 K12 后端。可见功能中，模型回答和后端业务状态通过任务契约连接。 [API 装配](../../backend/app/main.py#L59) · [任务分派](../../backend/app/jobs/worker.py#L85) · [提取入口](../../backend/app/modules/ai/extraction.py#L55)

## Agent 角色、提示词与 Skills

| 仓库角色 | 调用方与任务 | 人设和关键行为 | 声明的 Skill 或知识依赖 |
| --- | --- | --- | --- |
| 小学 Tutor | `TEACH_TURN`、`CODE_FEEDBACK`。覆盖小学 1–3 和 4–6 年级 | 低段一次讲一个观察，多用生活例子。高段从现象引出规则和术语 | `k12-teaching-core`，课堂知识包和后端本轮授权材料 |
| 初中 Tutor | 同两个操作，7–9 年级 | 关联现象、算法步骤和代码，分解问题并引导说明理由 | 同上 |
| 高中 Tutor | 同两个操作，10–12 年级 | 解释假设、边界、推理与反例，按照实际基础调整深度 | 同上 |
| Designer | `QUIZ_DRAFT` 题稿。另有 `LESSON_PACKAGE_DRAFT` 课程规格协议和 fixture 流程 | 内部教研角色，生成规定类型和数量的题目、答案、解析和分级提示，或受控课件草稿。业务层决定审核与发布 | `k12-assessment-author`、`k12-content-author`，输入为本轮课程版本、目标和授权资料 |
| Memory Curator | `MEMORY_EXTRACT`，独立记忆 Worker | 从学生明确陈述提取候选事实和低成本会话摘要，要求引用源消息。偏好、兴趣、目标、计划等属于可管理的个人上下文 | 独立 prompt 和提取契约。提取、持久化与召回分属不同步骤 |

表内的角色和 Skill 对应关系来自本地清单。兼容旧 Tutor 可作为初始默认路由，注册表也允许已配置的教师条目和 `*` 路由，因此最终运行 Bot 数由数据库决定。Tutor、Designer、Curator 由 FastAPI 或 Worker 各自直接调用。资产的 `native_subagents_required=false`，主分派职责在后端，课堂、出题和记忆链无原生子 Agent 前置依赖。三套教师模板都声明支持代码反馈，当前 CodeLab 学生端的可信编程题面向初中和高中。 [本地角色与依赖](../../platform/knodo/deployment-manifest.json) · [注册表初始化和解析](../../backend/app/modules/ai/service.py#L42) · [功能入口](../../README.md)

### 本地资产如何装到 Knodo

| 本地路径 | 对应的配置入口 |
| --- | --- |
| `platform/knodo/tutor/v1/stages/`、`designer/v1/system-prompt.md`、`memory/v1/system-prompt.md` | 分别配置到 AI 成员的系统提示词。课堂空间另有一段适用于三位教师和记忆助手的共用工作指引模板。 |
| `platform/knodo/skills/` | `scripts/package-knodo.py` 生成单独 Skill ZIP 与完整 Plugin ZIP。课堂可共享教学 Plugin，教研使用出题、内容制作 Plugin。上传、绑定、实际每轮执行需要不同证据。 |
| `platform/knodo/bundles/classroom/` | 课堂空间知识包的交付内容。每项有来源标识、学段、版本和哈希。Designer 的答题私有边界及课程包历史快照独立维护。 |
| `contracts/`、`platform/knodo/contracts/` | 根目录管理业务契约。部署包内契约副本与 Skill `references/` 供配置、提示词和离线校验用。 |
| 本地 `/admin/ai` | 将平台 AI 成员和工作空间登记到 `AIConfiguration` 的版本化 JSONB。路由由操作与学段选已启用助手。新教师和记忆助手路由要求显式确认共享空间两套原生记忆关闭。管理页可分别读取空间配置、查看本地提示词模板和发起合成协议探测。 |

[配置操作](../../docs/integrations/knodo/DEPLOYMENT_GUIDE.md#L46) · [打包脚本](../../scripts/package-knodo.py#L419) · [注册表模型](../../backend/app/modules/ai/models.py#L10) · [配置约束](../../backend/app/modules/ai/schemas.py#L45) · [私有资料边界](../../platform/knodo/bundles/designer-private/BOUNDARY.md)

一次实际调用涉及几层配置。部署指南建议课堂空间放共用工作指引，助手分别有系统提示词，空间 Plugin 与个人 Skill 合并。仓库里三份教师完整提示词只在教师定位段存在差异。它们共用输入、输出、适龄、来源、动作和只读查询规则。 [小学教师](../../platform/knodo/tutor/v1/stages/primary.md) · [初中教师](../../platform/knodo/tutor/v1/stages/junior.md) · [高中教师](../../platform/knodo/tutor/v1/stages/senior.md)

- `k12-teaching-core` 规定按学段讲解、处理 `ENTER/RESUME`、生成提示、检查本轮引用和动作，并提供查询回合用的响应参考。 [教学 Skill](../../platform/knodo/skills/k12-teaching-core/SKILL.md)
- `k12-assessment-author` 规定单选、判断和排序的答案约束，每题带知识目标、来源、三级提示和私有解析。 [题稿 Skill](../../platform/knodo/skills/k12-assessment-author/SKILL.md)
- `k12-content-author` 规定课件活动和受限动画模板，待制作的文件只作为资源需求。真实操作覆盖范围仍以应用的课程包模式检查为准。 [课件 Skill](../../platform/knodo/skills/k12-content-author/SKILL.md)

三份 Skill 的交付树是 `SKILL.md` 与参考资料。Knodo 单 Skill ZIP 和含 `.claude-plugin/plugin.json` 的 Plugin ZIP 服务于不同上传入口。实际加载版本和每轮触发仍需远端配置或执行迹证。 [Skill 交付结构](../../platform/knodo/README.md#L25)

网关还把操作要求和序列化的业务请求放入 user 消息。当前工作树的 `TEACH_TURN`、`CODE_FEEDBACK` 和 `QUIZ_DRAFT` 也携带冻结的输出 Schema，应对远端 Skill 版本漂移。教学最终回复缺少服务端关联字段时，适配器仅用本轮请求补齐这四项，发现冲突则拒绝。记忆链有独立内嵌指令和 JSON 解析，支持一个完整 JSON 围栏。应以 [业务契约](../../contracts/README.md) 和 [应用学段策略](../../backend/app/modules/learning/policy.py) 为维护源，资产的 `stage-policy.json` 提供风格参考。 [当前报文适配](../../backend/app/integrations/knodo/wire.py#L215) · [记忆提取器](../../backend/app/modules/ai/extraction.py#L11)

## 教学请求的完整调用链

```mermaid
sequenceDiagram
    participant UI as 对话页或全局桌宠
    participant API as K12 FastAPI
    participant DB as K12 PostgreSQL
    participant W as 教学 Worker
    participant N as Knodo 教师 Bot
    UI->>API: 提交消息与页面线索
    API->>DB: 校验会话归属和章节版本，幂等入库
    API-->>UI: 202 与 run ID
    W->>DB: 领取任务，拼装授权上下文
    W->>N: TEACH_TURN，带后端选择的目标
    opt 教师提交 lookup_request
        N-->>W: 最多三项只读查询计划
        W->>DB: 按当前学生权限查询，组装卡片
        W->>N: 提供查询结果，进入 FINAL
    end
    N-->>W: 回复草稿与结构化结果
    W->>DB: 验证结果后写消息，登记记忆整理任务
    UI->>API: 订阅 run SSE，断流时轮询状态
    API->>DB: 读取当前 run 快照
    API-->>UI: 安全草稿、终态和回复卡片
```

1. **入口与授权。** 对话控制器发送消息、幂等键及可选页面快照。FastAPI 校验会话与 CSRF、本人归属及章节绑定。页面快照包括选中文字、章节、互动和练习标识等线索，后端按当前权限重建可信章节或活动版本。自由会话和章节兼容入口复用 `LessonSession`、`ConversationMessage`、`AgentRun`，在短事务保存用户消息和排队状态。 [前端请求](../../frontend/src/features/conversation/api.ts#L110) · [API 权限和场景绑定](../../backend/app/modules/teaching/router.py#L347) · [幂等实现](../../backend/app/modules/teaching/service.py#L403) · [教材场景](../../backend/app/modules/learning/study_content.py#L112)
2. **路由与上下文。** `TEACH_TURN` 由教学习惯、年级、学段、知识点、课程来源、允许动作、可信活动证据、当前问题与必要的个人上下文组成。按规则请求发题时，练习是独立路径。教师选择优先使用会话固定的教师标识，其次使用操作与学段路由，具体学段优先于 `*`。上下文还会结合教师风格、授权练习反馈和资料库可见性。学段、课程版本、个性化数据和权限由后端确定。 [任务请求](../../backend/app/modules/teaching/context.py#L214) · [Worker 上下文](../../backend/app/jobs/teaching_worker.py#L145) · [教师解析](../../backend/app/modules/ai/service.py#L124) · [学习上下文与召回](../../backend/app/modules/ai/teaching_context.py#L20)
3. **模型边界。** `AgentGateway.invoke` 校验入参、调用受控适配器、限制输出字节并校验 Schema。四个固定操作由 `operations.py` 声明。Knodo 使用服务端 PAT 发往 Bot Chat 的 `/chat/completions`，有回调的教学流走 `/chat/completions/stream`。报文指定 `workspaceId`、`permissionMode=default` 和 `includeToolResults=false`，模型由平台上的 Bot 配置决定。带 `conversationId` 的续聊由服务端选择。禁用、fixture 与 Knodo 模式独立配置。 [操作表](../../backend/app/integrations/knodo/operations.py) · [网关](../../backend/app/integrations/knodo/gateway.py#L141) · [HTTP 包装](../../backend/app/integrations/knodo/wire.py#L239)
4. **查询式工具。** 教师可返回 `k12.teaching.turn.v1` 的 `final` 或 `lookup_request`。初轮计划只允许 `COURSE_SEARCH`、`WRONG_QUESTIONS`、`LEARNING_PROGRESS`，一批最多三项。后端以租约内的本人和学段上下文在只读事务执行，带查询超时。卡片与统计来自业务结果，点击时再次授权。模型再收到一次无工具的 `FINAL` 请求。查不到、结果不可用或二次输出不合规时，后端给出查询状态卡。 [查询回合](../../backend/app/modules/lookup/rounds.py#L84) · [处理器注册](../../backend/app/modules/lookup/capabilities.py) · [点击授权](../../backend/app/modules/lookup/router.py#L15)
5. **流与提交。** 上游流与浏览器 SSE 分离。部分 JSON 的 `message_markdown` 只在满足条件的自由对话入口显示，章节课时与代码反馈等待最终验证。后端 SSE 从数据库读取运行状态及安全草稿并发心跳，前端支持轮询恢复。最终输出还要过来源、证据、动作、字数和内容边界，提交前核对租约、取消标志、记忆和策略版本。有效回复与记忆任务一同提交。 [草稿与回复](../../backend/app/jobs/teaching_worker.py#L379) · [输出校验](../../backend/app/modules/teaching/validation.py#L57) · [运行 SSE](../../backend/app/modules/teaching/router.py#L464) · [终态与消息写入](../../backend/app/modules/teaching/service.py#L654)
6. **续聊与中断。** Knodo 会话复用绑定到成功任务、同一学生和会话、目标、协议、注册修订以及当前记忆召回范围，随页时还带版本。新流缺少 `conversationId` 时，自由对话改用本地最近已成功的用户与助手消息，最多取 12 条，并受总长度和遗忘截断约束。中断、迟到结果和请求是否被上游接受属于不同情况。适配器对受理不明的请求避免自动重发。 [续聊范围](../../backend/app/modules/ai/teaching_context.py#L20) · [绑定查询](../../backend/app/modules/teaching/service.py#L627) · [本地历史回放](../../backend/app/jobs/teaching_worker.py#L583) · [HTTP 传输](../../backend/app/integrations/knodo/transport.py)

## 其余 AI 功能与确定性工作流

| 功能 | 模型的工作 | 本地流程及依赖 |
| --- | --- | --- |
| 学生自定义或章节出题 | Designer 单批生成 1–5 道普通题，给出结构化答案、解析和提示 | 桌宠出题意图与题量选择触发 `POST /quiz-generation-jobs`。后端检查本人会话、课程版本和题型，保存上下文及 `GenerationJob`。每组 1–20 道普通题，按 5 道分批，逐批检验形状、数量、来源、答案和重复题干。保留成功批次供失败补齐，全部成功后建本人私有题组，前端只读学生投影。已有 CodeLab 题按可信题目引用接入。作答、提示分级和判分由服务端依据快照。 [出题入口](../../backend/app/modules/assessment/quiz_router.py#L314) · [分批实现](../../backend/app/modules/assessment/batches.py#L29) · [学生投影](../../backend/app/modules/assessment/validation.py#L352) · [作答](../../backend/app/modules/assessment/quiz_service.py#L509) |
| CodeLab AI 编程建议 | Tutor `CODE_FEEDBACK` 解释可信运行结果并给下一步 | 独立 Docker runner 执行。正式工作流由服务器选测试并判分，公开示例不计分。AI 输入由已保存的 Grade 运行快照重建，校验本人、运行 ID 和代码哈希。反馈单独保存，隐藏用例和参考解留在可信后端。 [反馈快照](../../backend/app/modules/codelab/feedback.py) · [反馈入口](../../backend/app/modules/codelab/router.py#L1656) · [runner 说明](../../docs/operations/RUNNER_T24.md) |
| 自动个人记忆与会话摘要 | Memory Curator 从学生源消息提炼事实与摘要 | 成功教学轮触发 `MemoryTask`。独立 Worker 按学生合并任务、过滤敏感内容、发送来源和已有条目，按租约及版本接收结果。提取走独立 Knodo HTTP 适配，明确 429 最多三次尝试。回库前校验原句、归属、时间和去重，人工更正优先，遗忘清理上下文并抑制旧来源重生。 [任务处理](../../backend/app/jobs/memory_worker.py#L23) · [应用提取结果](../../backend/app/modules/memory/automatic.py#L243) · [来源验证](../../backend/app/modules/memory/provenance.py) |
| 教研课程包草稿 | Designer 协议描述讲稿、目标、活动、受控动画规格与资源需求 | 现有课程包生成仅具备 fixture 通路，真实模式在 Worker 拦截。课程包资料、渲染、审核及发布均属于已有管理域。架构迁移可保留此能力为后续验证项。 [作业执行](../../backend/app/jobs/authoring_worker.py#L68) · [Designer 指令](../../platform/knodo/designer/v1/system-prompt.md) |
| 课时阶段、下一步推荐、固定自测 | 教学模型可给阶段和下一活动建议 | 事件、阶段转换、完成条件、下一步推荐按本地规则。可信行为与评估证据控制学习状态。教材固定自测的单题参考答案通过授权接口读取，活动的“已看完”与明确完成分别记录。 [阶段规则](../../backend/app/modules/teaching/phase.py) · [推荐](../../backend/app/modules/recommendation/decision.py#L175) · [固定题答案](../../backend/app/modules/content/textbook_answers.py) · [互动接口](../../backend/app/modules/interactive/router.py) |

当前 `compose.yaml` 使用 PostgreSQL 16、API、通用 Worker、记忆 Worker 和 Web，外加约定的独立 runner。教学和学生出题可由进程内任务触发，Compose Worker 则轮询 PostgreSQL 排队记录。引用对话中的 Redis、pgvector 属于设计提案，当前链路没有这两项依赖。部署 DSH 时，优先利用现有任务恢复与权威业务数据。 [Compose](../../compose.yaml) · [Worker 轮询](../../backend/app/jobs/worker.py#L45)

## 知识、个性化和多模态的实际边界

- **课程知识。** K12 从课程发布版本、教材、资源目录和互动包提取上下文。章节问答经授权重读正文，以 `source_id/revision/locator` 标识来源并控制文本长度。普通自由对话的初始章节上下文为空，提问可显式触发课程查询。Knodo 打包课堂知识包是 6 项测试资料，包括四档 AI 入门章节及两项旧 fixture。远端实际上传、分块和检索机制待证实。 [章节知识组装](../../backend/app/modules/teaching/context.py#L38) · [课程查询](../../backend/app/modules/lookup/service.py#L157) · [知识包清单](../../platform/knodo/bundles/classroom/manifest.json)
- **学生记忆。** PostgreSQL 持有会话原文、学习事件与证据、自动记忆条目、短摘要和有版本的手写文档。当前自动记忆按本人、激活状态、时效、关键词与类别召回，摘要还核对来源。学习证据、人工管理的条目和自动整理结果有各自的来源，自动内容进入受限的 `personal_context`。现有模型接口仅抽取候选，尚未接入向量检索或 Knodo 原生 observation/recall。 [召回实现](../../backend/app/modules/memory/automatic.py#L449) · [摘要](../../backend/app/modules/memory/summaries.py#L77) · [学习证据与文档](../../backend/app/modules/memory/service.py#L392)
- **多模态体验。** 学生看到预置插图、绘本、视频、动画与 HTML 互动，也可使用浏览器语音输入和朗读。语音识别进入可编辑草稿、由学生发送文本。互动和教材场景通过版本、选区、章节、活动状态等结构化字段进入教学请求。当前对话报文发的是文本和场景数据，后端尚无学生图片、音频或视频原件直传给 Knodo 模型的链路。 [对话表单](../../frontend/src/features/conversation/ConversationComposer.tsx) · [语音识别](../../frontend/src/features/voice/useSpeechInput.ts) · [媒介与课程范围](../../README.md#L68)

## 迁移时值得处理的重复与局限

| 观察 | 影响与设计机会 |
| --- | --- |
| 存在 `AgentGateway`，但 `KnodoTarget`、`gateway_mode == "knodo"`、`remote_kind == "KNODO"` 和供应商返回字段深入路由、CodeLab、记忆、续聊和后台代码 | 替换 URL 只能覆盖一部分路径。先抽离通用调用边界，逐条接入；独立提取器和 CodeLab 真模型分支必须单独验收。 [网关类型](../../backend/app/integrations/knodo/gateway.py#L87) · [续聊查询](../../backend/app/modules/teaching/service.py#L627) · [代码反馈分支](../../backend/app/modules/codelab/router.py#L1695) · [记忆提取分支](../../backend/app/modules/ai/extraction.py#L55) |
| 三份教师共用大部分提示词，Skill、请求附加的输出 Schema 和空间指引重复表达部分约束 | 将教学共性、学段差异、任务规范和运行权限分别维护。冻结 Schema 由根契约派生，业务关联字段由服务端构造和校验。 [资产结构](../../platform/knodo/README.md) · [报文映射](../../backend/app/integrations/knodo/wire.py#L224) |
| Knodo 运行时内含提示词、模型、插件和会话等可变因素，仓库打包只能证明本地意图 | 保存自有资产版本和能力清单。以实际配置与合成请求对照迁移，保留原始业务消息，减少黑盒续聊依赖。 [部署清单](../../platform/knodo/deployment-manifest.json) · [核验边界](../../docs/integrations/knodo/DEPLOYMENT_GUIDE.md#L157) |
| 普通教学运行的来源校验检查允许的 `source_id`。查询解释分支另核对完整引用对象 | 在新接入验证 `source_id/revision/locator` 组合与本轮授权证据一致，配合人工抽样检查引用是否支持正文。形状合法与教学事实准确分开评估。 [教学校验](../../backend/app/modules/teaching/validation.py#L57) · [查询校验](../../backend/app/modules/lookup/rounds.py#L185) |
| 专题检索以已知章节、关键词、学段及资源标签为主。自动记忆按本人和类别检索 | 先以章节答疑和只读查询建立召回基线。跨文档语义召回的收益需用真实课程题验证，再决定向量索引。 [课程查询](../../backend/app/modules/lookup/service.py#L157) · [记忆召回](../../backend/app/modules/memory/automatic.py#L449) |
| Compose 通用 Worker 顺序处理教学、课程包、CodeRun 和学生出题任务。预算主要以调用次数、字节与耗时记录 | 迁移时测首字延迟、队列等待、分批耗时和用量，再决定是否为长出题任务安排并发或专用负载。 [Worker 批次](../../backend/app/jobs/worker.py#L85) · [调用用量](../../backend/app/integrations/knodo/types.py#L43) |
