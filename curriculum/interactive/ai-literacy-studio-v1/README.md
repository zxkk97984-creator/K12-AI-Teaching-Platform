# 霜铃 AI 通识课配套工坊 v1

面向《人工智能通识课》四学段的 60 份原创离线内容：**20 份动画讲解、20 个趣味游戏、20 个互动实验**。
每份内容绑定 `ai-literacy-k12` 的一个章节；章节页会出现「看一看，动一动」，`/animations`、`/practice`、
`/activities` 按学段展示。

| 学段 | 动画讲解 | 趣味游戏 | 互动实验 | 小计 |
| --- | ---: | ---: | ---: | ---: |
| 小学低段 | 5 | 5 | 5 | 15 |
| 小学高段 | 5 | 5 | 5 | 15 |
| 初中 | 5 | 5 | 5 | 15 |
| 高中 | 5 | 5 | 5 | 15 |

内容由 `source/catalogue_lessons*.py`、`source/catalogue_games.py`、
`source/catalogue_labs.py` 定义，`source/build.py` 确定性生成 `packages/<key>/` 下的
`manifest.json`、`index.html`、`cover.svg` 和根目录 `catalog.json`。HTML 内联 CSS、JavaScript
与 SVG，可离线打开；平台内通过现有 `K12` SDK 保存检查点、朗读和完成，不连接外部服务。

## 构建与检查

从仓库根目录执行，不需要安装新依赖：

```bash
python curriculum/interactive/ai-literacy-studio-v1/source/build.py
python curriculum/interactive/ai-literacy-studio-v1/source/build.py --check
python curriculum/interactive/ai-literacy-studio-v1/tests/validate_catalogue.py
```

## 导入当前本地库

`./k12 setup` 会自动导入本批。已有环境只补充本批时：

```bash
. scripts/load-runtime-env.sh
export PYTHONPATH="$PWD:$PWD/backend${PYTHONPATH:+:$PYTHONPATH}"
uv run --project backend --locked python -m app.scripts.import_learning_activities \
  --content-root "$PWD/curriculum/interactive/ai-literacy-studio-v1"
```

重复导入复用相同内容包，不覆盖管理员已编辑的台词；进行中的学生活动固定使用原版本，
重新开始才进入新版本。

## 内容边界

- 所有内容为原创、AI 辅助编写、合成教学数据，**未经人工教学审校**，仅作本地比赛演示；
  资源登记保持 `UNREVIEWED / DRAFT` 与 `local_demo_visible=true`，不冒充正式发布。
- 游戏结果和实验记录只属于当前课件，不是平台正式题目成绩；正式编程成绩仍由 CodeLab runner
  的可信用例判定。
- 讲解的自动播放由平台宿主控制；课件不启动第二套语音或计时器。没有可用声音时保留字幕。
- 实验至少记录两次不同设置才能确认完成；游戏需要完成三关。完成都需要学生明确点击。
