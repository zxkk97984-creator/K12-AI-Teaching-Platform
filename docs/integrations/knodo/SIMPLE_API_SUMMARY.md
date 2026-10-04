# Knodo《常用 API》简要说明

更新日期：2026-10-04。本页以当前 K12 HTTP 适配器为实现依据；[官方完整文档](https://knodo.vip/llms-full.txt)与[常用 API](https://knodo.vip/docs/api/simple-api)是平台参考入口，本轮未重新核验其全部内容。`source-snapshots` 和 wire 证据是历史调查，不是当前配置。

## 1. 文档讲了什么

K12 使用服务端 PAT 调用 Knodo Bot Chat。本文说明实际请求包装、续聊、输出校验和错误处理；本地业务 JSON Schema 与 Knodo HTTP 请求格式分别维护。
实现入口为 [wire.py](../../../backend/app/integrations/knodo/wire.py)、[transport.py](../../../backend/app/integrations/knodo/transport.py)与[记忆提取](../../../backend/app/modules/ai/extraction.py)。

## 2. 适合什么场景

本项目的浏览器请求本地 FastAPI，后端按数据库注册表选择目标并持有 PAT；学生不能传入任意 Bot、工作空间或远端会话 ID。网页 Cookie、站点授权和平台内 Agent 令牌属于其他使用方式，不与本项目服务端 PAT 混用。PAT 只保存在仓库外运行配置，不进入浏览器、文档、截图或资产包。

## 3. 关键操作步骤

1. 在 Knodo 创建符合当前权限要求的 PAT，填入 `~/.config/k12/runtime.env` 的 `KNODO_PAT`，设置 `GATEWAY_MODE=knodo` 和 HTTPS 原点 `KNODO_BASE_URL`；执行 `./k12 restart`。
2. 在 `/admin/ai` 保存目标和学段路由。Tutor/Designer 环境变量仅用于首次初始化兼容目标，不会覆盖已保存注册表；创建会话固定教师快照，改绑目标或提示词版本时重建远端会话。
3. 服务端发送 `POST /api/v1/bots/{botId}/chat/completions`，用 `Authorization: Bearer <PAT>`；业务请求序列化为消息正文，可信续聊状态单独提供 `conversationId`。
4. 当前映射不发送 `model`，使用 Bot 配置模型，显式发送 `permissionMode=default`、`includeToolResults=false`。`TEACH_TURN`/`CODE_FEEDBACK` 在有流式回调时改用 `/chat/completions/stream` 的 SSE；Designer 和记忆提取使用缓冲 JSON 响应。
5. 后端校验单个结构化结果、来源、动作、任务及上下文版本后保存。生成中的正文是草稿，不能当作最终业务结果；本地页面 SSE/任务恢复与上游 SSE 分别处理。
6. 需要平台记录时，教师返回受限查询计划，本地按账号执行一批只读查询，再调用教师解释；卡片由本地生成，点击目标时重新校验权限。

## 4. 使用注意事项

- PAT、Bot 模型、个人技能和空间插件是否仍有效，需通过当前权限、只读核验及实际调用确认；不能从本地登记推断平台状态。
- 教学结果不接受 Markdown 包裹。记忆解析允许原始 JSON 或一个完整 JSON 代码块，仍拒绝前后说明、多对象、截断输出和非正常完成状态。
- 本地教学/Designer 网关不自动重试未知上游结果，超时或读取失败可能已被受理。记忆 worker 仅对明确的 429 有最多三次尝试；是否受理不明的失败留待用户重试，不阻止已经保存的教师回复。
- 普通网关超时由 `GATEWAY_TIMEOUT_SECONDS` 控制；教学流式超时由 `KNODO_STREAM_TIMEOUT_SECONDS` 控制（默认 300 秒），出题由 `KNODO_DESIGNER_TIMEOUT_SECONDS` 控制（默认 300 秒），记忆提取由 `MEMORY_EXTRACT_TIMEOUT_SECONDS` 控制（默认 90 秒）。未配置的值以 `backend/app/config.py` 默认值为准。
- `KNODO_MAX_REQUESTS=0` 不限本地调用，正数启用持久化次数上限；429 不等于余额不足，费用以平台账单为准。
- 共享课堂/教研空间的两套记忆开关要求明确为 `false`，并检查跨学生共享的 `knodo-mem` 绑定。`null` 不能证明关闭。开关读取、空间插件核验、个人技能核验和某轮实际执行分别说明。

## 5. 原生受控检索调查与当前实现

当前运行的是 Knodo 提取、本地管理与受限召回，没有原生 observation/recall 适配器。2026-10-02 历史调查记有受控观察和空/降级检索；详细证据在仓库外，本轮未复核，不能据此宣称已实现多学生隔离或正向更正/遗忘闭环。
2026-10-04 只读核验确认现行两个工作空间的 `memoryEnabled`、`memoryPluginEnabled` 均为 `false`；完整个人技能和插件内容仍待核实。后续原生接入需要正式契约、学生身份/scope 映射、来源与版本校验及失败回退。更多步骤见[接入指南](DEPLOYMENT_GUIDE.md)。
