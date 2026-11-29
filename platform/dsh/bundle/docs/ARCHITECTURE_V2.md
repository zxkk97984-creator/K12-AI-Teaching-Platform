# 霜铃 K12 智能体升级架构（v2）

这份文档说明：本 bundle 不是把 Knodo 搬到本机，而是在保留兼容层的基础上，**用可执行机制替换平台里靠约定和人工保证的部分**。

## 1. 为什么要升级

只读核对线上 Knodo（见 [KNODO_LIVE_CONFIG.md](KNODO_LIVE_CONFIG.md)）后，可以看到它的运行方式：

```
本地后端 → 组织平台 → 选定 Bot → 系统提示词 + Skill + 空间 Plugin → 模型 → 结构化 JSON → 后端校验后落库
```

它对 K12 场景很有效，但有四个结构性问题：

| 问题 | 现象 | 根因 |
|---|---|---|
| 契约靠「提示词要求」 | 模型偶尔漏字段、编 objective_id、题量与 limits 不符 | 平台校验在服务端、对模型不可见，模型无法自查 |
| 引用不可证 | `source_refs` 只是 ID 字符串，无法确认真支持正文 | 平台没有把「行号 → 文件窗口」这一步做成可调用能力 |
| 记忆半自动 | 提取后自动落库，用户看不到候选、也难撤回 | 记忆是副作用，不是可审阅的账本 |
| 无法回归 | 改提示词后只能靠一次真实调用「感觉」效果 | 没有可重复的评测用例 |

本机运行 DeepSeek Harness 后，这些都可以变成**模型可调用、结果可验证、过程可审计**的工具与预设。

## 2. 升级层做了什么

### 2.1 兼容层（保持不变）

`knodo-primary` / `knodo-junior` / `knodo-senior` / `knodo-designer` / `knodo-memory` / `knodo-ops`，和线上 5 个 Bot + 1 个本地运维角色一一对应：同样的提示词职责、同样的 Skill 绑定、同样的只读知识库。

### 2.2 新增：四个确定性工具（`dsh-knodo-agents/contract`）

| 工具 | 输入 | 输出 | 替换掉的人工保证 |
|---|---|---|---|
| `contract_validate` | 契约名 + 候选 JSON + 请求上下文 | `valid`、逐条 `errors[{path,code,message}]`、`warnings` | 「模型应该会按 schema 返回」 |
| `citation_verify` | `path` + 行号范围（+ 可选必含短语） | 每条引用的 `verified/out_of_range/content_mismatch/not_found` | 「引用看起来是对的」 |
| `memory_ledger` | 候选事实 / 确认 / 拒绝 / 导出 | 追加式记录 + 哈希链校验 | 「记忆已经存好了」 |
| `eval_run` | 黄金用例目录 | 逐例通过/失败与错误码 | 「改完之后应该没问题」 |

关键设计：

- **模型自检在返回之前**。工具在会话里、由模型调用，错误能当场修；不是等服务端拒绝才发现。
- **确定性优先**。JSON Schema 子集 + 语义规则都是纯函数；同样的输入永远同样的结论，不受模型随机性影响。
- **可审计**。记忆账本每条记录带 `prevHash`/`hash`，改动一行就能被 `verify` 发现；确认/拒绝是新增记录，不覆盖历史。
- **可回归**。`evals/cases/*.json` 是黄金用例，改预设或 schema 后跑一次就知道有没有破坏契约。

### 2.3 语义规则清单（schema 管不到的部分）

| 规则 | 契约 | 错误码 |
|---|---|---|
| `source_refs` 必须来自本轮 `knowledge_context` | teaching-* | `SOURCE_NOT_ALLOWED` |
| `evidence_refs` 必须来自本轮 `evidence` | teaching-* | `EVIDENCE_NOT_ALLOWED` |
| `allowed_actions` 为空时 `action` 必须为 `null` | teaching-* | `ACTION_NOT_ALLOWED` |
| `OFFER_QUIZ.objective_ids ⊆ chapter.objective_ids` | teaching-* | `OBJECTIVE_NOT_ALLOWED` |
| 题量/难度不得超过 `limits` | teaching-* | `LIMIT_EXCEEDED` |
| `phase_suggestion` 只能是允许值，绝不 `COMPLETED` | teaching-* | `PHASE_INVALID` / `PHASE_NOT_ALLOWED` |
| 学生可见 Markdown 不得含脚本或 `javascript:` | teaching-* | `UNSAFE_MARKDOWN` |
| 单选题答案必须是选项 key；排序题必须覆盖全部 item；题号/题干不得重复；恰好 3 条 hints | quiz-draft | `ANSWER_NOT_IN_OPTIONS` / `ORDER_LENGTH` / `DUPLICATE_KEY` / `DUPLICATE_STEM` / `HINTS_COUNT` |
| `asset_requests` 不得声称已生成文件 | lesson-package-draft | `ASSET_CLAIMED` |
| 记忆 `quote` 必须逐字来自 `sources`；`REMOVED` 不得重现；`manual` 不得覆盖 | memory-extract-response | `QUOTE_NOT_VERBATIM` / `REMOVED_KEY` / `MANUAL_KEY` |

### 2.4 新增：两个编排预设

