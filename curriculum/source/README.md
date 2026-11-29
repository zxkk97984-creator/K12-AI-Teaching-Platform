# curriculum/source —— 可编辑课程源（不是发布目录）

这里的文件是**课程源**：经转换、带来源与许可登记，但**尚未**经过真实人工审校。
学生端可见性由 PostgreSQL 的章节审核/发布状态、访问范围和 release 标记共同决定，不由目录结构决定。默认 `scope=learner` 使用本人学段/年级；教学资料库使用 `scope=library` 支持跨学段浏览及指定学段筛选，仍检查内容状态。开发/测试模式可展示合成夹具或显式 `local_demo_visible` 内容，撤回始终优先；这不等于正式发布或已完成人工审校。

## 目录约定

```
curriculum/source/
  legacy/<release>/          # 从只读旧仓库转换来的待审稿（EXISTING_REUSED_PENDING_REVIEW）
  synthetic/<release>/       # 合成夹具（is_test_fixture=true），只允许 dev/test 加载
  imported/<release>/        # 本地导入讲义、原文哈希档案与归一化 Markdown
  original/<release>/        # AI 辅助原创教材、转换包与后端答案源
```

每个 release 目录包含：

| 文件 | 作用 | 维护方式 |
|---|---|---|
| `release.json` | release_key、来源类型、是否夹具、授权、课程清单 | 内容作者或转换器 |
| `courses/<slug>/course.json` | 课程元数据、知识点目录、章节登记（学段/年级/目标/来源/hash/许可） | 内容作者或转换器 |
| `courses/<slug>/chapters/<ch>.json` | 章节正文块（`k12.content.chapter-blocks.v1`） | 转换器或合成内容源 |

## 规则

1. **唯一入口**：正文只能通过 `uv run --locked python -m app.scripts.import_content` 进入数据库；不绕过管道直接写库。
2. **不原地覆盖**：正文变化＝新 `revision`。同 `(chapter, revision)` 不同 `content_hash` 是硬错误。
3. **正式发布**：导入只会创建 `UNREVIEWED/DRAFT`。技术校验最多 `AUTO_VALIDATED`；只有真实审校者可以
   `HUMAN_APPROVED`，只有人工通过且非夹具的修订可以 `PUBLISHED`。
4. **未知即失败**：未知标记、未知授权、越界路径、缺失图资源、重复 slug/关联都直接失败，不静默丢弃。
5. **来源可追溯**：每个章节登记 `source_commit` / `source_path` / `original_sha256` / 转换版本。

## 命令

以下命令从根目录加载私有配置后，在 `backend` 目录执行；旧源转换仅用于确实有旧 checkout 的维护场景，新环境日常初始化使用 `./k12 setup`。

```bash
. ./scripts/load-runtime-env.sh
cd backend
# 1) 从只读旧仓库转换正文（只写 curriculum/source）
uv run --locked python -m app.scripts.import_content convert \
    --course-file ../curriculum/source/legacy/k12-library-696364f/courses/python-first-steps/course.json \
    --legacy-root /home/zxk/Projects/K12-Learning-platform

# 2) 校验转换结果是否与磁盘一致（不写入）
uv run --locked python -m app.scripts.import_content convert \
    --release-dir ../curriculum/source/legacy/k12-library-696364f \
    --legacy-root /home/zxk/Projects/K12-Learning-platform --check

# 3) dry-run：完整校验 + 计划，不写数据库、不写磁盘
uv run --locked python -m app.scripts.import_content import \
    --release-dir ../curriculum/source/legacy/k12-library-696364f

# 4) 实际导入（幂等），并刷新 curriculum/releases 镜像
uv run --locked python -m app.scripts.import_content import \
    --release-dir ../curriculum/source/legacy/k12-library-696364f --apply \
    --mirror-dir ../curriculum/releases
```

`convert` 仅在旧仓库 commit `696364ff54c99f711e1cddd7364c9ac4d5282943` 上验证过；转换器不联网、不改旧仓库。

## 本地 Markdown 讲义

`imported/computing-ai-md-v1/` 包含 20 门课程及四学段章节。`normalized/` 保存整理后的正文，
`sources/` 按原文件哈希保留来源，`inventory.json` 对照原文件、哈希与档案。
转换配置在 `app.modules.content.markdown_import` 中；小学低段只开放预定基础章节，公共正文源只维护一份。

使用 `uv run --locked python -m app.scripts.import_content convert-md --source-dir <原文目录> --output-dir <课程包目录>` 重新转换，
再用现有 `import --release-dir ...` 先校验、后加 `--apply` 导入。正文更新产生新 revision 与新批次 key，重复转换和导入不会重复创建。
无 Git 来源的 NEW_SOURCE 用原文件哈希追溯；没有明确许可时保留 UNKNOWN。
`local_demo_visible=true` 只扩展本地比赛模式的可见性，撤回始终优先，正式模式继续使用正式发布条件。


## AI 通识课（移植框架）

`imported/ai-literacy-k12-v1/` 是面向小学低段到高中的 16 章 AI 通识课程：四学段各 4 章、48 个知识点，正文约 6.1 万汉字。课程框架改编自 Datawhale [ai-edu-for-kids](https://github.com/datawhalechina/ai-edu-for-kids)（CC BY-NC-SA 4.0），高中四章的结构参考 Datawhale [open-ai-general-course](https://github.com/datawhalechina/open-ai-general-course)；正文为原创中文改写，不是上游正文。上游 ref、许可与使用范围记录在 `source/upstream.json`，框架对照见 `source/framework.md`。

该包登记为 `license_code=UNKNOWN`、`local_demo_visible=true`：仅用于非商业比赛演示，不进入正式发布；平台许可码未收录 CC BY-NC-SA，因此不能用许可码字段表达。转换命令：

```bash
uv run --locked python -m app.scripts.import_content convert-ai-literacy \
    --source-dir ../curriculum/source/imported/ai-literacy-k12-v1 \
    --output-dir ../curriculum/source/imported/ai-literacy-k12-v1
uv run --locked python -m app.scripts.import_content import \
    --release-dir ../curriculum/source/imported/ai-literacy-k12-v1 --apply \
    --mirror-dir ../curriculum/releases
```

`./k12 setup` / `k12.ps1 setup` 在非 production 环境会自动导入；修改正文后重新转换会产生新 revision。详细说明见[包内 README](imported/ai-literacy-k12-v1/README.md)。


## 原创专题教材与答案

`original/original-books-v1/` 为六本教材转换包；`inventory.json` 记录 72 个源章节、96 个学段版本和 311,590 个正文汉字，`source/manifest.json` 记录书目，72 份答案文件对应 432 道固定自测题。源章节数、学段版本数、题数与账号可见数量分别统计。
`books` 子命令从源包校验/转换，`import` 幂等导入正文与私有参考答案；参考答案按不可变章节版本存储，不进入普通正文或前端静态包。固定自测只按权限展开答案，不产生在线判分。流程见[本地运行说明](../../docs/operations/LOCAL_DEV.md)。

`source/README.md` 与 `quality-report.json` 属于原始内容交付包，参与整包 `source_hash`；其中生成、输出和数值核验描述是生成时的记录，不表示本次重新执行。当前转换器已完成小学两档映射；平台操作以本页及运行说明为准。不要为了措辞更新原始包而无意改变批次哈希，修订教材包时应显式建立新版本。
