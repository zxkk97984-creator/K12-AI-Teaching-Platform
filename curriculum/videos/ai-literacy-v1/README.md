# 人工智能通识课动画视频

用户提供的 9 个 MP4 原文件，合计约 32 MB；`catalog.json` 登记 12 条资源。
按用户确认，小学低段和高段共用第 01–03 支视频，初中使用第 04–06 支，高中使用第 07–09 支。
每个学段各有 3 条视频登记，仓库中的视频文件只保存一次。
清单包含标题、说明、学段、文件大小和 SHA-256，不包含用户账号、运行配置或数据库导出。

用户授权将这批视频收录至当前 GitHub 仓库，未指定开放许可证，因此资源许可仍记为
`UNKNOWN`。教学审核仍为未审核；导入后保持草稿，仅在开发/比赛模式展示。

2026-10-04 已补齐开发库的小学低段登记；按学生可见性服务核对，四个学段各可读取 3 支 MP4，原文件校验通过。资源保持开发/比赛模式可见，未逐项播放。
`./k12 setup` 不自动导入视频；在仓库根目录执行：

```bash
# 只读校验文件/清单，不加载凭据、不连接数据库
uv run --project backend --locked python -m app.scripts.import_videos
# 导入开发环境；先加载私有配置，管理员名改为本机实际已存在的账号
. ./scripts/load-runtime-env.sh
uv run --project backend --locked python -m app.scripts.import_videos --apply --admin-username demo_admin
```

如果运行中 API 镜像包含这批源码，也可使用已加载配置的 `./scripts/compose.sh exec -T api python -m app.scripts.import_videos --apply --admin-username demo_admin`。
`demo_admin` 是脚本默认值，不保证当前数据库已有该账号；没有管理员时先按[本地说明](../../../docs/operations/LOCAL_DEV.md)初始化。云端入口与状态需要单独核实，不将本机目录当作云端最新配置。

导入复用现有管理员登记和文件校验服务。再次执行会保留资源 ID、人工编辑、审核和撤回状态；
缺失的同哈希文件可恢复，遇到同名资源类型、学段或视频哈希冲突则停止，不覆盖其他视频。
