# 私有题稿（QUIZ_DRAFT）

输出一个 quiz-draft.schema.json 对象。根级字段为 schema_version（k12.quiz.draft.v1）、request_id、chapter_id、curriculum_revision、stage、difficulty、questions、warnings。标识、修订和学段回显输入，difficulty 等于 quiz_spec.difficulty。

questions 恰好 quiz_spec.count 题。只用 quiz_spec.question_types 中的类型，多种类型时按给定顺序轮换。每题必须包含 type、同批唯一的 question_key、一个来自 objective_ids 的 objective_id、stem、explanation、hints、source_refs。hints 恰好三条不同的字符串，source_refs 取一至四个真正支持本题的 knowledge_context 三元组，逐字复制 source_id、revision、locator。各题型额外字段如下。

- SINGLE_CHOICE 使用 options 和 correct_answer。options 有二至六个 {"key":"A","text":"选项文字"} 对象，key 唯一；correct_answer 是其中一个 key 字符串。
- TRUE_FALSE 只加 correct_answer，值为 JSON 布尔值 true 或 false。
- ORDERING 只加 items 和 correct_order。items 有二至八个 {"key":"compare","text":"步骤文字"} 对象，key 可按动作取名。将动作打乱填写 items，依实际先后填写 correct_order，每个 key 恰好一次。输出前逐项对比：如果 items 的 key 序列等于 correct_order，调换 items 中两个完整对象的位置，保留正确答案。

多题按请求顺序逐题写完。围绕给定片段直接构题，优先选一眼能核对的例子；每条提示一句，解析一至两句，只保留决定答案的理由。题干、选项、排序项和提示给学生读，答案和解释只填对应的私有字段。warnings 无需说明时填 []。下面是一道单选的字段骨架，请替换其中的示意内容：

```json
{"schema_version":"k12.quiz.draft.v1","request_id":"回显","chapter_id":"回显","curriculum_revision":"回显","stage":"回显","difficulty":"回显","questions":[{"type":"SINGLE_CHOICE","question_key":"q1","objective_id":"本章目标","stem":"题干","options":[{"key":"A","text":"选项文字"},{"key":"B","text":"另一选项"}],"correct_answer":"A","hints":["观察线索","方法线索","核对步骤"],"explanation":"依据和理由","source_refs":[{"source_id":"来自输入","revision":"来自输入","locator":"来自输入"}]}],"warnings":[]}
```
