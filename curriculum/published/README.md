# curriculum/published —— 正式发布快照

这里保存正式发布的章节快照，不是当前学生页面的唯一数据来源；学生 API 从 PostgreSQL 按账号学段、年级和内容状态读取。开发/测试可见的合成内容及显式本地演示内容不需要进入本目录，且不能据此称为正式发布或已审校。

正式发布需满足既有服务端条件：

1. `review_status = HUMAN_APPROVED`，有真实审校者和时间记录；
2. `publication_status = PUBLISHED`，有发布身份与时间记录；
3. 非 `is_test_fixture`，且许可不能为 `SYNTHETIC-FIXTURE`。

`app.modules.content.importer.materialize_published` 只物化 `PUBLISHED` 修订，拒绝 `DRAFT/WITHDRAWN`；审核及夹具限制由内容模型与发布业务检查。不把历史任务编号或人工评审状态作为本地比赛展示的前置条件。
本目录是否有 JSON 快照不能用来判断学生目录是否为空，也不能证明开发库内容已经正式发布。检查时分别核对数据库可见性与物化文件，不沿用历史文件数量。
