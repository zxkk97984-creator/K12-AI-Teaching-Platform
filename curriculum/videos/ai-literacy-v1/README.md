# 人工智能通识课动画视频

本目录的 9 个 MP4 原文件对应 `catalog.json` 中的 12 条登记。新版课程视频另有 19 个文件和 26 条登记，清单见 [ai-course-v2](../ai-course-v2/catalog.json)。
按用户确认，小学低段和高段共用第 01–03 支视频，初中使用第 04–06 支，高中使用第 07–09 支。
每个学段各有 3 条视频登记，仓库中的视频文件只保存一次。
清单包含标题、说明、学段、文件大小和 SHA-256，不包含用户账号、运行配置或数据库导出。

用户授权将这批视频收录至当前 GitHub 仓库，未指定开放许可证，因此资源许可仍记为
`UNKNOWN`。教学审核仍为未审核；导入后保持草稿，仅在开发/比赛模式展示。

源码与清单可用下方只读命令核验；数据库实际登记、学生可见性和播放结果需在导入后检查，不从历史数量推断当前状态。
两个清单都通过显式命令导入。从仓库根目录执行：

```bash
# 只读校验文件/清单，不加载凭据、不连接数据库
uv run --project backend --locked python -m app.scripts.import_videos
uv run --project backend --locked python -m app.scripts.import_videos --root curriculum/videos/ai-course-v2

# 导入开发环境。先加载私有配置，使用当前已创建的演示管理员。
. ./scripts/load-runtime-env.sh
uv run --project backend --locked python -m app.scripts.import_videos --apply --admin-username "$T05_DEMO_ADMIN_USERNAME"
uv run --project backend --locked python -m app.scripts.import_videos --root curriculum/videos/ai-course-v2 --apply --admin-username "$T05_DEMO_ADMIN_USERNAME"
```

如果运行中 API 镜像包含这批源码，也可使用已加载配置的 `./scripts/compose.sh exec -T api python -m app.scripts.import_videos --apply --admin-username demo_admin`。
Compose 命令中的 `demo_admin` 应替换为实际管理员名。Windows 可直接运行前两条只读检查，导入前确认私有配置和管理员已就绪。[本地说明](../../../docs/operations/LOCAL_DEV.md)

导入复用现有管理员登记和文件校验服务。再次执行会保留资源 ID、人工编辑、审核和撤回状态；
缺失的同哈希文件可恢复，遇到同名资源类型、学段或视频哈希冲突则停止，不覆盖其他视频。
