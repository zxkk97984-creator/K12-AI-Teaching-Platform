# 霜铃 K12 本地智能体

这个 bundle 把 Knodo 的 K12 助手角色带到本机 DeepSeek Harness，并在此之上加了一层**可执行的正确性保证**：

- **兼容层**：小学/初中/高中教师、教研助手、记忆整理、配置运维
- **升级层**：教学总控、教学审校
- **确定性工具**：契约校验、引用核验、记忆账本、黄金用例评测
- **本地只读知识库**：`kb_list` / `kb_search` / `kb_read`

它不调用 Knodo API，不复制平台账号，也不改平台配置；它复用本地的提示词、契约、技能与课程资产，让同样的角色以更可验证的方式运行。

## 安装了什么

| 预设 id | 名称 | 对应 | 主要工具 |
|---|---|---|---|
| `knodo-primary` | 霜铃 · 小学教师 | Knodo 小学教师 Bot | 知识库、技能、契约校验 |
| `knodo-junior` | 霜铃 · 初中教师 | Knodo 初中教师 Bot | 知识库、技能、契约校验 |
| `knodo-senior` | 霜铃 · 高中教师 | Knodo 高中教师 Bot | 知识库、技能、契约校验 |
| `knodo-designer` | 霜铃 · 教研助手 | Knodo 教研助手（Designer） | 知识库、技能、文件、契约校验、present |
| `knodo-memory` | 个人记忆整理助手 | Knodo 记忆整理（MEMORY_EXTRACT） | 技能、契约校验、记忆账本（候选） |
| `knodo-ops` | Knodo · 配置与运维 | 本地新增 | 知识库、技能、文件、联网、契约校验 |
| `knodo-orchestrator` | 霜铃 · 教学总控 | 升级层 | 知识库、契约、引用核验、子智能体/工作流、todo、present |
| `knodo-reviewer` | 霜铃 · 教学审校 | 升级层 | 知识库、契约、引用核验、文件（只读）、todo |

教师预设没有 shell、联网、写文件或代码执行，和 Knodo 教师契约的禁令一致。设计理念、规则清单与未完成项见 [docs/ARCHITECTURE_V2.md](docs/ARCHITECTURE_V2.md)。

## 四个确定性工具

| 工具 | 作用 |
|---|---|
| `contract_validate` | 校验 8 个线下契约：JSON Schema + 语义规则（来源白名单、objective 归属、动作/题量限制、单选答案一致性、记忆逐字引用） |
| `citation_verify` | 把 `路径:行号` 解析到真实文件，核对行号范围，可要求窗口包含指定短语 |
| `memory_ledger` | 追加式、哈希链校验的记忆候选账本；确认/拒绝是新记录，只导出 confirmed |
| `eval_run` | 黄金用例回归：改预设/schema/技能后跑一遍，逐例报告通过/失败与错误码 |

## 知识库

`kb_list` / `kb_search` / `kb_read` 是只读词汇检索（中文二元/三元组 + 英文词），不是向量检索：

- `classroom`：`E:\K12\platform\knodo\bundles\classroom\content`
- `curriculum`：`E:\K12\curriculum`
- `knodo`：`E:\K12\platform\knodo`（提示词、契约、技能、阶段策略）
- `knodo-docs`：`E:\K12\docs\integrations\knodo`

搜索结果是 `path:locator`，可直接作为引用坐标；读取限制在配置根目录内，拒绝越界与符号链接逃逸。

## 契约模式

三位教师、教研、记忆整理、总控都支持 Knodo 结构化契约：

- 用户粘贴 `k12.teaching.request.v1`、`k12.designer.request.v1`、`k12.memory.extract.request.v1` 等请求；或
- 用户明确说「按 Knodo 契约返回 / 只输出 JSON」。

此时智能体读取 `knodo-contract-mode` 技能，只输出一个符合 schema 的 JSON 对象，并在返回前调用 `contract_validate` / `citation_verify` 自查。没有结构化请求时按人设自然对话，不强制 JSON。

## 安装与验证

安装：`plugin_manager install_bundle`，target 为本目录绝对路径 `E:\Deepseek-harness project\knodo-agents`。

三套离线脚本，都不需要 DSH 进程，直接注册在假上下文上跑真实工具：

```powershell
cd "E:\Deepseek-harness project\knodo-agents"
node scripts/test-kb.mjs        # 知识库工具：检索、读取、越界拒绝
node scripts/test-contract.mjs  # 契约校验、引用核验、账本哈希链、黄金用例
python scripts/dump-preset-configs.py
node scripts/test-presets.mjs   # 按真实 patch 配置逐个激活 8 个预设并各跑一个工具
```

已验证（2026-11-24）：

