# DeepSeek Harness 已核对事项

这是给后续设计讨论的版本笔记。2026-11-24 本机 `dsh --version` 返回 `0.2.2-rc.5`，该版本有官方预发行标签。PyPI 当日显示的 Python SDK 为 `0.2.2rc2`。本轮读取了 CLI 对应标签的源码和文档，尚未运行 Python SDK，也未核对用户将更新到的版本。选择实现版本时应复核 SDK wheel、其配套 runtime、CLI 和自有插件版本。 [CLI 发布](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.5) · [Python SDK 发布](https://pypi.org/project/deepseek-harness-sdk/)

## 和 K12 目标的关系

- **开发环节。** 用 DSH 创造模式编写和调试 K12 Prompt、Skill、Preset 或 Cordis 插件。受版本控制的业务资产包括角色指令、学段差异、操作契约和合成用例。Preset 适合表达 DSH 中的角色组装。产品调用方式由 K12 自己定义。 [Preset 注册器](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/preset/agent-preset-registry/README.md) · [官方架构](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/docs/architecture.md)
- **执行环节。** Python SDK 有无界面执行入口，会启动本地 DSH 子进程，以 stdio JSON-RPC 交换请求、结果和通知。Profile 描述进程启动时的插件集合，Preset 描述会话中的角色组装。首选研究路径是在独立服务内部使用受限 Profile 驱动 DSH。K12 API 与两个 Worker 通过同一项本地服务接口调用。接入后可依据实际能力把 DSH 作为默认运行时。 [Python SDK](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/python/sdk/README.md) · [SDK 协议](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/sdk/protocol/README.md)
- **模型。** DSH Profile、模型接口和实际推理地点是三项配置。进程可以在本机运行，推理输入仍会发到所选模型服务。若要求模型也完全离线，须按本机硬件验证本地推理、中文适龄质量、结构化输出及延迟。DeepSeek 官方 API 文档列出 `deepseek-flash` 的图像输入，SDK 也允许编码光栅图像块。是否适用于升级后的组合需实测，现有 K12 图片、语音和视频体验迁移可以先沿用页面上下文与浏览器流程。 [DeepSeek Vision](https://api-docs.deepseek.com/guides/vision/) · [SDK 输入说明](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/python/sdk/README.md#run-text-and-commands)

## 版本实测需要回答的问题

| 要验证的能力 | 对 K12 的影响 |
| --- | --- |
| **让 SDK 调用指定角色。** 当前标签的公开请求表没有逐调用选择 Preset 的字段。先验证自定义 Profile 能否绑定创作的教学资产，再确认该版本能否在同一进程按会话选择角色 | 小学首个纵向切片可用一个专用配置验证。Tutor、Designer、Curator 上线后再比较同进程作用域和按角色运行的成本。 |
| **流式与取消。** `on_notification` 提供运行事件，原始 `session.event` 可来自同进程多个会话。公开协议没有明确的逐会话取消方法，协议等待超时也不会自动回滚上游工作 | 逐事件确认关联的请求、根会话、文本与终止原因。浏览器沿用 K12 自己的 SSE 状态。未证明文本增量可安全导出前，用任务进度加最终回复，保留现有提交租约与取消过滤。 |
| **受限 Profile。** 标准 `sdk` 的默认组合包含面向编程的能力，且 SDK 入口能识别原生命令。该标签的 `sdk-minimal` 默认有持久 Shell 且权限宽，也缺少完整 Skills 与子 Agent | 创造模式用于开发环境。学生服务需独立 `DSH_HOME` 和专用工具白名单，业务输入过结构化数据入口，禁止把原始学生发言送到命令入口。用两个合成学生证明隔离。 |
| **数据持久化与外发。** 当前标签的标准与极简包均挂载 DeepSeek 会话日志贡献器，标准包另有 OTel 通道。SDK 自身可保存带上下文的 Session 文件 | 教学 Profile 需要独立核查两条外发通道和本地日志保留，关闭额外上传。先考虑由 K12 发送有界历史并以自己的消息为事实源。若启用运行时续聊，则验收账号隔离、失效与遗忘后的清理。 |
| **输出和模型能力。** SDK 返回终止原因和文本。Provider 的 JSON 模式可能返回空内容，业务还涉及 Schema、源版本和权限 | 使用根目录 `contracts` 的 Schema，校验完整 JSON 和正常终止，失败分型。模型供应商按任务适配，知识事实、来源和答案隔离仍由 K12 校验。 |

[SDK 接口与事件语义](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/sdk/protocol/README.md) · [标准 SDK 组合](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/bundle/sdk-app/cordis.patch.yml) · [极简 SDK 组合](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/bundle/sdk-minimal/cordis.patch.yml) · [日志行为](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/apps/cli/reference/README.md) · [模型 JSON 输出](https://api-docs.deepseek.com/guides/json_mode/)

## 留给下一阶段的接口选择

| 候选 | 长处 | 代价 |
| --- | --- | --- |
| **DSH 创作与运行，独立本地 HTTP 服务承接 SDK** | 符合当前目标。K12 API、教学与记忆 Worker 共用调用契约。可独立验证取消、进程和权限，适合未来更换运行时或模型 | 需要维护一个本地进程、健康状态、版本和服务认证。 |
| **DSH 创作与运行，由 K12 各进程直接启动 SDK** | 调用链更短，适合合成案例验证 | API 和不同 Worker 各有进程生命周期、资源、配置和数据隔离成本。升级会直接影响后端。 |
| **用 DSH 创作，由自有工作流直接调用模型** | 适合简单、定长、确定性的单次任务。易于对照首字延迟和输出质量 | 需要自己负责模型调用、版本与事件映射。DSH 原生 Preset、插件和子 Agent 能力需要重新表达。 |

现有三种只读查询可继续由 K12 分派。后续确有多个 Agent 或工具客户端共用同一能力时，可以把已经授权的查询处理器封装为 MCP Server，评估本地 stdio 或私有 Streamable HTTP。MCP 服务的读权限服从 K12 授权，K12 调用 Agent 服务继续使用自身的业务契约。 [DSH MCP 客户端](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/mcp/mcp-client/README.md) · [MCP 传输规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports)

## 本机实测修订（2026-11-24，K12 迁移实施）

本节来自本机真实运行，取代上文对应版本的推测。命令与证据在
`local-agent/scripts/`（`bootstrap_dsh_home.py`、`audit_profile.py`、`harness_probe.py`、
`phase0_checks.py`）。

### 版本矩阵

| 组件 | 实测值 | 说明 |
|---|---|---|
| Python SDK | `deepseek-harness-sdk==0.2.2rc2` | PyPI 当前版本；依赖 `pydantic>=2.12,<3` |
| Runtime wheel | `deepseek-harness-runtime-bin==0.2.2rc2` | `win_amd64` wheel 存在，安装后提供 `dsh.exe` |
| SDK 自带 CLI | `dsh 0.2.2-rc.2`（Node v24.22.2，win32-x64） | **SDK 使用该自带 CLI**，不启动桌面端的 `0.2.2-rc.5` |
| 桌面 CLI | `0.2.2-rc.5`（`DSH_PROFILE=desktop`） | 仅用于创作与调研；与学生运行时无启动关系 |
| Python | 3.12.13（uv 管理的 `local-agent/.venv`） | 与桌面 DSH 环境互不共享 |

SDK 与自带 runtime 的版本由 SDK wheel 的精确依赖锁定（`runtime-bin==0.2.2rc2`），这一点已由实际安装与启动验证；
桌面 CLI 的版本号不能当作 SDK 的配套版本。

### SDK 公开面（实测）

`DeepSeekHarnessConfig` 字段：`provider`、`model`、`reasoning_effort`、`max_tokens`、`cwd`、`runtime_cwd`、
`dsh_bin`、`profile`、`patches`、`dsh_home`、`env`、`initialize_timeout_seconds`、`request_timeout_seconds`、
`shutdown_timeout_seconds`、`base_url`、`api_key`、`on_user_question`、`approval_requests`。

- 必须显式 `dsh_home`；SDK 不会发现 `~/.dsh`。
- 无「按调用选择 Preset」的参数；角色只能靠 profile 组成 + `patches=(...)` 逐调用补丁表达。
- 协议**没有 cancel / session-close 方法**：放弃一轮的受支持方式是关闭 runtime 进程；`shutdown` 会取消未完成观察。
  因此 K12 迁移采用「每次调用一个独立 Worker 进程，取消即终止该进程树」。
- `RunResult.finish_reason` 为 `completed` / `error` / `max-tokens` 等；模型侧错误（如凭据缺失）表现为
  `finish_reason=error` 且 `final_response` 为空，失败码在 `turn/end` 事件的 `reason.error.code` 里
  （实测 `MISSING_CREDENTIAL`、`AUTH`），SDK 不抛异常。服务适配层必须检查终止原因并解析该错误码。

### 受限 Profile（实测）

`sdk` profile = `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-sdk-app`，自带编码器人设
（`system-prompt.personaPrefix` 为 "You are a coding agent…"）以及 `read/write/edit`、`present`、
`plugin_manager`、schedule、subagent、web、office、skill 等工具。不能直接用于学生请求。

K12 在独立 `DSH_HOME`（默认 `%LOCALAPPDATA%\k12\dsh-home`）安装 `k12-student` profile：
保留 `dsh-base` + `dsh-sdk-app` 的服务行（`fs`、`shell`、`workingDirectory`、`remoteAccess`、
`configEditor` 等被其它必需行注入），禁用全部模型可调用工具行、命令与自动模型副调用、
`session-log-deepseek`、`otel`、`session-telemetry-otel`、`llm-deepseek`、`typert*`、`settings`、
`config-editor`、`plugin-manager`，并把模型路由固定为 `opencode-go` / `deepseek-v4.1-flash`。

审计结果：115 行组成、43 个 active 行、零模型可调用工具（`audit_profile.py` 通过）。行为探针要求模型写文件，
模型答复没有可用写工具且哨兵文件未被创建。

注意：仅禁用「工具包行」不够，禁用 `fs`/`shell` 等服务行会让必需插件挂起（启动报
`1 required plugin did not activate`）。应以组合树审计为准。

### 模型与凭据（实测）

- 独立 DSH_HOME **不会继承**桌面 profile 的凭据、插件与模型配置。无凭据层时真实调用返回
  `MISSING_CREDENTIAL`（约 0.9s 失败，未发网络请求）。
- 两种受支持凭据层均可用：① `llm-pi-ai` 的 `apiKeyEnv: OPENCODE_GO_API_KEY` 经 harness credential seam
  解析 K12 HOME 自己的凭据存储；② 启动环境变量 `OPENCODE_GO_API_KEY`（实测无效值得到 provider `401 AUTH`，
  证明环境层被读取）。K12 实施采用「凭据引用 + 本机私有配置/凭据存储」，不复制明文密钥、不读取桌面 store 充当默认。
- `opencode-go` 为 pi-ai 目录内置路由；声明 `models` 后只暴露 `deepseek-v4.1-flash`。
  目录中没有名为 "Flash Max" 的模型，不得与 Flash 混用；`reasoning_effort` 未在该 route 声明前不传。

### 时延与并发（实测，合成输入）

| 场景 | 观察 |
|---|---|
| 单次冷启动 + 一次 JSON 回答 | 7.1s、7.9s、11.9s、41.9s（小样本波动大） |
| 两路并发 | 两路都成功且回答互不污染，但其中一路耗时 86.7s |
| 并发两路输出 | 无 session 串流；`sessions/<cwd-slug>/<session-id>/session.jsonl` 按会话隔离 |
| 进程取消 | `taskkill /F /T` 后无残留子进程，紧随其后的新调用仍成功 |
| 取消离开 home 的状态 | home 总量约 0.1MB（sessions/logs/profiles），清理按会话目录删除即可 |

结论：K12 现有 35s 教学预算偏紧，本地调用的超时、并发槽与重试策略必须按实测调整，并把超时映射为
`UPSTREAM_UNCERTAIN` 而不是自动重发。
