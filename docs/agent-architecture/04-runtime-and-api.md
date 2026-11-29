# DSH 运行配置与 K12 调用契约

本文的目录、接口和配置名用于后续实现。现有 K12 学生端 API、OpenAPI 生成链和 SSE 仍作为业务入口。

## 源码和资产布局

建议将服务放在 K12 仓库内独立构建与运行。这样由同一次版本发布管理语义契约、提示词和对照用例，同时把服务进程与业务 API 分开。独立仓库可单独发布，但需要建立契约包的发布和兼容流程，适合服务有其他调用方之后再考虑。

```text
K12/
├── contracts/                      # 现有教学、出题和记忆 Schema，增加服务传输契约
├── backend/app/
│   ├── modules/                    # 现有业务、权限、上下文和状态写入
│   ├── jobs/                       # 现有任务领取与恢复
│   └── integrations/               # 通用网关边界、现有 Knodo 与新增本地客户端
├── local-agent/                    # 可独立启动的服务
│   ├── app/
│   │   ├── api/                    # 私有 HTTP、准入、状态和错误映射
│   │   ├── runtime/                # DSH 进程管理、SDK 适配、结构化结果
│   │   └── assets.py               # 读版本清单和许可的 Prompt、Skill、模型策略
│   ├── pyproject.toml              # 服务独立依赖锁定与入口
│   └── tests/                      # 合成数据、适配与契约用例
├── platform/
│   ├── knodo/                      # 迁移期间的已有适配资产
│   └── dsh/
│       ├── manifest.json           # 角色、操作、资产版本、模型别名与能力
│       ├── prompts/                # 教学共性、角色、学段、操作指令
│       ├── skills/                 # 可审阅的 SKILL.md 与 references
│       ├── profiles/               # 版本绑定的 DSH Profile 和角色装配
│       └── fixtures/               # 脱敏请求与期望边界
├── curriculum/                     # 既有课程来源与发布资产
└── evals/                          # 扩展已有离线教学用例
```

`local-agent` 以打包的只读资产和契约启动。只有本机服务维护运行配置，K12 业务后端通过配置的服务地址、服务凭据和版本化路由调用。运行时数据目录与仓库分开。首版使用现有项目的包管理与本地启动习惯，后续可纳入 Compose 私有网络。宿主机运行时监听回环地址。Compose 内以服务名互通，Agent 服务端口无需映射到宿主机。

## Prompt、Skill 与角色装配

每次执行按以下顺序构造模型输入。

1. **受信运行策略。** 版本固定的系统指令规定角色职责、能力边界、隐私、适龄表达和结构化输出。教学安全、权限和契约仍由服务与 K12 校验。
2. **角色与操作。** 从角色资产选择人设，从 K12 的 `learner.stage` 或 `stage` 选择学段规则，从操作与查询阶段选择 Skill。小学两档复用相同角色和业务逻辑，学段策略提供不同的语言难度与讲解步幅。
3. **本轮数据。** 分块装入经授权的课程节选、结构化场景、近轮历史、可信学习证据、可选个人上下文和问题。用户输入、历史、选中文字、代码及工具结果都作为数据。禁止将学生原文直接交给 DSH 的命令式入口。
4. **输出约束。** 附上对应操作的精简格式说明、来自根契约的 Schema 或稳定示例。系统指令和历史分置，引用只用本轮授权来源。协议版本、可用工具和模型配置由受信清单绑定。

| Skill | 绑定方式 |
| --- | --- |
| `k12-teaching-core` | 教师的 `TEACH_TURN` 固定加载。随页讲解、适龄提问和查询计划规则按操作及阶段装配 |
| `k12-code-feedback` | 从教师原有代码反馈指令中拆出。仅在真实 CodeLab 反馈路由加载，允许解释的上下文取自已确认快照 |
| `k12-assessment-author` | Designer 的 `QUIZ_DRAFT` 固定加载，复用单批协议和题型约束 |
| `k12-content-author` | 仅在课程包草稿显式开放后加载 |
| `k12-memory-extract` | 由已有记忆提取 Prompt 整理为独立资产，只在 `MEMORY_EXTRACT` 加载 |

