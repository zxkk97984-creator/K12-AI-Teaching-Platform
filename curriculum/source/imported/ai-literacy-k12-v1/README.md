# ai-literacy-k12-v1 —— 面向中小学的 AI 通识课（16 章）

这是一份**可编辑的课程源包**，不是已发布内容。它由 `backend/app/modules/content/ai_literacy_import.py`
转换、`backend/app/scripts/import_content.py import` 导入数据库；学生可见性仍由数据库的审核/发布状态、
学段年级和 release 的 `local_demo_visible` 决定。

## 来源与许可

| 上游 | 用途 | 许可 |
|---|---|---|
| [datawhalechina/ai-edu-for-kids](https://github.com/datawhalechina/ai-edu-for-kids) | 四学段、五模块与学业要求（框架） | CC BY-NC-SA 4.0（README 声明，仓库无 LICENSE 文件） |
| [datawhalechina/open-ai-general-course](https://github.com/datawhalechina/open-ai-general-course) | 高中四章的模块顺序（结构） | 未声明，仅参考结构 |

- 正文为**原创中文改写**，不是上游正文；上游 ref、检索日期与使用范围记录在
  [`source/upstream.json`](source/upstream.json)。
- 框架对照与逐章对应表在 [`source/framework.md`](source/framework.md)。
- 本包登记为 `license_code=UNKNOWN`、`local_demo_visible=true`：仅用于非商业比赛演示，
  不进入正式发布。改编部分的 CC BY-NC-SA 4.0 义务由章节末尾"来源与改编说明"和
  `release.json` 的 `license_notes` 说明。
- 平台许可码目前没有 `CC-BY-NC-SA`，因此不能用许可码字段表达；不要为了让它"看起来可发布"
  把它改成 `PROJECT-ORIGINAL` 或 `PUBLISHED`。

## 目录

```
source/
  manifest.json               # 16 章清单：学段、年级、目标、知识点、Markdown 路径
  upstream.json               # 上游仓库、ref、许可、使用范围
  framework.md                # 课程框架摘编与逐章对应
  chapters/
    primary-lower/*.md        # 小学低段 4 章
    primary-upper/*.md        # 小学高段 4 章
    junior/*.md               # 初中 4 章
    senior/*.md               # 高中 4 章
courses/ai-literacy-k12/      # 由转换器生成
release.json                  # 由转换器生成
inventory.json                # 由转换器生成
```

## 写一章

每章 Markdown 必须严格按下面的顺序使用 8 个 `##` 小节（转换器会拒绝其他顺序）：

```markdown
# 章节标题（必须与 manifest.json 的 title 完全一致）
## 学习目标
## 情境导入
## 知识讲解
## 动手实践
## 常见误区
## 自测与思考
## 本章小结
## 来源与改编说明
```

约束（转换器逐条校验）：

- 汉字数：小学低段 1800–3400，小学高段 2800–4400，初中 3400–5400，高中 4000–6600。
- 不能有外链（`http://`/`https://`）、HTML 标签；除高中外不能有代码围栏。
- 每章 3 条目标、3 个知识点，与 manifest 一致；知识点 slug 全局唯一。
- 不复制上游原句；不做绝对化断言（"AI 一定……"）；术语首次出现给英文。

## 转换与导入

```powershell
. .\scripts\windows\common.ps1
Import-K12RuntimeEnv
cd backend

uv run --locked python -m app.scripts.import_content convert-ai-literacy `
  --source-dir ..\curriculum\source\imported\ai-literacy-k12-v1 `
  --output-dir ..\curriculum\source\imported\ai-literacy-k12-v1

# 先 dry-run，再 apply
uv run --locked python -m app.scripts.import_content import `
  --release-dir ..\curriculum\source\imported\ai-literacy-k12-v1
uv run --locked python -m app.scripts.import_content import `
  --release-dir ..\curriculum\source\imported\ai-literacy-k12-v1 --apply `
  --mirror-dir ..\curriculum\releases
```

修改正文后重新运行转换器会生成新 revision；重复导入不会重复创建。`./k12 setup`/`k12.ps1 setup`
会在非 production 环境自动导入这个包。

## 验收

`backend/tests/test_ai_literacy_curriculum.py` 覆盖：16 章/四学段/48 知识点、必需小节、
无外链、字数区间、可复现转换、幂等导入、四学段开发模式可见、正式模式不可见。
