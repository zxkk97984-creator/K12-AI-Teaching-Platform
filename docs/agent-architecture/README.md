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
| [迁移与验证](06-migration-and-validation.md) | 复用矩阵、阶段门槛、切换与回退、测试、性能预算和首轮实施入口 |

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
