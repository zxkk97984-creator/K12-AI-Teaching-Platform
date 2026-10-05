# 霜铃 AI 探索工坊 v1

18 份原创、AI 辅助编写的离线互动内容：四学段各 3 个 `GAME`，初中和高中各 3 个 `EXPERIMENT`。使用合成数据与简化模型，未经人工教学审校；以本地比赛演示内容登记，不改为正式发布或正式练习成绩。

| 学段 | 新增趣味游戏 | 新增互动实验 |
| --- | --- | --- |
| 小学低段（1–3 年级） | 图案花园、机器人邮递员、图卡整理员 | — |
| 小学高段（4–6 年级） | 二进制灯笼、关键词寻宝、推荐书屋 | — |
| 初中 | 邻居救援队、有序书架、消息守门员 | 浇水判断、邻居地图、样例多样性 |
| 高中 | 模型检验站、泛化挑战杯、数据分组守门员 | 梯度下降、模型复杂度、少数类检测 |

每个目录包含 `index.html`、`manifest.json`、`cover.svg`。HTML 内联脚本、样式与 SVG，可直接离线打开；独立模式的进度只保留在当前页面。平台通过现有 K12 SDK 保存当前账号的操作、关卡和比较记录，恢复后重新计算图形和结果。失败时保留内存操作并提供“重试保存”；完成须明确点击，不因访问最后环节而自动完成。实验至少记录两次不同设置，游戏需要完成三关。记录数量最多保留 12 组。

画布中的模型不连接外部服务。平台内的朗读和问老师沿用已有宿主功能；独立模式明确说明它们不可用。内容仍由现有 sandbox、CSP、CSRF 与业务归属校验保护。

数学模型包括欧氏距离 K 近邻、按阈值计算混淆矩阵、最小二乘直线、最近样例、拉格朗日插值和二次函数的梯度下降。输出按当前输入实际计算。精确率／召回率的分母为零时标为“未定义”，合成分类分数不冒充校准概率。

## 构建与检查

从项目根目录执行，无需安装新依赖：

```bash
python3 curriculum/interactive/ai-playgrounds-v1/source/build.py
python3 curriculum/interactive/ai-playgrounds-v1/source/build.py --check
node --test curriculum/interactive/ai-playgrounds-v1/tests/models.test.cjs
```

唯一维护源为 `source/catalogue.py`、`source/math.js`、`source/runtime.js` 和 `source/style.css`。`source/build.py` 确定性生成 HTML、清单、封面及目录；生成后一起保留，不提交临时 ZIP。包由已有导入器在内存中创建。`catalog.json` 绑定相关已有课程章节，不创建重复课程。

## 导入当前本地库

`./k12 setup` 会导入这批内容。已有环境只补充本批时：

```bash
. scripts/load-runtime-env.sh
export PYTHONPATH="$PWD:$PWD/backend${PYTHONPATH:+:$PYTHONPATH}"
uv run --project backend --locked python -m app.scripts.import_learning_activities \
  --content-root "$PWD/curriculum/interactive/ai-playgrounds-v1"
```

刷新对应学段的 `/practice` 查看游戏；初高中从 `/activities` 查看实验。共享资料库也能按用途和学段筛选。重复导入不重复建资源，沿用版本和管理员已有台词修改；源码升级参照 `docs/operations/INTERACTIVE_CONTENT.md` 的 `--upgrade-from` 方式，先在仓库外备份旧源文件。已有学生活动继续锁定原内容版本，不强制迁移进度。
