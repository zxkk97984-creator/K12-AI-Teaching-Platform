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
