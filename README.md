# 霜铃 K12 人工智能教学平台

霜铃 K12：面向比赛展示的 AI 教学作品，串联课程学习、自由对话、互动练习、动画演示、在线编程和学习记录。
采用 FastAPI + React/TypeScript/Vite + PostgreSQL，AI 通过 Knodo 的小学、初中、高中教师、教研助手和内部记忆整理助手接入。

本项目是比赛作品，源码保存在当前公开仓库
[K12-AI-Teaching-Platform](https://github.com/zxkk97984-creator/K12-AI-Teaching-Platform)。
公开可见不等于已经授予开源许可；素材许可按各自来源清单记录。
仓库不包含本机密钥、数据库或运行时上传文件。本文于 2026-10-04 按当前工作区源码核对，包含尚未提交的前端修改；已启动镜像需重新构建才会包含这些修改。

后端使用 Python 3.12、FastAPI、Pydantic 2、SQLAlchemy 2、asyncpg 和 Alembic；Compose 数据库为 PostgreSQL 16。
前端使用 React 19、TypeScript 5、Vite 7、React Router 7 和 CodeMirror 6；精确依赖版本以 `backend/uv.lock`、`frontend/package-lock.json` 为准。

## 启动

本机运行配置位于 `~/.config/k12/runtime.env`，由 `./k12 setup` 首次创建，
模板为 [config/runtime.env.example](config/runtime.env.example)。已有配置和数据库凭据会保留。
详细步骤见[本地开发说明](docs/operations/LOCAL_DEV.md)。

```bash
./k12 setup           # 首次配置、依赖、数据库迁移与课程导入
./k12 start --build   # 按当前源码构建并启动完整服务
./k12 status          # 查看服务
```

默认前端：<http://127.0.0.1:15173>；API：<http://127.0.0.1:18081>。
修改运行配置后使用 `./k12 restart` 重启应用。

比赛演示使用示例账号和四学段演示课程。`GATEWAY_MODE=fixture` 用于离线演示和测试；真实 Knodo 模式
使用本机配置中的平台凭据，以及 `/admin/ai` 保存的教师和路由。对话页面支持不选课程直接提问，CodeLab 需单独启动
[Docker runner](docs/operations/RUNNER_T24.md)。需要完整本地编程演示时，先运行
`./k12 setup --with-runner` 构建 runner，再运行 `./k12 start --with-runner`；脚本会在用户状态目录
自动生成权限为 600 的 runner token，同时启动 API、worker、前端和回环 runner。

桌宠输入框左侧的“＋”菜单收纳“生成练习”和“解释这里”，问答与练习使用同一消息流。生成期间显示动效与已保存的题数进度，仍可继续聊天。可选择 5、10、15、20 题或自定义 1–20 题，也可发送“给本章出 10 道题”。未指定题数时先显示数量选择卡。后台按每批最多 5 题生成，全部校验通过后开放作答；失败后点击重试只补齐未成功的批次。趣味练习保留互动游戏与挑战，个人题组继续在历史记录查看。跨页面保留同一对话，当前参考内容按发送时的页面确定。桌宠弹窗的“更多选项 → 桌宠显示”可在“全身形象／头像模式”之间切换，全身形象使用原有动画；选择按账号保存在当前浏览器中，换页和刷新后保留，打开或收起聊天不会改变显示方式。全身桌宠可拖动，点击形象旁的减号缩成头像；编程专注模式仍保留桌宠和对话入口。

## 当前项目状态

按 2026-10-04 的源码，学生默认进入 `/workbench`，管理员进入 `/admin/resources`。
未完成首次设置的学生先选择具体年级；一年级至高三映射到小学低段、小学高段、初中和高中。
四学段共用业务数据和账号体系，首页和学习入口按学段变化；“教学资料”共用同一资料库，默认展示全部学段，可组合学段、分类和关键词筛选。

用户提供的 9 支人工智能通识课 MP4 已随源码保存于
[`curriculum/videos/ai-literacy-v1`](curriculum/videos/ai-literacy-v1/README.md)。
新环境拉取代码后，按该目录说明执行视频导入，恢复 12 条学段资源登记；共享目录按原文件合并为 9 支视频，小学低段和高段共用第 01–03 支。
重复导入保留已有资源和审核状态，上传目录与数据库无需提交至仓库。

| 模块 | 当前入口与能力 |
| --- | --- |
| 学习首页 | `/workbench`：四学段布局、下一步建议、兴趣备选、学习入口和继续学习；错题建议直达对应练习和题目 |
| 资源与阅读 | `/resources` 是共享教学资料库，按教材、绘本、课程讲义、动画讲解、互动实验、趣味小游戏、文档课件分类；默认全部学段，筛选保存在网址中，超出首批 100 项可继续加载；`/study` 保留个人书架与阅读历史；教材、绘本、视频和 HTML 可跨学段打开，收藏与进度各归本人 |
| AI 教师 | `/conversations`：按学段选择小学／初中／高中教师，无课程提问、历史会话、回复生成练习，以及课程、本人错题和学习进度只读查询卡片；桌宠在所有学生页面提供连续对话，自动参考当前章节；支持选择 1–20 题并在消息内作答、批改和追问，旧课堂链接兼容跳转 |
| 互动内容 | `/animations` 讲解与同学段视频、`/activities` 动画与实验、`/practice` 趣味挑战（支持名称、知识点搜索和状态筛选）；`/interactive/:resourceId` 支持场景、进度保存、恢复和重试；十二份讲解保存实验输入，自动已看完后仍可继续实验 |
| 趣味练习 | `/practice`：查找当前学段的小游戏／互动挑战；`/practice/sessions/:quizId` 专注答题与提示、草稿保存、只读结果与重练 |
| 历史记录 | `/history`：独立导航，只回看题目练习；名称搜索、完成状态与收藏筛选，继续未完成题组、回看作答结果，每轮题组独立展示；保留错题回顾入口 |
| CodeLab | `/code`：初中／高中各 6 道题，搜索筛选、收藏、草稿、公开示例、正式判题和历史回看 |
| 个人记忆 | `/growth`：自动整理聊天、按类搜索／更正／遗忘条目、查看来源、整理历史聊天和管理开关；保留手写 Markdown 及版本恢复 |
| 学习设置 | `/settings`：年级、昵称、头像、教师风格、语音偏好和六套桌宠形象；昵称不改变登录账号 |
| 教学管理 | `/admin/resources` 管理资料，`/admin/resources/interactive` 导入和发布互动包；`/admin/ai` 管理教师、路由、能力与绑定核验。课程编排已从常规导航隐藏，原 `/admin/authoring?job=…` 可查看历史结果，新建及重新生成入口暂缓 |

页面按路由加载；当前学生页面显示后，再空闲预加载本学段常用目录与练习。
管理页、教材正文和CodeLab编辑器按需加载，失败可重试。运行配置与测试命令见
[本地开发说明](docs/operations/LOCAL_DEV.md)。

趣味练习 `/practice` 展示当前学段的小游戏或互动挑战。章节提问和 AI 出题统一从全局桌宠进入，题量选择、逐题作答及反馈留在同一段对话中。课程和 AI 讲解已创建的个人题组统一放在 `/history`。左侧独立的“历史记录”入口只按真实时间逐条显示题目练习，不合并或折叠此前轮次，支持按题组名称查询（忽略英文大小写），并可组合完成状态与收藏筛选；关键词保存在网址中，刷新或从详情返回后恢复。手机端从“更多 → 历史记录”进入。未完成练习恢复原进度，已完成练习直接显示只读结果；“再练一次”经明确点击后创建新一轮并保留旧记录。详情返回时保留来源页面和筛选。旧 `/practice?view=history`、`tab=history`、`tab=wrong`、`type=questions`、`tab=teacher` 和 `tab=active` 链接自动转到对应历史视图；旧互动历史入口转到趣味练习；旧章节课堂及章节练习入口跳转到章节与桌宠，不自动出题；已保存的生成任务、题组和结果链接继续有效。

学生界面按学段使用不同的颜色、插图和首页组合，目录、历史、设置和管理页面显示统一的页面标题；阅读和作答详情保留具体内容名称。桌宠支持拖动。历史展示接口返回的最近 100 条题目记录，当前没有分页；互动只显示真实保存状态，不推算完成百分比。

初高中从“动画与实验 → 动画讲解”进入讲解目录，也可在共享资料库筛选“动画讲解”。资料库通过 `/api/v1/learning/library` 读取统一分类和适用学段；共享打开链路使用 `scope=library`，学段只用于资料筛选，账号学段与 AI 辅导身份独立。HTML 讲解标题保留“（html）”，MP4 不加前缀。同一原文件合并展示，旧资源 ID、收藏和历史保留；从详情返回会恢复资料库筛选。管理员 HTML 使用已有预览方式，学生互动会话继续由本人管理。

首页“接下来学什么”由后端根据当前学段的真实作答、阅读与题组状态和兴趣计算。未纠正错题优先，
之后继续未完成题组、练习仍在形成的目标或阅读后续章节。提交答案后会更新建议；在原题或重练中
答对会解除该题的旧错题建议，其他未纠正问题继续保留。答题完成后可点击“回首页查看学习建议”；结果页集中展示答案与解析，并提供继续学习、再练一次和请 AI 老师讲解。
`/learn/next` 可查看依据和忽略／恢复建议。历史记录尚未整理时点击“更新建议”；读取页面不会自动写入业务记录。
兴趣备选使用设置里的兴趣和允许使用的有效个人兴趣，个人条目更正、遗忘、过期或关闭使用后停止参与。
这些建议是可检查的本地规则，不代表已验证的教学效果。

新增的六本原创专题教材在 `curriculum/source/original/original-books-v1/`，共 72 章、
311,590 个正文汉字。小学两本同时供低段和高段阅读，初中和高中各两本；每本目录 12 章。
`./k12 setup` 幂等导入到本地开发库，资料库将它们归为“专题教材”。前言和题目随书阅读，
432道固定自测题支持逐题展开参考答案与解析。答案按不可变章节版本保存在后端，首次展开时经授权的单题接口读取，正文及前端静态包不包含答案；不提供在线作答、判分或错题记录。
教材为 AI 辅助原创、未经人工教学审校，相关说明保留在书架与章节中。转换与复核命令见
[本地开发说明](docs/operations/LOCAL_DEV.md)。

既有内置教材源文件在 `frontend/src/features/books/content/`；绘本和学段知识点示例的唯一维护源为
`curriculum/source/synthetic/k12-demo-v1/student-content.json`。它们是预置内容，不冒充实时 AI 生成。
首批内置 HTML 课件（小学两份讲解、初高中两份实验）覆盖四学段：AI 认图片、二进制卡片、条件与循环、二分查找。AI 认图片点击开始即自动演示与朗读，二进制卡片可选择“自动播放”；画面等待本段朗读结束再前进，可暂停、重播、问老师或“自己试一试”。没有可用声音或静音时，按字幕阅读时间无声演示并提示。自动演示不覆盖手动实验状态，也不自动标记课程完成；手动操作可保存和续学，字幕始终可看。
新导入讲义保留 Markdown 代码块、表格、公式和来源说明；小学低段选取基础章节，高段可读完整小学内容。
课程源在 `curriculum/source/imported/computing-ai-md-v1/`，互动源在 `curriculum/interactive/computing-ai-v1/`；
`./k12 setup` 会幂等导入，已存在的学习记录与版本保留。本批内容标记为本地演示可见，审核状态如实保存。

导入讲义是按主题整理的本地学习材料，不代表所参考出版书籍的全文。资料卡显示当前年级可读章节数，合成演示课可通过“显示演示内容”查看。新增小学、初中、高中原创教材的固定文件格式、章节与篇幅要求见[教材生成 Prompt](docs/operations/BOOK_CONTENT_PROMPT.md)，生成包交回项目后再转换并导入现有课程协议。

互动内容支持 HTML 或 ZIP 包，制作与导入规则见[互动内容接入说明](docs/operations/INTERACTIVE_CONTENT.md)。
四档各三份自动播放讲解在 `k12-autoplay-examples-v1/`，需先重建 ZIP，再按[样例说明](k12-autoplay-examples-v1/README.md)显式导入；`setup` 不自动导入这十二份样例或视频。
小学低段“趣味练习”已接入[训练小小 AI·水果分类员](curriculum/interactive/computing-ai-v1/ai-fruit-trainer/index.html)：贴标签、补充样例、纠正标签三关挑战，支持进度保存与恢复。该单文件也可离线打开，分类结果属于简化教学模拟。
[趣味答题小游戏](docs/competition/趣味答题小游戏.html) 保留为可独立打开的演示素材。

### 当前能力边界

- 自动记忆归属本地学生账号，三位教师共享该账号的相关记忆。独立 worker 在成功回复后整理新消息，默认合并 30 秒、最长等待 120 秒；用户可主动整理历史聊天。关键词与元数据检索受上下文预算限制，尚未接入向量检索。
- 手写文档与自动条目分开保存。自动条目保留来源消息、版本和内容哈希；人工更正不被自动覆盖，过期摘要和迟到任务不能恢复撤回内容。遗忘或关闭聊天使用记忆会撤回旧上下文并重建远端会话。删除聊天默认保留已提炼记忆，也可同时遗忘关联自动条目；本地遗忘不宣称删除 Knodo 保存的历史。
- Designer 的题目草稿支持真实调用；`LESSON_PACKAGE_DRAFT` 课程包业务任务目前仅开放 fixture，真实模式仍返回明确的未开放状态。三类只读业务查询已接入，身份和结果卡片由后端生成，点击目标时重新检查权限；其他未安装处理器或未核验技能不能算已生效。历史真实教师、记忆和查询结果见[项目报告第 8 节](docs/competition/REPORT_DRAFT.md#8-验证结果与演示证据)，不代表当前全部功能重新验证通过。
- 练习生成失败会显示失败状态。CodeLab 公开示例不产生正式成绩，提交判题使用服务器可信用例和 70 分制；AI 建议独立标明来源，不改变成绩。runner 未启动时不能声称代码已执行。
- 日常 Edge、Chrome 可直接使用浏览器语音，无需特殊启动参数。先在学习设置启用语音输入／输出、选择中文声音和语速；聊天和桌宠识别结果进入可编辑草稿，手动发送。AI 自动朗读默认关闭，开启后只读新完成的回复，历史与刷新不重播。章节支持整章和选中文字朗读，整章跳过参考答案；各入口共用暂停、继续、停止及播放归属，课件优先使用包内音频。声音与语速按当前账号保存在本机浏览器中，能力仍取决于浏览器声音和麦克风权限；未新增服务端 ASR/TTS。
- 完整演示取决于本机 Knodo、runner 和已发布内容。静态检查、合成浏览器测试与真实调用分别记录，不把通过测试等同于教学效果已验证。

学生端视觉源自本机 Open Design 的页面与素材设计，实际实现以 `frontend/src` 和
`frontend/public` 为准，运行不依赖 Open Design 项目。旧静态 HTML 导出、重复绘本定义、
废弃前端组件和一次性验收材料已清理；现有数据库迁移、课程历史版本、协议和仍被工具引用的
Knodo 历史评测资产继续保留。

## Agent 与记忆架构

```mermaid
flowchart LR
  UI[学生界面／桌宠] --> API[FastAPI：登录、归属与业务校验]
  Admin[AI 教师与能力管理] --> Registry[PostgreSQL：版本化教师与能力注册表]
  API --> Router[路由解析／会话教师快照]
  Registry --> Router
  Router --> Context[课程、页面、近期聊天与相关个人记忆]
  Memory[(按学生隔离的个人记忆)] --> Context
  Context --> Worker[教学 Worker／Knodo 网关]
  Worker --> Teachers[Knodo：小学／初中／高中教师]
  API --> Designer[Knodo：教研助手]
  Teachers --> Save[校验结果、保存回复与待处理事件]
  Save --> Queue[PostgreSQL 持久化记忆任务]
  Queue --> MW[独立记忆 Worker]
  MW --> Extract[Knodo：内部记忆整理助手]
  Extract --> Merge[来源校验、合并、版本与遗忘抑制]
  Merge --> Memory
```

这五个助手由后端按任务选择，不会自行互相派工。小学两档共用小学教师；新会话保存教师快照，改绑目标后重建远端会话。Knodo 负责模型与 Skill 执行，本地服务负责学生身份、记忆、评分和业务写入。共享空间的两套 Knodo 记忆关闭，学生记忆不上传为共享知识库。

2026-10-04 本机只读核对：配置与运行中 API 均为 `GATEWAY_MODE=knodo`，PAT 已配置（不公开值）；开发库助手注册表修订为 10，五个助手启用并填写目标，迁移版本为 `0045_companion_quiz_sources`。两套远端空间记忆开关均读回 `false`。API `/health/ready` 返回数据库与存储正常、`runner=disabled`，18090 未就绪；当前编程执行需按上述命令启用 runner。这些是检查时的状态快照，远端提示词、个人技能及真实回复未在本轮重新验证，后续以管理页和实际调用为准。

## 检查

Knodo ZIP 为可重建产物，不提交 Git。首次克隆或修改 Knodo 资产后先构建，再执行检查：

```bash
python3 scripts/package-knodo.py build
python3 k12-autoplay-examples-v1/source/build.py # 重建不入 Git 的 12 份互动 ZIP
./k12 check
```

包含协议测试、后端测试与静态检查、OpenAPI 类型一致性、前端测试、类型检查和构建。
后端测试使用独立的 `55434 / k12r1_test` 数据库。可按修改范围单独执行：

```bash
python3 contracts/test_contracts.py -v
npm test --prefix frontend
npm run typecheck --prefix frontend
npm run build --prefix frontend
npm run test:e2e:ui --prefix frontend # 使用拦截 API 的合成浏览器场景
python3 scripts/package-knodo.py verify
./scripts/knodo-live-test.sh         # 真实教师与记忆验收；只写隔离测试库
```

## 项目导航

| 目录 | 内容 |
| --- | --- |
| `backend/app` / `backend/tests` | API、教学业务、后台任务与测试 |
| `frontend/src` | 页面、组件和浏览器测试 |
| `contracts` | 协议、示例与 OpenAPI |
| `curriculum` | 课程源、发布版本、动画和编程题 |
| `platform/knodo` | 三位教师、教研和记忆助手的提示词、Skill／Plugin 与交付资产 |
| `runner` / `scripts` | 编程执行环境与开发工具 |
| `evals` | 教学评测用例与评测工具 |

[开发指引](AGENTS.md) · [启动说明](docs/operations/LOCAL_DEV.md) ·
[互动内容接入说明](docs/operations/INTERACTIVE_CONTENT.md) ·
[浏览器回归](docs/acceptance/ui-reuse/README.md) · [Knodo 接入](docs/integrations/knodo/DEPLOYMENT_GUIDE.md) ·
[演示脚本](docs/competition/DEMO_SCRIPT.md) · [参赛报告](docs/competition/REPORT_DRAFT.md)

密钥保存在仓库外；演示数据与真实学生数据分开。功能和评测结果按实际完成情况介绍。
