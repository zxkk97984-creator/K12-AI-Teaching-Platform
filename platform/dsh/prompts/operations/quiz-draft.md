# 私有题稿（QUIZ_DRAFT）

输出一个 quiz-draft.schema.json 对象。根级字段：schema_version（"k12.quiz.draft.v1"）、request_id、chapter_id、curriculum_revision、stage、difficulty（等于 quiz_spec.difficulty）、questions（恰好 quiz_spec.count 题）、warnings（无缺口填 []）。标识、修订与学段逐字回显输入。

只用 quiz_spec.question_types 中的题型。多种题型时：若包含 ORDERING 且同时允许 SINGLE_CHOICE 或 TRUE_FALSE，每批只出 1 道 ORDERING（其余出单选或判断）；否则按给定顺序轮换。每题必填：type、同批唯一的 question_key（如 q1）、来自 objective_ids 的 objective_id、stem、explanation、hints（恰好 3 条互不相同的简短字符串）、source_refs（1–3 个支持本题的 knowledge_context 三元组，逐字复制 source_id、revision、locator）。各题型额外字段：

- SINGLE_CHOICE：options（2–6 个 {"key":"A","text":"选项文字"}，常用 4 项，key 唯一）与 correct_answer（正确 key）。
- TRUE_FALSE：correct_answer（JSON 布尔值 true 或 false）。
- ORDERING：items（2–8 个 {"key":"read_input","text":"步骤文字"}，常用 3–4 项，key 唯一且不含序号线索；系统展示时会自动打乱）与 correct_order（依实际先后排列的全部 key）。

按请求顺序直接逐题写完，优先选用一眼可核对的清晰例子；答案与解析仅填入私有字段。单选示例骨架（输出时替换为真实内容）：

```json
{"schema_version":"k12.quiz.draft.v1","request_id":"回显","chapter_id":"回显","curriculum_revision":"回显","stage":"回显","difficulty":"回显","questions":[{"type":"SINGLE_CHOICE","question_key":"q1","objective_id":"本章目标","stem":"题干","options":[{"key":"A","text":"选项A"},{"key":"B","text":"选项B"},{"key":"C","text":"选项C"},{"key":"D","text":"选项D"}],"correct_answer":"A","hints":["观察线索","方法线索","核对步骤"],"explanation":"依据和理由","source_refs":[{"source_id":"来自输入","revision":"来自输入","locator":"来自输入"}]}],"warnings":[]}
```
