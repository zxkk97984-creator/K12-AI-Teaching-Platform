---
name: knodo-platform
description: Knodo 平台本地运维知识：助手/工作区拓扑、Bot Chat API、学段路由、探针顺序、记忆开关、资产打包与排查步骤。
---

# 使用时机

用户询问 Knodo 平台配置、路由、助手 ID、记忆开关、API 调用、部署或故障排查时读取。涉及账号、密钥或平台写操作时先确认，不自行执行。

# 本地配置入口

| 项 | 位置 |
|---|---|
| 运行配置 | `~/.config/k12/runtime.env`（600，不提交） |
| 配置模板 | `E:\K12\config\runtime.env.example` |
| 管理端 | K12 `/admin/ai`（数据库版本化注册表） |
| 接入文档 | `E:\K12\docs\integrations\knodo\` |
| 平台资产 | `E:\K12\platform\knodo\` |
| 打包 | `python3 scripts/package-knodo.py build/verify/selftest` |

关键环境变量：`GATEWAY_MODE=knodo`、`KNODO_BASE_URL=https://knodo.vip`、`KNODO_PAT`（只在本机配置中，不打印）、`KNODO_MAX_REQUESTS`（0 为不限本地调用）、`GATEWAY_TIMEOUT_SECONDS`、`KNODO_STREAM_TIMEOUT_SECONDS`、`KNODO_DESIGNER_TIMEOUT_SECONDS`、`MEMORY_EXTRACT_TIMEOUT_SECONDS`。

# 已核验拓扑（2026-11-19，经网关 API；以 `/admin/ai` 当前注册表为准）

| 角色 | 工作区 | Bot ID |
|---|---|---|
| 小学教师 | `cmu93gg8q00xia0ns0cm1ugq8`（霜铃课堂教师） | `79fcc601-d52d-4acb-a67c-3bf36797f1e0` |
| 初中教师 | 同上 | `27a5b661-cc39-487b-84e7-5af8863ec871` |
| 高中教师 | 同上 | `bab929ec-da07-44d7-a3d3-517f51fca42a` |
| 个人记忆整理助手 | 同上 | `2264560e-9ae3-497d-83e3-76473673f754` |
| 教研设计（Designer） | `cmu93fuj000x5a0nsgzvf1iq7`（教研） | `23caf7d4-d416-45f8-b1d1-6086b59a1ae5` |

`runtime.env` 里 `KNODO_TUTOR_BOT_ID` 为空是正常的：当前目标以数据库注册表为准，环境变量只用于首次初始化兼容。

# API

- `POST /api/v1/bots/{botId}/chat/completions`，`Authorization: Bearer <PAT>`；业务请求序列化为消息正文，续聊用 `conversationId`。
- 流式：`POST /chat/completions/stream`（SSE）；Tutor 的 `TEACH_TURN` / `CODE_FEEDBACK` 使用流式；Designer 与记忆提取使用缓冲 JSON。
- 当前映射：不发送 `model`（用 Bot 配置），显式 `permissionMode=default`、`includeToolResults=false`。
- 操作：`TEACH_TURN`、`CODE_FEEDBACK`（Tutor）；`QUIZ_DRAFT`、`LESSON_PACKAGE_DRAFT`（Designer）；`MEMORY_EXTRACT`（记忆）。
- 响应模式：`STREAMING_STRUCTURED`、`BUFFERED_STRUCTURED`。

# 路由与探针

1. 先保存助手（不绑定教师路由）。
2. 逐个 `POST /admin/ai/agents/{id}/probe` 做真实探针，确认模型/技能/插件/记忆状态。
3. 通过后再保存学段路由：小学两档 → 小学教师；`JUNIOR` → 初中教师；`SENIOR` → 高中教师；`MEMORY_EXTRACT` 的 `*` → 记忆助手；Designer 原有路由保留。
4. 路由保存时会做只读 API 核验：两套远端记忆必须明确为 `false`，`knodo-mem` 空间插件需解除绑定；`null` 不能证明关闭。

# 记忆开关

- 共享课堂/教研空间的「Knodo 记忆插件」与「Claude 记忆（旧版）」都必须明确设为禁用。
- 仅关闭开关不会自动解除 `knodo-mem` Skill 绑定；要单独解绑。
- 已有会话固定教师快照；改绑目标或提示词版本会新建远端会话，不会迁移旧会话。

# 排查

- `402 钱包余额不足`：先核对平台账单/余额；不是本地 bug。充值后重跑 probe 再保存路由。
- 超时：普通网关看 `GATEWAY_TIMEOUT_SECONDS`，教学流式看 `KNODO_STREAM_TIMEOUT_SECONDS`，出题看 `KNODO_DESIGNER_TIMEOUT_SECONDS`，记忆看 `MEMORY_EXTRACT_TIMEOUT_SECONDS`。
- 未受理不明的失败不要自动重试；只有明确的 429 才按记忆 worker 策略最多三次。
- 看到 `actualMode` / `contextSource` 等本地执行元数据，不等于平台侧一定执行成功；以平台回执与数据库记录分层说明。

# 安全

- 不把 `KNODO_PAT`、密钥、Cookie 或学生隐私写入文件、文档、截图或回复。
- 不擅自改平台配置、删除助手、发布或购买额度；这些操作先向用户确认。
- 本地验证与平台真实执行分开表述；不要用本地 fixture 冒充 Knodo 返回。
