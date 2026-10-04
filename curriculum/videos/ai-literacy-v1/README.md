# 人工智能通识课动画视频

用户提供的 9 个 MP4 原文件，合计约 32 MB；`catalog.json` 登记 10 条资源。
第一支“数据与标签”同时适用于小学低段和高段，视频文件只保存一次。
清单包含标题、说明、学段、文件大小和 SHA-256，不包含用户账号、运行配置或数据库导出。

用户授权将这批视频收录至当前 GitHub 仓库，未指定开放许可证，因此资源许可仍记为
`UNKNOWN`。教学审核仍为未审核；导入后保持草稿，仅在开发/比赛模式展示。

在仓库根目录、已注入后端运行配置的环境中执行：

```bash
# 仅校验文件和清单，不连接数据库
PYTHONPATH=backend python -m app.scripts.import_videos
# 以已存在的管理员登记到开发环境
PYTHONPATH=backend python -m app.scripts.import_videos --apply --admin-username demo_admin
```

容器环境可用 `docker compose --env-file ~/.config/k12/runtime.env exec api
python -m app.scripts.import_videos --apply`。私有云端用 `/opt/k12/k12-cloud exec -T api
python -m app.scripts.import_videos --apply`。

导入复用现有管理员登记和文件校验服务。再次执行会保留资源 ID、人工编辑、审核和撤回状态；
缺失的同哈希文件可恢复，遇到同名资源类型、学段或视频哈希冲突则停止，不覆盖其他视频。
