# 霜铃 K12 人工智能教学平台

面向比赛展示的 AI 教学作品，串联课程阅读、自由对话、互动讲解、练习、在线编程和学习记录。
后端为 FastAPI / Python 3.12 / PostgreSQL 16，前端为 React 19 / TypeScript 5 / Vite 7。
本机演示配置中，AI 由本机 DeepSeek Harness（DSH）Runtime 执行：四学段教师、Designer 和记忆整理助手都通过
`local-agent` 调用；Knodo 通道保留为历史回退参考，不参与当前运行。业务协议在 `contracts`，
DSH 资产与受限 Profile 在 `platform/dsh`，执行服务在 `local-agent`，Knodo 历史资产在 `platform/knodo`。
精确依赖版本以 `backend/uv.lock`、`local-agent/uv.lock` 和 `frontend/package-lock.json` 为准。

运行验证以当前日志为准，核对结果见项目导航中的审计报告。
源码仓库为 [K12-AI-Teaching-Platform](https://github.com/zxkk97984-creator/K12-AI-Teaching-Platform)；
素材许可按来源清单记录，公开可见不等于授予开放许可证。

## 启动

### Windows 本机演示

在项目根目录执行。cmd 中将 `.\k12.ps1` 替换为 `k12.cmd`。

```powershell
.\k12.ps1 setup           # 首次配置、安装依赖、迁移和导入课程
.\k12.ps1 start --build   # 从当前源码构建，后台运行 API 和 Vite preview
.\k12.ps1 status
.\k12.ps1 stop            # 停止应用，保留数据库和运行数据
```

日常开发用 `.\k12.ps1 dev` 启动 Vite 热更新。`start` 优先使用现有构建，需要刷新时用 `.\k12.ps1 restart --build`。
编程演示先运行 `.\k12.ps1 setup --with-runner` 准备镜像，再运行 `.\k12.ps1 restart --with-runner`。
同一手机热点上的平板演示可双击 `k12-lan.cmd`，或运行 `k12.cmd lan` 查看当前平板地址。局域网演示默认启动编程判题，首次准备见上方 runner 安装命令。
应用在宿主机运行，PostgreSQL 由 Compose 提供。详见 [Windows 本地运行](docs/operations/LOCAL_DEV_WINDOWS.md)。

### Linux 本地开发

```bash
./k12 setup
./k12 start --build
./k12 status
./k12 stop
```

常规 `start` 使用 Compose 中的 API、教学 worker、记忆 worker 和 Nginx。`./k12 dev` 使用宿主机 API 和 Vite。
启用 CodeLab 时先运行 `./k12 setup --with-runner`，再运行 `./k12 restart --with-runner`。详见[本地运行说明](docs/operations/LOCAL_DEV.md)。

默认前端为 <http://127.0.0.1:15173>，API 为 <http://127.0.0.1:18081>。
运行配置默认保存在用户目录的 `.config/k12/runtime.env`，模板见 [runtime.env.example](config/runtime.env.example)。
首次创建的配置使用 `GATEWAY_MODE=fixture`。当前 Windows 比赛演示配置使用 `GATEWAY_MODE=local`。已有配置和数据库凭据会保留。

## 本地 Agent（DSH）

四学段教师、Designer 和记忆整理助手都走本机 DeepSeek Harness：K12 后端通过统一的 Agent 网关调用 `local-agent`
服务，后者在独立的 DSH HOME 里用受限 Profile 调用 OpenCode Go 的 `deepseek-v4.1-flash`。
模型凭据只在本机私有运行配置或受支持的凭据层中，不进入仓库。

- 资产与受限 Profile：`platform/dsh/`（`manifest.json`、`prompts/`、`skills/`、`runtime-profile/`）。
- 执行服务位于 `local-agent/`。Windows 启动脚本按私有配置拉起服务，默认地址为 `127.0.0.1:18082`。
- 当前**完全本地**执行：`GATEWAY_MODE=local`，五个操作（四学段 `TEACH_TURN` / `CODE_FEEDBACK`、Designer
  `QUIZ_DRAFT` / `LESSON_PACKAGE_DRAFT`、Memory `MEMORY_EXTRACT`）全部路由到本机 DSH Agent；Knodo 地址
  保持不可达，仅保留为回退参考，不参与运行。
- 路由：`/admin/ai` 中助手可选择 `Knodo 远端` 或 `本地 DSH`，并显示本地角色键与资产修订；本地执行无需远端探针。
- 架构与迁移记录：`docs/agent-architecture/`。
- Agent 单测和资产哈希需要独立运行。命令见 [DSH 资产与验证](platform/dsh/README.md#离线检查)。

```powershell
.\k12.ps1 start --build    # API、构建版前端、记忆 worker，以及按配置启动的 local-agent
.\k12.ps1 status           # 含“本地 Agent：健康”
.\k12.ps1 logs local-agent
uv run --project backend --locked python scripts\local-agent-live-test.py --replay --cancel --json
uv run --project backend --locked python scripts\local-agent-quiz-e2e.py --json
uv run --project backend --locked python scripts\local-agent-memory-e2e.py --json
npm.cmd --prefix frontend run test:e2e:local-dsh   # 浏览器：真实登录、对话、出题和记忆
```

## 功能入口

公开产品介绍在 `/` 和 `/about`，“开始学习”进入 `/login`。介绍页内的阅读、对话、练习、编程和记忆界面为明确标注的本地演示，不调用教师或写入学习记录。
登录使用真实会话与 CSRF 接口，支持密码显示、提交中和错误提示；暂不开放自助注册。
登录成功后学生进入 `/workbench`，管理员进入 `/admin/resources`；未完成首次设置的学生先到 `/onboarding` 选择年级。旧 `/home` 跳转到 `/workbench`。
一年级至高三映射小学低段、小学高段、初中、高中，四学段复用账号和业务体系。
路由以 [frontend/src/main.tsx](frontend/src/main.tsx) 为准，API 注册以
[backend/app/main.py](backend/app/main.py) 为准。

| 入口 | 当前功能 |
| --- | --- |
| `/workbench`、`/learn/next` | 学段首页、继续学习、错题与兴趣建议；本地规则计算，可查看依据、忽略或恢复 |
| `/resources`、`/study` | 共享资料库及学段/分类/关键词筛选、个人书架和阅读历史；资料可跨学段打开，收藏和进度归本人 |
| `/chapters/:chapterId`、`/books/:bookSlug`、`/picturebooks` | 教材、讲义、内置教材与预置绘本阅读，章节及选中文字朗读 |
| `/conversations`、全局桌宠 | 自由聊天、页面上下文、课程/本人错题/进度只读查询；历史会话可搜索、重命名、归档和删除；消息内生成练习、作答、批改和追问；末尾可展开“本轮的上下文”查看分区与用量 |
| `/animations`、`/activities`、`/interactive/:resourceId` | HTML 讲解、实验、场景播放、检查点保存和恢复；自动已看完后可继续实验 |
| `/experiences-3d`、`/experiences-3d/:sceneId` | 3D 体验目录与播放器：含「计算机文明探索馆」与真实数据驱动的「我的知识星系」（聚合 `GET /api/v1/learning/galaxy`，支持霜铃领航与实时对话/海星女声朗读、成长时光机、持久化 AI 出题进度与练习闭环，提供明确标注的示例星系切换；可用 `python scripts/seed-galaxy-demo.py` 为演示账号准备真实阅读与练习记录） |
| `/practice` | 小学展示 `GAME` 小游戏，初高中展示 `GAME` 与 `EXPERIMENT` 互动挑战；支持搜索和状态筛选 |
| `/history`、`/practice/sessions/:quizId` | 个人题组、草稿续答、结果回顾与重练；历史按名称/状态/收藏筛选，目前读取最近 100 条，无分页 |
| `/code` | 初中/高中各 16 道 Python 题（含 AI 素养章节任务），筛选、收藏、草稿、公开示例、可信判题与历史 |
| `/growth` | 自动记忆、来源与可信度、更正、遗忘、整理开关；顶部“记忆分层”显示五层计数；独立的手写 Markdown 和版本恢复 |
| `/settings` | 年级、昵称、头像、教师风格、语音和桌宠；浏览器声音、语速和桌宠显示偏好按账号保存在本机 |
| `/admin/ai`、`/admin/resources`、`/admin/resources/interactive` | 教师/路由/能力配置与“上下文观测”；资料上传、审核、发布；互动包导入与版本管理 |
| `/admin/authoring` | 管理端教学包：具备可用的本地或 fixture Designer 时可创建草稿、查看状态、取消和重试。人工审校后发布，任务详情可由 `?job=…` 恢复 |

章节提问和 AI 出题从桌宠或对话进入。四学段均支持每组 1–20 题，Designer 每批最多 5 题；
未指定题数时桌宠先显示选择卡，全部批次校验成功后开放作答，重试只补未成功批次。
旧章节课堂、章节练习和练习历史链接保留兼容跳转。
接口字段与生成类型见[业务契约](contracts/README.md)；运行中的完整 API 文档在开发模式的 `http://127.0.0.1:18081/docs`，四份仓库 OpenAPI 是按模块导出的子集。

## 内容与能力边界

- `setup` 在开发环境导入课程、合成示例、20 门讲义、六本原创教材、16 章 AI 通识课和 32 道 CodeLab 题。[AI 探索工坊](curriculum/interactive/ai-playgrounds-v1/README.md)提供 15 份离线内容，含高段、初中和高中小游戏，以及初高中互动实验。
- [AI 素养互动工坊](curriculum/interactive/ai-literacy-studio-v1/README.md)提供 40 个离线包，四学段各有 5 款游戏和 5 个实验。初始化会导入，重复导入复用相同版本。课程视频承接原 AI 素养 HTML 讲解。
- 六本原创教材的维护源为 `curriculum/source/original/original-books-v1/`：72 个源章节、96 个学段版本、432 道固定自测题。固定自测只展开答案与解析，不在线判分；答案经后端授权单题接口读取，不放入正文或前端静态包。
- [AI 素养视频与新版课程视频](curriculum/videos/ai-literacy-v1/README.md)和[十二份自动播放样例](k12-autoplay-examples-v1/README.md)按各自流程显式导入。可见范围取决于资源登记、版本和发布状态。
- 教学回复、题目草稿、教学包和记忆提取全部走本机 DSH；Knodo 仅保留为历史回退参考。绘本与 HTML 课件为预置内容，没有实时绘本或视频生成链路。
- 教师只读查询由后端按学生身份执行并生成卡片，模型不能任意写业务数据。个人记忆由本地 PostgreSQL 保存、校验与受限召回，没有向量检索或 Knodo 原生 observation/recall 适配器。
- CodeLab 公开示例不计分；正式判题使用服务端可信用例与 70 分制。AI 建议绑定运行 ID 和代码哈希，不改变成绩；runner 未就绪时显示环境不可用。
- 语音输入由浏览器 SpeechRecognition 转为可编辑草稿。章节、AI 回复和互动台词通过后端按权限使用 DeepSeek TTS，绑定音轨的课件播放课件音频。TTS 读取私有配置中的 `DEEPSEEK_TTS_API_KEY`。自动朗读新回复默认关闭。
- 学习建议是可检查的本地规则。阅读时间、课件“已看完”和活动自报分数不等同于掌握或正式成绩；比赛原型和自动化测试不证明教学效果。

## 检查

`./k12 check` 或 Windows 的 `.\k12.ps1 check` 使用隔离测试库和 fixture，执行协议、OpenAPI 和生成类型、后端 pytest 与 Ruff、前端单测和构建，以及 Knodo 资产校验。首次克隆先按运行指南准备测试库和 Knodo ZIP。

- [Windows 检查命令](docs/operations/LOCAL_DEV_WINDOWS.md#检查)
- [Linux 检查命令](docs/operations/LOCAL_DEV.md#测试与结果范围)
- [本地 Agent 测试与 DSH 哈希校验](platform/dsh/README.md#离线检查)
- [代码卫生审计与当前结果](docs/operations/CODE_HYGIENE.md#验证结果)

真实模型、浏览器、语音和 Docker runner 分别验收。共用隔离测试库的检查必须串行。浏览器截图与报告保存在 `frontend/test-results/`。

## 项目导航

| 目录 | 内容 |
| --- | --- |
| `backend/app`、`backend/tests` | API、业务、后台任务与测试 |
| `frontend/src`、`frontend/public` | 页面、组件、浏览器测试与实际运行素材 |
| `contracts` | 业务 Schema、示例与 OpenAPI |
| `curriculum` | 来源、课程版本、视频、互动内容与编程题；含 16 章 AI 素养课程和互动配套包 |
| `platform/dsh`、`local-agent` | 本地 DSH 资产、受限 Profile、提示词与执行服务 |
| `platform/knodo` | Knodo 历史回退资产：教师、Designer、记忆助手的提示词、Skill/Plugin 与打包源 |
| `runner`、`scripts` | 沙箱执行与开发工具；`scripts/windows` 为 Windows 入口 |
| `evals` | 合成教学用例、评分维度与离线结构检查，不调用模型 |

[开发指引](AGENTS.md) · [代码卫生审计与清理计划](docs/operations/CODE_HYGIENE.md) · [运行说明](docs/operations/LOCAL_DEV.md) ·
[Windows 运行说明](docs/operations/LOCAL_DEV_WINDOWS.md) ·
[互动内容](docs/operations/INTERACTIVE_CONTENT.md) · [浏览器回归](docs/acceptance/ui-reuse/README.md) ·
[本地 DSH](platform/dsh/README.md) · [AI 素养课程](curriculum/source/imported/ai-literacy-k12-v1/README.md) ·
[Knodo 接入](docs/integrations/knodo/DEPLOYMENT_GUIDE.md) ·
[演示脚本](docs/competition/DEMO_SCRIPT.md) · [参赛报告](docs/competition/REPORT_DRAFT.md)
