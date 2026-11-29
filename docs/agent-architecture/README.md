# 霜铃 K12 Agent 架构研究

源项目为 [K12](../../README.md)，本文档目录与 K12 仓库并列。2026-11-24 的调研基线为 `50e1715` 及当时已有改动的工作树。当前交付包含现状调研、完整技术方案、服务调用契约和迁移验收路线。

## 目标与方案

- 系统专供 K12。Agent 服务和 DSH Runtime 在本机运行，模型推理可使用 DeepSeek API。API key 以后从本机私有运行配置提供。
- 用 DSH 创造模式编写、调试和版本化教学资产。学生请求使用受限 DSH Runtime，K12 通过自己的私有 HTTP 契约调用。
- K12 继续负责业务权限、课程、任务、会话、成绩和记忆。模型服务返回讲解、题稿和记忆候选。
- 先做小学 Tutor 的纵向切片，再迁移其余学段、CodeLab、题稿和记忆。核心功能验收通过后解除 Knodo 运行依赖。

参考 [「迁移Agent架构」对话](chatgpt-conversation://6b052224-35e0-83ee-97bc-79603ffc0e49) 中关于 K12 专用、本地运行、DSH 创造模式与编程接入的讨论。

## 阅读顺序

| 文档 | 内容 |
| --- | --- |
| [现有系统逆向分析](01-current-system.md) | 基于源码、打包资产和 Knodo 只读证据还原现有功能链路 |
| [DSH 版本笔记](02-deepseek-harness.md) | 调研时的 CLI、SDK、Profile 与 Preset 证据及版本限制 |
| [完整系统架构](03-dsh-architecture.md) | 角色、路由、系统架构图、教学时序、五个模型操作和选型取舍 |
| [运行配置与 API](04-runtime-and-api.md) | 未来源码目录、Prompt 与 Skill 装配、DeepSeek 模型配置、HTTP 契约和合成示例 |
| [数据、工具与安全](05-data-tools-and-safety.md) | 上下文、课程检索、记忆、MCP、多模态与权限 |
| [上下文与长期记忆架构](07-context-memory.md) | 五层记忆映射、字符/token/字节预算、历史检索、记忆可信度与上下文观测 |
| [迁移与验证](06-migration-and-validation.md) | 复用矩阵、阶段门槛、切换与回退、测试、性能预算和首轮实施入口 |
| [上下文与长期记忆架构](07-context-memory.md) | 五层记忆映射、字符/token/字节预算、历史检索、记忆可信度与上下文观测 |

## 实施时要验证的事项

第一轮使用你更新后的 DSH 和合成数据，验证 Profile 能否按设计装配角色与 Skill、SDK 是否支持安全关联的增量与取消、实际出站和日志是否符合教学配置。首发文本模型按 DeepSeek Flash 设计，教研 Pro 与图像能力按对照用例决定启用时机。DSH、Python SDK 和 runtime 配套版本在实测通过后锁定。 [模型与运行时配置](04-runtime-and-api.md)

教研空间两项 Knodo 记忆开关已通过只读接口核对为关闭。课堂线上实际模型、个人 Skill、知识包与原生工作流的绑定仍待补证。后续如需精确对照真实 Knodo 效果，重新检查相应路线和合成用例。 [调研证据](01-current-system.md#证据与当前部署状态)

## 验证范围

| 检查 | 结果 |
| --- | --- |
| `python3 contracts/test_contracts.py` | 41 项通过，覆盖现有语义契约 |
| 四个 Knodo 纯离线适配测试文件 | 53 项通过，覆盖报文、流式解析、模式配置和续聊过滤 |
| `python3 scripts/package-knodo.py verify` | ZIP 安全、哈希、Schema、答案分离和打包清单通过 |
| `python3 evals/run_offline.py` | 16 个合成用例通过用例集结构检查 |
| 设计文档 | 检查目录入口、本地引用及合成教学请求/响应与根 Schema 的一致性 |

本轮写入限本研究目录。上述结果验证现有基线与设计文档。新服务联通、真实模型质量、端到端流程和迁移回退待实现后验证。

## 实施状态（2026-11-24，Windows 本机）

阶段 0–2 已完成并实测；阶段 3–6 未开始，按本文档的路线继续。

**已实现**

- Python SDK `deepseek-harness-sdk==0.2.2rc2` + 自带 runtime（`dsh 0.2.2-rc.2`）装入 `local-agent/`，
  版本锁定 `local-agent/uv.lock`；桌面 CLI `0.2.2-rc.5` 与学生运行时无启动关系。
- 独立 `DSH_HOME`（`%LOCALAPPDATA%\k12\dsh-home`）+ 受限 `k12-student` Profile：零模型可调用工具、
  关闭 session-log/OTel/llm-deepseek，只留 `opencode-go/deepseek-v4.1-flash`；组合审计通过。
- `local-agent` 服务（FastAPI，`127.0.0.1:18082`）：HTTP v1、逐调用独立 Worker 进程、独立 session/临时目录、
  取消（进程树）+ 超时、SQLite 持久化幂等账本、请求摘要冲突、`UPSTREAM_UNCERTAIN`、`GET /v1/invocations/{id}`。
- K12 侧：`TargetSpec` 路由（provider 优先）、注册表 `provider/agent_key/asset_revision`、`/admin/ai` 本地字段、
  教学/查询/出题/CodeLab 调用点透传、派发前持久化 invocation id、启动恢复标记不确定状态。
- 阶段 2 验收：经原对话入口（登录、CSRF、会话、SSE）用合成小学账号完成真实模型 `TEACH_TURN`，
  模型 `deepseek-v4.1-flash`、`finish_reason=completed`；幂等重放不重复推理；取消后无迟到 assistant 消息。
- 资产：`platform/dsh/manifest.json` + 哈希锁定；八个 Creator Preset 的逐字节镜像与 SHA-256 清单；
  迁移前备份与恢复脚本；desktop profile 未被修改。

**未实现（诚实清单）**

- 初中/高中 Tutor、`CODE_FEEDBACK`、`QUIZ_DRAFT`、`MEMORY_EXTRACT` 的本地执行（阶段 3–5）。
- 阶段 6 的默认全局切换、Knodo 脱离演练与回退验证；本机当前仍是 Knodo 模式 + 小学本地路由的混合状态。
- 查询回合（PLAN → K12 执行 → FINAL）只做了协议与单元层验证，尚未跑真实模型端到端。
- 本地运行没有流式中间内容（`on_content` 不产生草稿），SSE 只展示任务状态与最终卡片。
- 仓库与远端 `origin/main` 仍分叉（本地 14 个提交、远端 4 个），本轮未 merge/pull，也未提交或推送。

## 实施状态（2026-11-24，Windows 本机）

阶段 0–6 已完成并实测（2026-11-24）；迁移范围、离线演练与剩余限制见文末。

**已实现**

- Python SDK `deepseek-harness-sdk==0.2.2rc2` + 自带 runtime（`dsh 0.2.2-rc.2`）装入 `local-agent/`，
  版本锁定 `local-agent/uv.lock`；桌面 CLI `0.2.2-rc.5` 与学生运行时无启动关系。
- 独立 `DSH_HOME`（`%LOCALAPPDATA%\k12\dsh-home`）+ 受限 `k12-student` Profile：零模型可调用工具、
  关闭 session-log/OTel/llm-deepseek，只留 `opencode-go/deepseek-v4.1-flash`；组合审计通过。
- `local-agent` 服务（FastAPI，`127.0.0.1:18082`）：HTTP v1、逐调用独立 Worker 进程、独立 session/临时目录、
  取消（进程树）+ 超时、SQLite 持久化幂等账本、请求摘要冲突、`UPSTREAM_UNCERTAIN`、`GET /v1/invocations/{id}`。
- K12 侧：`TargetSpec` 路由（provider 优先）、注册表 `provider/agent_key/asset_revision`、`/admin/ai` 本地字段、
  教学/查询/出题/CodeLab 调用点透传、派发前持久化 invocation id、启动恢复标记不确定状态。
- 阶段 2 验收：经原对话入口（登录、CSRF、会话、SSE）用合成小学账号完成真实模型 `TEACH_TURN`，
  模型 `deepseek-v4.1-flash`、`finish_reason=completed`；幂等重放不重复推理；取消后无迟到 assistant 消息。
- 资产：`platform/dsh/manifest.json` + 哈希锁定；八个 Creator Preset 的逐字节镜像与 SHA-256 清单；
  迁移前备份与恢复脚本；desktop profile 未被修改。

**运行模式与最终验证（2026-11-24）**

- `GATEWAY_MODE=local`，`KNODO_BASE_URL` 保持不可达；五个操作全部路由到本机 Agent，Knodo 不参与运行。
- 资产修订 `2026-11-24.9`，注册表 revision 16；local 模式网关不构造 Knodo 传输，误指向 KNODO 的路由会 fail
  closed（`test_local_mode_isolation.py` 覆盖）。
- 浏览器功能测试（`frontend/src/e2e/local-dsh-functional.spec.ts`，真实登录 + 真实模型 + 真实 runner，
  全程无 API mock）：**4 项全部通过（约 4.3 分钟）**，无页面异常、无 console error、无 5xx。覆盖：
  1. 两个合成学生（小学 / 初中）登录、学习首页、真实对话与刷新持久化；
  2. **可信查询回合**：真实模型先返回 `lookup_request`，K12 执行 `WRONG_QUESTIONS` / `LEARNING_PROGRESS`
     后完成 FINAL，页面显示“平台查询结果”和查询卡片；
  3. 对话内生成练习（QUIZ_DRAFT）并作答、查看反馈；
  4. 章节页“问问老师”携带当前章节上下文提问（真实模型 FINAL 回答）；
  5. 个人记忆列表、整理历史聊天对话框提交（MEMORY_EXTRACT）；
  6. 趣味练习、互动活动、设置保存、编程入口、历史记录、退出登录、390px 移动宽度无横向溢出；
  7. **CodeLab**：真实 runner 运行示例 + 正式判题 + 请求 AI 建议（CODE_FEEDBACK），页面来源显示
     “本地 DSH”，无 Knodo 字样；
  8. 管理端 `/admin/ai` 显示本地角色、资产修订与“本地执行”。
  证据截图：`frontend/test-results/local-dsh-live/{primary,junior,codelab,admin}/`。

**本轮测试中发现并修复的问题**

1. **`evidence_refs` 形状歧义（真实故障）**：有查询证据时模型把 `evidence_refs` 写成
   `{id, kind, summary}` 对象数组，而契约要求字符串 id 数组，导致整轮 `INVALID_OUTPUT`、学生看到
   “回复格式未通过检查”。修复：`teach-turn.md` / `code-feedback.md` 明确“只填证据 id 字符串，不写对象”，
   资产升至 `.9` 后复测通过。
2. **查询请求参数越界（真实故障）**：模型生成 `COURSE_SEARCH + content_type=LESSON`，K12 校验拒绝后返回
   “查询请求不符合约定，本次未执行”。修复：提示词写明每类工具允许的 `content_type`、日期与 `limit` 约束；
   `local-agent` 语义层同步校验（新增 7 项单测），避免越界请求被当作成功返回。
3. **CodeLab 本地模式完全无法请求 AI 建议（真实故障）**：`_feedback_eligibility` 只允许
   `fixture/knodo`，本地模式返回 `AI_DISABLED`；且请求代码被包在 `gateway_mode == "knodo"` 分支内。
   修复：允许 `local`，本地走同一套确定性快照 + 网关调用路径；反馈来源按 provider 记录 `LOCAL`/`KNODO`，
   UI 显示“本地 DSH”，不再出现 Knodo/“合成反馈”误标（新增 `test_codelab_local_feedback.py`）。
4. **管理端对本地 Agent 的展示误导**（上一轮修复）：表头“执行绑定”、本地行显示本地角色/资产修订、
   校验列显示“本地执行”。
5. **Quiz ORDERING 字段形状**（上一轮修复）：提示词补齐三种题型完整骨架后，小学/初中出题均成功。

**其他验证**

- `local-agent` 测试 50 通过（含查询参数语义 7 项）；资产 29 文件哈希一致；Knodo Creator bundle 镜像一致。
- 后端本轮重复执行 codelab/隔离/authoring/growth 等 56 项通过（1 项真实 runner 桥接用例按设计跳过，
  该链路已由浏览器 CodeLab 用例覆盖）；前端 361 项单测、typecheck、build、ruff 通过。
- 真实模型端到端：教学 / 代码建议 / 出题 / 记忆 / 查询回合均为 `deepseek-v4.1-flash`，`finish_reason=completed`。

**未覆盖与已知限制**

- 个人记忆条目的“更正 / 遗忘”UI 操作未纳入浏览器用例（列表、整理提交与抽取已覆盖）。
- 教研内容包管理端 UI 未走浏览器点测；`LESSON_PACKAGE_DRAFT` 已用真实模型探针验证（约 12s，`activities=4`）。
- 本地运行没有流式中间内容（`on_content` 不产生草稿），SSE 只展示任务状态与最终卡片。
- 前端单测首次运行偶有 2 项 SaaS 时序失败，复跑 361 全通过（既有用例偶发，与本轮改动无关）。

## 上下文与长期记忆 V4（2026-11-25）

**范围与设计**：五层记忆映射、字符/token/字节三层预算、消息零损失、课堂多轮连续性、按需历史检索、统计型上下文轨迹与两个只读接口、记忆三轴（生命周期/可信度/来源可复核性）与五层记忆地图。设计与限制见 [上下文与长期记忆架构](07-context-memory.md)。

**运行状态**：默认 `CONTEXT_BUILDER_MODE=shadow`（构建并记录新包，发送仍是旧装配），`CONTEXT_HISTORY_MODE=free`、`CONTEXT_EPISODIC_MODE=off`；切换 `on` 才发送新包，回退只需设回 `off`。迁移 `0046_context_traces`、`0047_memory_statement_basis` 已随 `alembic upgrade head` 应用。

**验证（2026-11-25 本机）**：

- 后端：全量 656 通过、15 跳过。`.\k12.ps1 check` 的单进程 pytest 在本机会中途触发 `WinError 10055`（Windows 套接字/缓冲区耗尽，既有环境问题），失败点均为创建 TestClient 的套接字而非断言；按三个进程分片执行时全部通过（233 / 222 / 201）。
- 前端：63 个测试文件、374 项单测通过；`typecheck`、`build` 通过。e2e `context-inspector` 2 项、`ai-memory-ui` 4 项通过。
- `local-agent`：53 通过（7 项按设计跳过）；`contracts/test_contracts.py` 41 项通过；`package-knodo.py verify` 通过；DSH 资产 29 文件哈希一致；四个 OpenAPI 导出与前端生成类型语义一致。
- 未纳入浏览器用例：管理端“上下文观测”标签页（组件测试覆盖）、影子/正式切换的真实模型对照（用 fixture 网关验证载荷差异）。
- 仓库与远端 `origin/main` 仍分叉；本轮未 merge/pull，未提交或推送。