| 项 | 结果 |
|---|---|
| 8 个 preset 行注册与激活（desktop profile） | `list_plugins` 显示 `preset-knodo-*` 8 行全部 `active` |
| `dsh-knodo-agents`、`/kb`、`/contract` 模块解析 | 从 profile 目录 `import` 成功 |
| 知识库工具 | 中文/英文检索、行号定位、路径穿越与绝对路径越界被拒 |
| 契约校验 | 8 条黄金用例全部通过；手工构造的非法 payload 被拒（PHASE_INVALID、UNSAFE_MARKDOWN） |
| 引用核验 | 真实文件通过；越界、路径穿越、内容不符分别返回 `out_of_range` / `not_found` / `content_mismatch` |
| 记忆账本 | 追加、去重、确认、拒绝、只导出 confirmed；篡改一行后 `verify` 报哈希链失败 |
| 预设配置集成 | 8 个预设按 patch 真实配置激活 `kb`/`contract` 行，工具数、检索命中与黄金用例符合预期 |

`scripts/test-presets.mjs` 还会断言每个工具的输出 schema 属于注册表支持的子集（`type/oneOf/properties/required/additionalProperties/items/enum/const` + 注释，`required` 必须是对象节点上的数组）。这条规则是真实运行抓出来的：写成属性级 `required: true` 会在 Host 注册工具时直接报 `JsonSchemaError`。

### 真实 Host 运行验证（headless 临时 profile）

用一个独立的 `knodo-verify` profile（由 headless 模板创建，不碰 desktop profile）真实启动 Host、真实调用模型：

```powershell
dsh plugin --profile knodo-verify add "E:\Deepseek-harness project\knodo-agents"
dsh --profile knodo-verify --patch evals\verify-overlay.yml "<task>"
dsh --profile knodo-verify --patch evals\verify-preset-fragment.yml "<task>"
```

| 检查 | 真实结果 |
|---|---|
| 工具可用性 + 模型调用 | 模型实际调用 `eval_run` 与 `kb_search`，回报 `8/8 通过`、首个命中 `tutor\v1\stages\primary.md` 第 36-39 行 |
| 预设定义注册 | 挂载 `agent-preset-registry` 后 8 个 preset 全部激活，无声明错误 |
| 技能目录 | `skill` 工具成功加载 `k12-teaching-core`，读到 `references/teaching-request.schema.json` 等；技能目录列出 `k12-teaching-core`、`k12-assessment-author`、`k12-content-author` |
| 契约校验 | 对 `{"schema_version":"k12.quiz.draft.v1"}` 返回 7 条 `REQUIRED`，首条为缺失 `request_id` |

这轮真实运行修掉了一个离线测试没覆盖的缺陷：工具输出 schema 用了属性级 `required: true`，Host 注册时直接 `JsonSchemaError`。已改为对象级 `required` 数组，并把该约束加入离线断言。

**仍未验证：** 在 web profile 的会话里选择预设后，persona 是否按预期挂载、该预设的完整工具组合与模型行为。headless profile 没有 `agentPresets` 服务，预设只会停在 `pending`；这一步需要新开一个 DSH 会话人工试用，或后续接 web 端的会话 API。临时 profile 可用 `Remove-Item -Recurse "$HOME\.dsh\profiles\knodo-verify"` 删除。

## 与 Knodo 的差异

| 能力 | Knodo | 本 bundle |
|---|---|---|
| 教师/教研/记忆角色 | 平台 Bot | 本地 Agent 预设 |
| 知识库 | 平台知识库 + `knowledge_context` | 本地只读 `kb_search` / `kb_read` |
| 技能 | 平台 Skill / `k12-*` | `skill-filesystem` 挂载同一批 SKILL.md |
| 结构化契约 | 平台网关强制（模型不可见） | 工具自查 + schema 副本，返回前校验 |
| 长期记忆 | 空间记忆开关（当前禁用） | 候选账本 + 人工确认，可导出 confirmed |
| 学段路由 | `/admin/ai` 按 Bot 路由 | 用户选择预设 |
| 发布渠道 | 支付宝/微信/Web/API | DSH 会话、schedule、webhook、SDK |
| 运行隔离 | 平台多租户沙箱 | 本机 DSH 沙箱与权限预设 |

## 已知限制

- 不调用 Knodo，不验证平台当前余额、Bot 状态或路由；平台状态以 `/admin/ai` 与实时探测为准。
- 本地知识库是词法检索，不能替代平台向量召回；口语化提问可能需要多次换词。
- 教师预设没有 `read` 工具，只能读配置的知识库；需要读其他文件时请改用教研/总控/审校，或直接粘贴内容。
- 知识库根目录写死为本机绝对路径；移动仓库或 Knodo 资产后需要更新 `cordis.patch.yml` 并重装。
- `contract_validate` 的 schema 是本地副本，平台改契约后需要同步。
- 哈希链只证明本地账本未被静默改动，不等于平台侧记忆未被改动。
- 预设使用当前 DSH 的默认模型；模型不支持工具调用时，工具不可用。

## 安全

- 不包含任何 PAT、Cookie、密钥或学生数据。
- 记忆整理不读取文件、不联网；只能写候选到本地账本，确认由人完成。
- 知识库工具只读，路径限定在配置根目录。
- 运维预设人设要求永不输出 `KNODO_PAT` 或完整 `runtime.env`；如需核对，只显示变量名与是否已配置。

线上配置只读快照见 [docs/KNODO_LIVE_CONFIG.md](docs/KNODO_LIVE_CONFIG.md)；本地设计细节见 [docs/DETAIL.md](docs/DETAIL.md)。
