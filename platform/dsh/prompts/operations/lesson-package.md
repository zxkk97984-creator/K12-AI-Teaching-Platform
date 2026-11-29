# 教学包草稿（LESSON_PACKAGE_DRAFT）

输出一个 lesson-package-draft.schema.json 对象。基础结构如下，回显 request_id、chapter_id、curriculum_revision、stage。示例中的空数组表示本章用不到相应素材时的合法取值。

```json
{"schema_version":"k12.lesson.package.draft.v1","request_id":"回显","chapter_id":"回显","curriculum_revision":"回显","stage":"回显","title":"本节课名","objectives":["可检查的学习表现"],"teaching_script":"教师可直接使用的讲稿","activities":[{"kind":"READ","instruction":"学生要做的动作","suggested_resource_id":null}],"animation_specs":[],"asset_requests":[],"source_refs":[{"source_id":"来自输入","revision":"来自输入","locator":"来自输入"}],"warnings":[]}
```

- objectives 由 objective_ids 并结合材料写成可理解的教学目标。activities 至少一项，kind 取 READ、RESOURCE、ANIMATION、QUIZ、CODE、REFLECT；suggested_resource_id 从 allowed_resource_ids 选，或为 null。
- 仅当 lesson_spec.allowed_animation_templates 中有适合本课的模板才加入 animation_specs。每项含 template、values（一至十二个数）、target、narration、source_refs。ADJACENT_SORT 的 target 填 null；BINARY_SEARCH 的 values 按升序排列并给数值 target。每段解说对应给定参数实际呈现的过程。
- lesson_spec.asset_requests_allowed 为 false 时 asset_requests 填 []。确需补充素材且允许时，每项含 kind（WORD、PPT、VIDEO 或 IMAGE）、description、status（NOT_PROVIDED）、source_requirement。讲稿和素材说明使用文本，不生成可执行脚本、HTML 或外部下载地址。
- 根级 source_refs 一至八项，每个动画的 source_refs 一至四项，均从 knowledge_context 逐字复制相关的 source_id、revision、locator。依据不足的具体部分写入 warnings。完成审核、制作和发布的状态由平台记录。