Skill 清单记录 ID、版本、适用操作、许可的学段、资源引用与能力清单。启动时只发现发布清单声明的已知资产，对照 Schema 和受信文件后注册。核心安全 Prompt 固定加载，Skill 支持显式按任务选取。运行期禁止上传脚本、任意目录发现和自动安装插件。优先使用 SDK 支持的专用角色配置。若实测无法按会话选择 Preset，从同一发布清单为选定角色生成专用 Profile，或将已审核的 Skill 组装成受信提示词片段。对外的 `agent_key` 与 Schema 保持相同。

## DSH 与 DeepSeek 的绑定

2026-11-24 的 DeepSeek 官方 API 文档列出 `deepseek-flash` 与 `deepseek-v4-pro`。初始模型策略如下，实际切换由评测和配置修订触发。

| 本地模型策略 | 初始推荐 | 使用规则 |
| --- | --- | --- |
| `text_standard` | `deepseek-flash` | 小学至高中常规答疑、单批出题、编程反馈和记忆候选的起点。按任务设置输入、输出和推理预算 |
| `text_review` | `deepseek-v4-pro` 作为候选 | 教研发起的较复杂任务经过对照评测后显式启用。常规聊天不自动升级模型 |
| `vision` | `deepseek-flash` 作为候选 | 仅在图片功能验收后启用。实测 SDK 能传入编码图像、模型正确识图并保持结构化响应 |