| 预设 | 角色 | 与兼容层的区别 |
|---|---|---|
| `knodo-orchestrator` 教学总控 | 编排者 | 串起「检索 → 起草 → 校验 → 核验 → 交付」，可并行委派子智能体，但**校验与核验必须由总控自己做** |
| `knodo-reviewer` 教学审校 | 对抗式审校 | 只审不改，固定输出 PASS / NEEDS_FIX / BLOCK 与分级问题清单，必须真的跑校验工具 |

这两个角色在 Knodo 上没有对应 Bot：平台里「审校」是人工环节，「编排」是后端代码。放到本地后，它们变成能被复用、能被评测的智能体。

### 2.5 记忆从「自动写入」改为「账本 + 人工确认」

```
对话 → memory-extract 候选 → memory_ledger(append) → candidate
                                    ↓ 人确认 / 拒绝
                              confirm / reject（新增记录）
                                    ↓
                              export（只导出 confirmed）
```

- 不覆盖、不删除、可追溯；哈希链让「悄悄改一条」留下痕迹。
- `manual=true` 的条目禁止被模型覆盖。
- 平台侧记忆开关当前是禁用状态（见快照），本地账本不依赖平台。

## 3. 与线上架构的对照

| 维度 | Knodo 线上 | 本 bundle | 谁更好 |
|---|---|---|---|
| 角色定义 | 平台 Bot + 系统提示词 | Agent 预设（persona + 工具组合 + 技能） | 预设可版本化、可 diff |
| 契约保证 | 服务端校验（模型不可见） | 模型可调用的确定性校验 | 本机可自查、可回归 |
| 引用 | source_id 字符串 | path + 行号 + 内容核验 | 可证伪 |
| 记忆 | 平台开关 + 提取落库 | 候选 + 哈希链账本 + 人工确认 | 可审计、可撤回 |
| 教研技能 | 平台 Skill 绑定 | 同一批 SKILL.md 挂载 | 一致 |
| 知识库 | 平台知识库（当前未引用共享库） | 本机只读 kb_search/kb_read | 本地零成本；语义检索弱 |
| 模型 | kimi-k2.7 | DSH 当前默认模型，可切换 | 可换模型对比 |
| 学段路由 | `/admin/ai` 按 Bot 路由 | 选择预设 | 平台更适合多用户分发 |
| 发布渠道 | 支付宝/微信/Web/API | 会话/schedule/webhook/SDK | 平台强 |
| 多租户与配额 | 平台提供 | 本机单用户（DSH 沙箱） | 平台强 |

结论：**不是替代关系**。Knodo 强在分发、多租户、渠道与配额；本 bundle 强在可测试、可审计、可改、可换模型。教学内容的「正确性保证」放在本地更合适，「交付到学生手里」放在平台更合适。

## 4. 使用路径

1. 安装本 bundle（`plugin_manager install_bundle`）。
2. 新开会话，选择预设：
   - 日常讲课、答疑 → `knodo-primary/junior/senior`
   - 出题、课程包草稿 → `knodo-designer`
   - 记忆候选整理 → `knodo-memory`（只产出候选）
   - 跨角色备课、需要并行与校验 → `knodo-orchestrator`
   - 交付前挑错 → `knodo-reviewer`
3. 契约模式：粘贴结构化请求，或说「按 Knodo 契约返回」。
4. 交付前：`contract_validate` 全绿 + `citation_verify` 全绿。
5. 改过预设/schema/技能后：`eval_run` 全绿。

## 6. 验证状态

离线：知识库工具、8 条黄金用例、引用核验四种结果、账本哈希链与篡改检测、按真实 patch 配置逐个激活预设，全部通过；`test-presets.mjs` 还断言工具输出 schema 属于注册表支持的子集。

真实 Host（headless 临时 profile `knodo-verify`，不碰 desktop profile）：

- 模型真实调用 `eval_run` → `8/8 通过`；调用 `kb_search` → 首个命中 `tutor\v1\stages\primary.md:36-39`；
- 挂载 `agent-preset-registry` 后 8 个预设定义全部注册成功；
- `skill` 工具成功加载 `k12-teaching-core` 并读到 references；
- `contract_validate` 对残缺 payload 返回 7 条 `REQUIRED`。

这轮真实运行修掉一个离线测试漏掉的缺陷：工具输出 schema 用了属性级 `required: true`，Host 注册时报 `JsonSchemaError`；已改为对象级 `required` 数组并加入离线断言。

**仍未验证：** web 会话中选择预设后的 persona 挂载与完整工具组合（headless 无 `agentPresets`，预设只会 `pending`）。

## 7. 尚未完成（诚实清单）

- `contract_validate` 只覆盖本项目 8 个契约；平台新增字段需要同步 schema 副本。
- 知识库是词法检索，不是向量召回；口语化提问需要换词重试。
- 哈希链只证明「本地账本未被静默改动」，不等于平台侧记忆未被改动。
- 子智能体是否继承父预设尚未逐一验证；编排者被要求在任务描述里自带上下文，避免依赖继承。
- `eval_run` 目前是契约级用例，不含真实模型端到端回归（需要录制/回放或真实调用额度）。
- 与 Knodo 平台的实际联调未在本轮进行：本地不调用 Knodo API，不验证平台余额、Bot 状态与路由。
