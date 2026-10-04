# curriculum/releases —— 修订镜像（非学生可见）

`import --apply` 默认将已校验修订写为本目录中的 JSON 镜像，也可通过 `--mirror-dir` 指定目标（`backend` 目录示例：`--mirror-dir ../curriculum/releases`）：

```
curriculum/releases/<release_key>/<course_slug>/<chapter_slug>-r<revision>.json
```

- 快照是数据库修订的**镜像**，数据库才是权威；文件写失败记为 `mirror_pending`，重跑导入即可补齐。
- 快照内含 `content_hash`，可与数据库行比对；重复导入可按已校验源包重新生成镜像，文件原子写入；业务修订的不可变性由导入器对数据库内容哈希检查保证，目录不是独立权限或发布依据。
- 本目录**不是**学生可见目录：这里可以包含未审校、未发布的草稿。`curriculum/published/` 保存正式发布快照；当前学生 API 从数据库按学段、年级、审核/发布及本地演示标记筛选，开发演示不要求先写入 published 目录。