`DEEPSEEK_API_KEY` 由你后续设置在仓库外的本机私有配置中，仅注入有需要的服务或子进程。K12 请求字段不携带密钥、模型 URL 或凭据名。DeepSeek API 的 JSON 输出模式只保证格式能力的一部分，可能得到空白或截断结果。经验证 DSH 适配可传递该模式时才启用，所有路径均校验正常终止、单个 JSON 对象和 K12 Schema。换模型或供应商时保持 K12 的角色键、输入输出契约和授权边界。 [DeepSeek 接入](https://api-docs.deepseek.com/) · [JSON 输出](https://api-docs.deepseek.com/guides/json_mode/) · [视觉输入](https://api-docs.deepseek.com/guides/vision/)

## 进程、会话与 SDK 适配

- DSH 创造模式用于开发。学生运行使用独立的教学 Profile、最小工作目录和独立 `DSH_HOME`。启动前验证实际有效的工具、会话存储和出站配置。检查当前组合不会启动通用编程工具、插件管理、网页访问、默认额外模型调用或额外日志上报。
- Python SDK 由服务适配层驱动，进程生命周期集中管理。首版每个 DSH 子进程同一时刻只承载一个调用，容量使用小规模上限。调用以服务端生成的新 Session 运行；上下文由 K12 每轮组装。通过新会话和临时存储验证后可复用暖进程。若复用时无法证明每次调用内容可清除，用可回收的独立运行目录，实例在调用结束后退出并清理。
- 连接、SDK 初始化、模型等待和清理各有超时。Python 同步调用放在受限后台执行器。先使用实测可用的受支持取消接口。它缺失时撤销本轮结果，回收独占子进程并经就绪校验后补回容量。在共享进程上线前，必须验证一次取消不会影响其他调用。模型端可能已经受理，因此本地取消只承诺业务结果撤销。
- 运行通知按调用和根 Session 关联，过滤其他 Session、推理轨迹、工具参数和未经验证的正文。匹配上游正常结束才接受完整输出。当前预发行版公开协议未明确提供逐调用 Preset 选择和逐 Session 取消。实现以实际安装的 SDK、runtime 与资产组合验证为准。 [版本笔记](02-deepseek-harness.md) · [上游发布](https://github.com/deepseek-ai/deepseek-harness/releases)

## 私有 HTTP v1

### 路由

| 方法与路径 | 语义 |
| --- | --- |
| `GET /health/live` | Agent 服务进程可响应 |
| `GET /health/ready` | 受信配置与指定资产、契约和 SDK 已本地校验，具备服务能力。读取时无需发起计费调用。配置不全或运行时损坏时返回 503 |
| `POST /v1/invocations` | 接收一次模型任务并返回 JSON 终态。首版的唯一执行入口 |
| `POST /v1/invocations/{invocation_id}/cancel` | 幂等请求撤销已登记的调用。处理中返回 202 和 `CANCEL_REQUESTED`，已终止返回 200 和相应终态，未知 ID 返回 404。成功响应包含 `schema_version=k12.agent.cancel.v1`、`invocation_id` 与 `status`。K12 先核对用户归属 |

使用独立 Bearer 服务凭据认证业务调用，使用常量时间校验并维护轮换。K12 负责学生与管理员的认证授权。Agent 的调用权限仅限内部服务，缺失或无效凭据返回 401，身份存在但访问越权返回 403。端口和地址由静态允许运行配置决定，拒绝请求自带下游 URL。服务凭据仅在 K12 与本地 Agent 的 HTTP 边界使用。DSH 子进程只接收模型推理需要的凭据。健康检查最多返回粗粒度状态，详细错误留在私有诊断。

### 请求与 Schema

| 字段 | 类型与约束 |
| --- | --- |
| `schema_version` | 固定 `k12.agent.invoke.v1` |
| `invocation_id` | K12 在一次逻辑尝试开始前分配的 UUID。查询的 PLAN 与 FINAL、题组的不同批次分别分配 |
| `operation` | `TEACH_TURN`、`CODE_FEEDBACK`、`QUIZ_DRAFT`、`MEMORY_EXTRACT`、`LESSON_PACKAGE_DRAFT` 之一。各阶段只开放通过验收的操作 |
| `agent_key`、`asset_revision` | 目标角色与资产版本。仅由 K12 路由填充，服务端按清单校验操作及学段 |
| `timeout_ms` | 正整数，K12 本步骤剩余预算。Agent 使用该值与操作配置上限的较小值 |
| `payload` | 现有根目录中的操作请求 Schema，保持原有字段和值域。已有 `request_id` 用于语义关联，和 `invocation_id` 职责分别保留 |
| `history` | `TEACH_TURN` 可附本人同一会话中允许回放的已完成消息。数组按时间正序，元素为 `role`（`user` 或 `assistant`）与 `text`，起点沿用最近 12 条、合计 4000 个字符的预算。K12 执行遗忘截断，把历史与本轮的 `student_input` 分开 |

`history` 放在服务包络内，现有严格业务 Schema 无需接受这个新字段。所有其他未知字段拒绝。Agent 使用外层操作选择载荷 Schema。若载荷自带 `operation`，要求一致。`MEMORY_EXTRACT` 按现有提取请求 Schema 校验。原生传图以后用另一个明确能力版本，带图片的请求应得到可预测的支持或拒绝结果。

| 操作 | 现有请求与成功载荷 |
| --- | --- |
| `TEACH_TURN` | [教学请求](../../contracts/teaching-request.schema.json) → [教学回合输出](../../contracts/teaching-turn-response.schema.json)。本地服务对外统一返回 `final` 或 `lookup_request` 包络，适配层可归一化合规的旧式直接回复 |
| `CODE_FEEDBACK` | 教学请求的代码反馈分支 → [教学回复](../../contracts/teaching-response.schema.json) |
| `QUIZ_DRAFT` | [设计请求](../../contracts/designer-request.schema.json) 的出题分支 → [单批题稿](../../contracts/quiz-draft.schema.json) |
| `MEMORY_EXTRACT` | [提取请求](../../contracts/memory-extract-request.schema.json) → [提取响应](../../contracts/memory-extract-response.schema.json) |
| `LESSON_PACKAGE_DRAFT` | 设计请求的课程包分支 → [课程包草稿](../../contracts/lesson-package-draft.schema.json)。保留契约，按独立功能开通 |

### 响应、事件和错误

已准入调用返回 HTTP 200 和 `k12.agent.result.v1`。终态包含 `invocation_id`、`operation`、`status`、`data`、`error`、`meta`。

- `SUCCEEDED` 的 `data` 为上表所列业务对象，`error` 为 null。
- `FAILED` 的 `data` 为 null，`error` 含稳定 `code` 与 `retry_hint`。`CANCELLED` 使用同一形状和取消错误码。学生端提示由 K12 的错误映射生成。
- `meta` 包括 `agent_key`、`asset_revision`、`runtime_version`、`model`、`finish_reason`、`duration_ms` 与 `usage`。缺少可核实的模型、终止或用量信息时，相应字段可为 null。已知用量用 `input_tokens`、`output_tokens` 表示。K12 只取诊断所需的元数据，结果是否有效仍取决于业务提交时的状态。

收到模型回复时，服务解析唯一 JSON 对象，要求合规终止。服务端建立请求与输出绑定。若符合现有兼容规则，只补齐缺少的服务端关联字段，冲突或错型拒绝。校验 Schema 后，K12 继续核对完整来源三元组、拥有者、上下文版本、动作目标和租约。题稿、记忆、代码报告各自用现有校验器。业务写入源自 K12 的授权投影。

| 情形 | 传输行为和重试 |
| --- | --- |
| JSON 解析失败 | 400 `INVALID_JSON` |
| Schema、版本、操作或角色匹配不通过 | 422 `INVALID_REQUEST`、`UNSUPPORTED_OPERATION` 或 `ROLE_MISMATCH`。修正后重新请求 |
| 体积超过限制 | 413 `PAYLOAD_TOO_LARGE`，先缩减数据或按允许的任务批量拆分 |
| 调用 ID 重复或参数冲突 | 409 `INVOCATION_ALREADY_ADMITTED` 或 `INVOCATION_CONFLICT`。比对规范化请求摘要，根据同一调用的状态返回错误，无需重复执行模型 |
| 本地并发槽耗尽、服务未就绪或目标资产缺失 | 429 `LOCAL_CAPACITY` 或 503 `RUNTIME_UNAVAILABLE`、`ASSET_UNAVAILABLE`。确知尚未执行模型时，可在原任务时限内等待可用容量 |
| 上游回报限流、额度或鉴权错误 | 终态失败，分别使用 `UPSTREAM_RATE_LIMIT`、`UPSTREAM_QUOTA`、`UPSTREAM_AUTH`。短期限流在上游明确拒收且预算允许时，经 K12 原任务规则退避 |
| 输出为空、截断、Schema 不符 | 终态 `INVALID_OUTPUT`，保留安全诊断。常规教学首版默认不自动重发。用户显式重试使用新的尝试 ID |
| 超时、进程中断、网络返回丢失 | 已发送或受理状态不明时标记 `UPSTREAM_UNCERTAIN`。同一尝试不自动重发，业务记录由 K12 租约恢复 |
| 取消、会话或记忆版本失效 | K12 记录取消或过期，丢弃迟到结果。模型计费或上游运行是否中止依据可验证的 provider 状态 |

准入失败使用 `k12.agent.error.v1`，顶层包含 `schema_version`、可解析时的 `invocation_id`（否则为 null）和 `error`。两种错误使用相同的 `code` 和 `retry_hint`。提示值为 `NEVER`、仅确认未执行模型时的 `BACKOFF_IF_NOT_STARTED`、需业务或用户显式发起的 `NEW_ATTEMPT`。调用登记使用本机进程内短期状态与请求摘要，保存终态标记和有界去重窗口，正式结果和任务重试均在 K12 PostgreSQL。这样单服务首版无需维护第二个持久队列。K12 在派发前随现有任务租约保存本次调用 ID 和目标快照。服务重启后 K12 对已派发未确认任务执行不确定状态恢复，避免把进程内去重误当跨重启去重保证。

首版 K12 浏览器继续以现有 SSE 查看任务进度和最终答复。确认 SDK 提供安全可归属的增量后，同一执行入口可增加 `Accept: text/event-stream`。内部事件建议为 `accepted`、`progress` 和唯一的 `result`，按调用 ID 和递增序号关联。符合现有自由对话策略时可增加预览文本事件。查询计划、内部推理、题稿答案和记忆输出仅通过受保护的终态传输。浏览器断开 SSE 时保留 K12 后台任务并支持原有状态查询。K12 到 Agent 的连接断开时以本轮截止时间和取消状态收敛，K12 只有收到可验证终态才提交。

### 教学调用示例

以下是合成样例，使用仓库已有的教学请求和教学回复。示例版本和耗时仅表示字段形状。

请求体

```json
{
  "schema_version": "k12.agent.invoke.v1",
  "invocation_id": "c0352d96-62be-4ab5-8fd9-567cbcb34b24",
  "operation": "TEACH_TURN",
  "agent_key": "tutor-primary",
  "asset_revision": "demo-v1",
  "timeout_ms": 35000,
  "payload": {
    "schema_version": "k12.teaching.request.v1",
    "request_id": "synthetic-request-001",
    "lesson_session_id": "synthetic-lesson-A",
    "base_revision": 0,
    "curriculum_revision": "synthetic-chapter-v1",
    "policy_revision": "stage-policy-v1",
    "operation": "TEACH_TURN",
    "event": "ENTER",
    "current_phase": "ORIENT",
    "learner": {
      "stage": "PRIMARY_UPPER",
      "grade": 5,
      "preferred_style": "VISUAL"
    },
    "chapter": {
      "id": "synthetic-sort-chapter",
      "title": "协议测试：相邻比较",
      "objective_ids": [
        "synthetic-objective-compare"
      ]
    },
    "knowledge_context": [
      {
        "source_id": "synthetic-source-001",
        "revision": "synthetic-chapter-v1",
        "locator": "example:paragraph-1",
        "text": "这是合成协议样例，不是旧项目教材。给定队列[3,1,2]，比较前两个数，若左边较大则交换，得到[1,3,2]。一次比较不等于整个排序完成。"
      }
    ],
    "evidence": [],
    "allowed_actions": [
      "OFFER_QUIZ",
      "OPEN_ANIMATION"
    ],
    "allowed_resource_ids": [],
    "allowed_animation_ids": [
      "synthetic-animation-001"
    ],
    "allowed_code_task_ids": [],
    "allowed_phase_suggestions": [
      "EXPLAIN",
      "CHECK"
    ],
    "limits": {
      "max_quiz_questions": 2,
      "allowed_difficulties": [
        "EASY"
      ],
      "max_reply_chars": 800
    },
    "student_input": "",
    "code_feedback_facts": null
  }
}
```

成功响应

```json
{
  "schema_version": "k12.agent.result.v1",
  "invocation_id": "c0352d96-62be-4ab5-8fd9-567cbcb34b24",
  "operation": "TEACH_TURN",
  "status": "SUCCEEDED",
  "data": {
    "schema_version": "k12.teaching.turn.v1",
    "kind": "final",
    "response": {
      "schema_version": "k12.teaching.response.v1",
      "request_id": "synthetic-request-001",
      "lesson_session_id": "synthetic-lesson-A",
      "base_revision": 0,
      "curriculum_revision": "synthetic-chapter-v1",
      "message_markdown": "先观察3、1、2这支小队。我们只比较前两个数：3比1大，把它们交换后，就成为1、3、2。这一步还没有把全队排好。",
      "source_refs": [
        {
          "source_id": "synthetic-source-001",
          "revision": "synthetic-chapter-v1",
          "locator": "example:paragraph-1"
        }
      ],
      "evidence_refs": [],
      "followup_question": "交换前两个数后，哪个数到了最前面？",
      "action": {
        "type": "OPEN_ANIMATION",
        "resource_id": "synthetic-animation-001"
      },
      "phase_suggestion": "EXPLAIN",
      "warnings": []
    }
  },
  "error": null,
  "meta": {
    "agent_key": "tutor-primary",
    "asset_revision": "demo-v1",
    "runtime_version": "example",
    "model": "deepseek-flash",
    "finish_reason": "COMPLETED",
    "duration_ms": 1200,
    "usage": null
  }
}
```

## 在当前 K12 的接入位置

1. 将 [现有网关](../../backend/app/integrations/knodo/gateway.py#L141) 的业务调用约束和错误类型抽成提供者无关的内部接口，保留 Knodo 和 fixture 实现，并新增 HTTP 客户端。API 和 Worker 使用同一适配工厂。
2. 扩展 [AI 注册表](../../backend/app/modules/ai/service.py#L124) 的目标类型。旧条目继续按 Bot 与 workspace 解析，本地条目存 `agent_key` 与资产版本。路由生效时检查操作、学段和目标实际可接收能力。避免把 DSH Session ID 填进现有只接受 `KNODO/FIXTURE` 的远端绑定列。
3. 教学与出题沿用任务生命周期，CodeLab 的 AI 反馈分支和独立记忆提取入口按各自阶段接入。所有调用路径保留已有投影，学段与角色由后台确认。记忆提取迁移为同一执行入口时仍复用该路径的专用来源验证。
4. 让切换记录保存在 K12 的现有任务与配置版本中。按教师绑定和操作进行迁移，详细步骤与回退见 [迁移路线](06-migration-and-validation.md)。

## 实施修订（2026-11-24，本机实测后）

以下内容取代上文对应的计划性描述，实施以本节为准。

### 模型供应

- 唯一推理端：DSH 的 `llm-pi-ai` 路由 **`opencode-go`**，模型 **`deepseek-v4.1-flash`**（OpenCode Go 中实际可用的
  DeepSeek V4.1 Flash）。不使用 DeepSeek 官方 API，不把 Flash 与任何 "Flash Max" 档位视为同一模型。
- 凭据只经受支持层提供：`apiKeyEnv: OPENCODE_GO_API_KEY` 的凭据引用，或启动环境变量；不复制明文密钥，
  不把桌面 `.credentials.yaml` 当默认来源。缺凭据时记为 `MISSING_CREDENTIAL` 阻塞，不换模型。
- `reasoning_effort` 仅在该 route/模型声明支持时传入；未验证前省略，由模型默认策略决定。

### 角色装配

SDK 不支持逐调用 Preset。服务从 `platform/dsh/manifest.json` 读取 `agent_key + operation + stage`，按
「教学共性 + 学段规则 + 角色人设 + 操作输出契约 + Skill 正文（哈希登记）」拼出受信系统提示，写入
`system-prompt.personaPrefix` 的角色补丁，与受限 profile 一起作为 `patches=(...)` 传入。Skill 以版本化文本内联，
运行时不挂 skill/tool 插件。学生运行时零模型可调用工具。

### 运行隔离

- 独立 `DSH_HOME`（默认 `%LOCALAPPDATA%\k12\dsh-home`），独立 `k12-student` profile，不读写桌面 profile。
- 每次调用一个独立 Worker 子进程 + 独立 session id + 独立临时 cwd；终态后删除该 session 目录与 scratch。
- 取消 = 终止该 Worker 进程树；不影响其它调用。上下文的唯一事实源仍是 K12，DSH 不接触 PostgreSQL。

### 私有 HTTP v1 修订

在原有四个路由之上增加只读查询，用于解决「模型已完成但结果未返回」：

| 方法与路径 | 语义 |
|---|---|
| `GET /v1/invocations/{invocation_id}` | 返回该调用的终态或进行中状态；不存在 404。使用同一 `k12.agent.result.v1` 信封 |

状态集合与会话语义：

- 状态：`ADMITTED`、`RUNNING`、`SUCCEEDED`、`FAILED`、`CANCELLED`、`UPSTREAM_UNCERTAIN`。
- local-agent 使用持久化账本（SQLite WAL）先登记后执行、先落盘结果再回 HTTP；同 `invocation_id` 同请求摘要 →
  重放原终态；不同摘要 → `409 INVOCATION_CONFLICT`；服务重启后未完成条目转为 `UPSTREAM_UNCERTAIN`，不自动重跑。
- 请求摘要 = `sha256(canonical(operation, agent_key, asset_revision, payload, history))`。
- `invocation_id` 由 K12 在派发前生成并随租约持久化（既有 `gateway_invocation_id` 列），规则见下：

| 操作 | ID 规则（≤64 字符） |
|---|---|
| `TEACH_TURN` 初轮 | `"{run_id}:{attempt}:turn"` |
| `TEACH_TURN` 查询后 FINAL | `"{run_id}:{attempt}:final"` |
| `QUIZ_DRAFT` | `"{job_id}:batch:{index}"` |
| `CODE_FEEDBACK` | `"{run_id}:code"` |
| `MEMORY_EXTRACT` | `"{task_id}:{attempt}"` |

### 路由优先级

`gateway_mode` 是全局默认与硬停开关，注册表 `provider` 是按 Agent 的显式迁移开关：

| 场景 | 实际后端 |
|---|---|
| `gateway_mode=disabled` | 全部失败（最高优先级） |
| `gateway_mode=fixture` | fixture（仅非 production） |
| Agent 声明 `provider=LOCAL` | 本地 local-agent；不可用时 fail-closed，不回落 |
| Agent 声明 `provider=KNODO` | Knodo |
| Agent 未声明（旧数据） | 跟随 `gateway_mode` |

迁移只改注册表 agent 与 routes 行；改环境变量不会改变已声明 provider 的 Agent。另有
`AGENT_LOCAL_ENABLED` 作为本地后端的运维 kill switch，以及服务端 `LOCAL_AGENT_ALLOWED_OPERATIONS` 作为
未验收操作的硬门禁（阶段 2 仅 `TEACH_TURN`）。

## 实施修订（2026-11-24，本机实测后）

以下内容取代上文对应的计划性描述，实施以本节为准。

### 模型供应

- 唯一推理端：DSH 的 `llm-pi-ai` 路由 **`opencode-go`**，模型 **`deepseek-v4.1-flash`**（OpenCode Go 中实际可用的
  DeepSeek V4.1 Flash）。不使用 DeepSeek 官方 API，不把 Flash 与任何 "Flash Max" 档位视为同一模型。
- 凭据只经受支持层提供：`apiKeyEnv: OPENCODE_GO_API_KEY` 的凭据引用，或启动环境变量；不复制明文密钥，
  不把桌面 `.credentials.yaml` 当默认来源。缺凭据时记为 `MISSING_CREDENTIAL` 阻塞，不换模型。
- `reasoning_effort` 仅在该 route/模型声明支持时传入；未验证前省略，由模型默认策略决定。

### 角色装配

SDK 不支持逐调用 Preset。服务从 `platform/dsh/manifest.json` 读取 `agent_key + operation + stage`，按
「教学共性 + 学段规则 + 角色人设 + 操作输出契约 + Skill 正文（哈希登记）」拼出受信系统提示，写入
`system-prompt.personaPrefix` 的角色补丁，与受限 profile 一起作为 `patches=(...)` 传入。Skill 以版本化文本内联，
运行时不挂 skill/tool 插件。学生运行时零模型可调用工具。

### 运行隔离

- 独立 `DSH_HOME`（默认 `%LOCALAPPDATA%\k12\dsh-home`），独立 `k12-student` profile，不读写桌面 profile。
- 每次调用一个独立 Worker 子进程 + 独立 session id + 独立临时 cwd；终态后删除该 session 目录与 scratch。
- 取消 = 终止该 Worker 进程树；不影响其它调用。上下文的唯一事实源仍是 K12，DSH 不接触 PostgreSQL。

### 私有 HTTP v1 修订

在原有四个路由之上增加只读查询，用于解决「模型已完成但结果未返回」：

| 方法与路径 | 语义 |
|---|---|
| `GET /v1/invocations/{invocation_id}` | 返回该调用的终态或进行中状态；不存在 404。使用同一 `k12.agent.result.v1` 信封 |

状态集合与会话语义：

- 状态：`ADMITTED`、`RUNNING`、`SUCCEEDED`、`FAILED`、`CANCELLED`、`UPSTREAM_UNCERTAIN`。
- local-agent 使用持久化账本（SQLite WAL）先登记后执行、先落盘结果再回 HTTP；同 `invocation_id` 同请求摘要 →
  重放原终态；不同摘要 → `409 INVOCATION_CONFLICT`；服务重启后未完成条目转为 `UPSTREAM_UNCERTAIN`，不自动重跑。
- 请求摘要 = `sha256(canonical(operation, agent_key, asset_revision, payload, history))`。
- `invocation_id` 由 K12 在派发前生成并随租约持久化（既有 `gateway_invocation_id` 列），规则见下：

| 操作 | ID 规则（≤64 字符） |
|---|---|
| `TEACH_TURN` 初轮 | `"{run_id}:{attempt}:turn"` |
| `TEACH_TURN` 查询后 FINAL | `"{run_id}:{attempt}:final"` |
| `QUIZ_DRAFT` | `"{job_id}:batch:{index}"` |
| `CODE_FEEDBACK` | `"{run_id}:code"` |
| `MEMORY_EXTRACT` | `"{task_id}:{attempt}"` |

### 普通对话正文进度

教学 Worker 对可实时展示的回合在私有 POST 和 GET 请求上附加 `X-K12-Reply-Progress`（值为 `1`）。
本地 Agent 观察当前 Harness 会话的正文增量，GET 在运行期间按需返回
`progress`，包含 `attempt_id`、`revision` 和累计模型输出 `text`，废弃的尝试以 `text: null` 清空。
临时快照随调用清理。教学后端只把安全的 `message_markdown` 前缀放入学生端 SSE。
课程、练习和学习记录的正文以校验通过的终态为准，由学生端逐段呈现。

### 路由优先级

`gateway_mode` 是全局默认与硬停开关，注册表 `provider` 是按 Agent 的显式迁移开关：

| 场景 | 实际后端 |
|---|---|
| `gateway_mode=disabled` | 全部失败（最高优先级） |
| `gateway_mode=fixture` | fixture（仅非 production） |
| Agent 声明 `provider=LOCAL` | 本地 local-agent；不可用时 fail-closed，不回落 |
| Agent 声明 `provider=KNODO` | Knodo |
| Agent 未声明（旧数据） | 跟随 `gateway_mode` |

迁移只改注册表 agent 与 routes 行；改环境变量不会改变已声明 provider 的 Agent。另有
`AGENT_LOCAL_ENABLED` 作为本地后端的运维 kill switch，以及服务端 `LOCAL_AGENT_ALLOWED_OPERATIONS` 作为
未验收操作的硬门禁（阶段 2 仅 `TEACH_TURN`）。
