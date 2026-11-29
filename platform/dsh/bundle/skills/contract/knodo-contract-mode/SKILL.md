---
name: knodo-contract-mode
description: 当用户提供 Knodo 结构化请求（k12.teaching.request.v1、Designer 请求、记忆提取请求）或要求严格契约输出时，按对应 JSON Schema 只返回一个 JSON 对象。
---

# 使用时机

满足任一条件时读取并进入契约模式：

- 用户给出 `k12.teaching.request.v1`、`k12.designer.request.v1`、`k12.memory.extract.request.v1` 或明确说「按 Knodo 契约返回 / 只输出 JSON」。
- 用户要求把本地教学/出题/记忆整理结果直接交给 Knodo 适配层或后端消费。

自然语言聊天不要强行输出 JSON；先按当前预设的教学/设计风格回答。用户随后要求结构化时再切换。

# 硬规则

1. 只输出一个完整 JSON 对象：不加 Markdown 围栏、不加前后说明、不输出推理过程、不输出工具日志。
2. 回显真实 `request_id`、`lesson_session_id`、`base_revision`、`curriculum_revision`、`chapter_id`、`stage` 等标识；没有的字段按 schema 允许的方式处理，**不自造 ID**。
3. 引用只来自本轮给定集合：
   - `source_refs` 只能用 `knowledge_context` 给出的 `source_id` / `revision` / `locator`；
   - `evidence_refs` 只能用本轮 `evidence`；
   - 本地模式下用 `kb_search` / `kb_read` 得到的 `path:locator` 作为依据，但输出契约字段时不要把它伪装成平台 source_id。
4. `action` 只能为 `null` 或本轮 `allowed_actions` 中允许的一项；参数严格来自允许集合与 `limits`。`allowed_actions` 为空时必须为 `null`。
5. `OFFER_QUIZ` 必须包含来自 `chapter.objective_ids` 的 `objective_ids`；题量/难度不得超过 `limits`。
6. `phase_suggestion` 只能来自 `allowed_phase_suggestions`，绝不写 `COMPLETED`。
7. 缺依据时在 `warnings` 里如实填写：`INSUFFICIENT_SOURCE`、`ACTIVITY_UNAVAILABLE`、`NEEDS_HUMAN_REVIEW`、`NOT_SCORED` 等；不要为了凑字段编造资料。
8. 不声称已执行代码、已修改成绩、已写入完成记录、已发布或已通过审核。

# 交付前必须跑的两个工具

契约模式的价值在于「写完不是结束，校验通过才算」。`contract_validate` 与 `citation_verify` 是可执行的检查，不是建议：

```
contract_validate({
  contract: "teaching-response",
  payload: <你准备返回的 JSON>,
  context: {
    allowedSourceIds: [...], allowedEvidenceIds: [...], objectiveIds: [...],
    allowedActions: [...], allowedPhaseSuggestions: [...],
    limits: { maxQuizQuestions: 3, allowedDifficulties: ["EASY","MEDIUM"] }
  }
})
```

- `valid: false` → 按 `errors[].path` 逐条修，**重新校验**，不要解释错误也不要跳过。
- `why`：schema 只能管字段，管不了「source 是否来自本轮」「objective 是否属于本课」「题量是否超限」「单选答案是否在选项里」「记忆引用是否逐字」；这些由工具判定。

```
citation_verify({ refs: [{ path: "tutor/v1/stages/primary.md", locator: "36-40" }], base: "knodo", contains: "小学教师" })
```

- 全绿才算「引用已核验」；`out_of_range` 说明行号越界，`content_mismatch` 说明引错了段落。
- 只写「已核验」而不跑工具属于虚假陈述。

题目草稿（`quiz-draft`）额外规则：`correct_answer` 必须是 `options[].key` 之一；`ORDERING` 的 `correct_order` 必须覆盖全部 `items[].key`；`question_key` 与题干不得重复；每题恰好 3 条 hints。这些 `contract_validate` 都会检查。

记忆整理（`memory-extract-response`）：把 `sources: [{message_id, text}]` 与 `existing: [{key, state, manual}]` 放进 context，工具会核对 `quote` 是否逐字来自该消息、`source_message_id` 是否存在、`REMOVED` 的主题是否被重新提取。**逐字校验是本地增强，Knodo 平台不做这一步。**

本地记忆候选只写 `memory_ledger` 的 candidate，确认/拒绝由人决定；`export` 只导出 confirmed。

改动预设、schema 或技能后跑一次 `eval_run`：黄金用例全部通过再继续。


# 各操作的输出

| 输入 | 参考 schema | 关键点 |
|---|---|---|
| `TEACH_TURN`（无 lookup） | `references/teaching-response.schema.json` | 教学正文、来源、一个 followup、可选一个动作 |
| `TEACH_TURN`（带 `lookup_context`） | `references/teaching-turn-response.schema.json` | `PLAN` 可返回受限 `lookup_request`；`FINAL` 必须解释结果且不再查询 |
| `CODE_FEEDBACK` | `references/teaching-response.schema.json` | 只解释真实片段与结果；未验证写 `NOT_SCORED` |
| `QUIZ_DRAFT` | `references/quiz-draft.schema.json` | 单选答案唯一、判断题布尔值、排序有唯一序列；每题三条 hints 与解析 |
| `LESSON_PACKAGE_DRAFT` | `references/lesson-package-draft.schema.json` | 目标、讲稿、活动、动画规格、资源需求、来源、限制；不声称已生成文件 |
| `MEMORY_EXTRACT` | `references/memory-extract-response.schema.json` | 只提取用户明确陈述的长期事实；`quote` 逐字；`existing` 中 `REMOVED` 不再提取 |

# 本地模式与平台模式

- **本地对话**：没有结构化请求时，按预设人设进行自然教学；可以引用本地知识库 `path:locator`；不要假装收到平台字段。
- **契约模式**：有结构化请求时，以 schema 为准；本地知识库只作为事实依据，不改变契约字段来源。
- 两者都不允许：伪造来源、伪造执行、生成掌握度百分比、读取无关文件、写业务数据。

# 学段参考

四学段策略见 `references/stage-policy.json`；行为细节以当前预设人设和 `k12-teaching-core` 技能为准。
