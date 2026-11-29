# 霜铃 K12 人工智能教学平台

面向比赛展示的 AI 教学作品，串联课程阅读、自由对话、互动讲解、练习、在线编程和学习记录。
后端为 FastAPI / Python 3.12 / PostgreSQL 16，前端为 React 19 / TypeScript 5 / Vite 7。
AI 通过两条通道接入：迁移期保留的 Knodo（小学、初中、高中教师、Designer 和内部记忆整理助手），以及本机
DeepSeek Harness（DSH）Runtime 执行的小学教师本地链路。业务协议在 `contracts`，DSH 资产与运行时
Profile 在 `platform/dsh`，执行服务在 `local-agent`。
精确依赖版本以 `backend/uv.lock`、`local-agent/uv.lock` 和 `frontend/package-lock.json` 为准。

本文于 2026-10-05 按当前源码核对。功能说明不代表本机服务或远端模型已经逐项通过验收。
源码仓库为 [K12-AI-Teaching-Platform](https://github.com/zxkk97984-creator/K12-AI-Teaching-Platform)；
素材许可按来源清单记录，公开可见不等于授予开放许可证。

## 启动

从项目根目录运行：

```bash
./k12 setup           # 首次配置、依赖安装、迁移和课程导入
./k12 start --build   # 按当前源码构建并启动 Compose 应用
./k12 status
./k12 stop           # 停止应用，保留数据库和运行数据
```

Windows 使用同一份配置和数据的 PowerShell 入口（cmd 中可写 `k12 setup`）：

```powershell
.\k12.ps1 setup
.\k12.ps1 start
.\k12.ps1 status
.\k12.ps1 stop
```

Windows 上 API、Vite 和 worker 在宿主机运行，PostgreSQL 仍由 Compose 提供；差异和注意事项见
[Windows 运行说明](docs/operations/LOCAL_DEV_WINDOWS.md)。

Windows 使用同一份配置和数据的 PowerShell 入口（cmd 中可写 `k12 setup`）：

```powershell
.\k12.ps1 setup
.\k12.ps1 start            # 默认构建前端，并用 vite preview 托管构建版
.\k12.ps1 dev              # 开发：API + Vite 开发服务器（热更新）
.\k12.ps1 status
.\k12.ps1 stop
```

Windows 上 API、前端和 worker 在宿主机运行（`start` 托管构建版，`dev` 使用 Vite 开发服务器），
PostgreSQL 仍由 Compose 提供；差异和注意事项见
[Windows 运行说明](docs/operations/LOCAL_DEV_WINDOWS.md)。

前端：<http://127.0.0.1:15173>；API：<http://127.0.0.1:18081>。
本机配置在 `~/.config/k12/runtime.env`，模板为
[config/runtime.env.example](config/runtime.env.example)。已有配置和数据库凭据会保留。
新配置默认 `GATEWAY_MODE=fixture`；真实 Knodo 使用本机凭据和 `/admin/ai` 保存的助手与路由。
修改配置后运行 `./k12 restart`，修改源码后使用 `./k12 restart --build`。

日常开发运行 `./k12 dev`。编程执行另需 Docker runner：

```bash
./k12 setup --with-runner
./k12 restart --with-runner
```

`start` 使用 Compose API、教学 worker、记忆 worker 和 Nginx；`dev` 及
`start --with-runner` 使用宿主机 API/Vite，后者在后台运行并启用回环 runner。
Windows 上 `start` 默认构建并由 `vite preview` 托管 `dist`（首屏更快，适合演示），
`dev` 使用 Vite 开发服务器；修改前端代码后演示前运行 `.\k12.ps1 restart` 重新构建。
配置、日志、内容导入与测试见[本地运行说明](docs/operations/LOCAL_DEV.md)。

## 本地 Agent（DSH）

小学教师已经可以走本机 DeepSeek Harness 执行：K12 后端通过统一的 Agent 网关调用 `local-agent`
服务，后者在独立的 DSH HOME 里用受限 Profile 调用 OpenCode Go 的 `deepseek-v4.1-flash`。
模型凭据只在本机私有运行配置或受支持的凭据层中，不进入仓库。

- 资产与受限 Profile：`platform/dsh/`（`manifest.json`、`prompts/`、`skills/`、`runtime-profile/`）。
- 执行服务：`local-agent/`（私有 HTTP v1，默认 `127.0.0.1:18082`，由 `k12.ps1 start` 一起启动）。
- 当前**完全本地**执行：`GATEWAY_MODE=local`，五个操作（四学段 `TEACH_TURN` / `CODE_FEEDBACK`、Designer
  `QUIZ_DRAFT` / `LESSON_PACKAGE_DRAFT`、Memory `MEMORY_EXTRACT`）全部路由到本机 DSH Agent；Knodo 地址
  保持不可达，仅保留为回退参考，不参与运行。
- 路由：`/admin/ai` 中助手可选择 `Knodo 远端` 或 `本地 DSH`，并显示本地角色键与资产修订；本地执行无需远端探针。
- 架构与迁移记录：`docs/agent-architecture/`。
- 本地检查：`uv run --project local-agent pytest local-agent/tests`、`uv run --project local-agent python platform/dsh/scripts/manifest_hashes.py --check`。

```powershell
.\k12.ps1 start            # API、构建版前端、worker、memory-worker、local-agent
.\k12.ps1 status           # 含“本地 Agent：健康”
.\k12.ps1 logs local-agent
python scripts\local-agent-live-test.py --replay --cancel --json   # 教学：经原对话入口的端到端验收
python scripts\local-agent-quiz-e2e.py --json                      # 出题：Designer QUIZ_DRAFT 端到端
python scripts\local-agent-memory-e2e.py --json                    # 记忆：MEMORY_EXTRACT 端到端
npm --prefix frontend run test:e2e:local-dsh                       # 浏览器：真实登录/对话/出题/记忆/设置/管理端
```

## 本地 Agent（DSH）

小学教师已经可以走本机 DeepSeek Harness 执行：K12 后端通过统一的 Agent 网关调用 `local-agent`
服务，后者在独立的 DSH HOME 里用受限 Profile 调用 OpenCode Go 的 `deepseek-v4.1-flash`。
模型凭据只在本机私有运行配置或受支持的凭据层中，不进入仓库。

- 资产与受限 Profile：`platform/dsh/`（`manifest.json`、`prompts/`、`skills/`、`runtime-profile/`）。
- 执行服务：`local-agent/`（私有 HTTP v1，默认 `127.0.0.1:18082`，由 `k12.ps1 start` 一起启动）。
- 路由：`/admin/ai` 中教师可选择 `Knodo 远端` 或 `本地 DSH`；已迁移的学段走本地，其余保持原路径。
- 架构与迁移记录：`docs/agent-architecture/`。
- 本地检查：`uv run --project local-agent pytest local-agent/tests`、`uv run --project local-agent python platform/dsh/scripts/manifest_hashes.py --check`。

```powershell
.\k12.ps1 start            # API、Vite、worker、memory-worker、local-agent
.\k12.ps1 status           # 含“本地 Agent：健康”
.\k12.ps1 logs local-agent
python scripts\local-agent-live-test.py --replay --cancel --json   # 经原对话入口的端到端验收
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
| `/conversations`、全局桌宠 | 自由聊天、页面上下文、历史会话、课程/本人错题/进度只读查询；消息内生成练习、作答、批改和追问；末尾可展开“本轮的上下文”查看分区与用量 |
| `/animations`、`/activities`、`/interactive/:resourceId` | HTML 讲解、实验、场景播放、检查点保存和恢复；自动已看完后可继续实验 |
| `/practice` | 小学展示 `GAME` 小游戏，初高中展示 `GAME` 与 `EXPERIMENT` 互动挑战；支持搜索和状态筛选 |
| `/history`、`/practice/sessions/:quizId` | 个人题组、草稿续答、结果回顾与重练；历史按名称/状态/收藏筛选，目前读取最近 100 条，无分页 |
| `/code` | 初中/高中各 6 道 Python 题，筛选、收藏、草稿、公开示例、可信判题与历史 |
| `/growth` | 自动记忆、来源与可信度、更正、遗忘、整理开关；顶部“记忆分层”显示五层计数；独立的手写 Markdown 和版本恢复 |
| `/settings` | 年级、昵称、头像、教师风格、语音和桌宠；浏览器声音、语速和桌宠显示偏好按账号保存在本机 |
| `/admin/ai`、`/admin/resources`、`/admin/resources/interactive` | 教师/路由/能力配置与“上下文观测”；资料上传、审核、发布；互动包导入与版本管理 |

章节提问和 AI 出题从桌宠或对话进入。四学段均支持每组 1–20 题，Designer 每批最多 5 题；
未指定题数时桌宠先显示选择卡，全部批次校验成功后开放作答，重试只补未成功批次。
旧章节课堂、章节练习和练习历史链接保留兼容跳转；
`/admin/authoring?job=…` 保留历史任务查看，课程编排的新建和重新生成入口暂缓。
接口字段与生成类型见[业务契约](contracts/README.md)；运行中的完整 API 文档在开发模式的 `http://127.0.0.1:18081/docs`，四份仓库 OpenAPI 是按模块导出的子集。

## 内容与能力边界

- `setup` 导入现有课程源、合成示例、20 门导入讲义、六本原创教材、CodeLab 题库、五份原有互动内容及 [18 份 AI 探索工坊素材](curriculum/interactive/ai-playgrounds-v1/README.md)。工坊为四学段各新增 3 个趣味游戏，初高中各新增 3 个互动实验，支持关卡和参数保存、恢复与明确完成；保留合成数据和未审校标记，不上报正式练习成绩。
- 六本原创教材的维护源为 `curriculum/source/original/original-books-v1/`：72 个源章节、96 个学段版本、432 道固定自测题。固定自测只展开答案与解析，不在线判分；答案经后端授权单题接口读取，不放入正文或前端静态包。
- [9 支视频](curriculum/videos/ai-literacy-v1/README.md)按清单登记为四学段共 12 条资源；[十二份自动播放样例](k12-autoplay-examples-v1/README.md)先构建再显式导入。`setup` 不自动导入这两批内容。文件存在、资源登记和学生可见性分别核对。
- 教学回复、题目草稿和记忆提取可使用真实 Knodo；教学包 `LESSON_PACKAGE_DRAFT` 仅开放 fixture。绘本与 HTML 课件为预置内容，没有实时绘本或视频生成链路。
- 教师只读查询由后端按学生身份执行并生成卡片，模型不能任意写业务数据。个人记忆由本地 PostgreSQL 保存、校验与受限召回，没有向量检索或 Knodo 原生 observation/recall 适配器。
- CodeLab 公开示例不计分；正式判题使用服务端可信用例与 70 分制。AI 建议绑定运行 ID 和代码哈希，不改变成绩；runner 未就绪时显示环境不可用。
- 语音使用浏览器 SpeechRecognition、speechSynthesis 或包内音频，没有服务端 ASR/TTS。识别结果进入可编辑草稿，手动发送；自动朗读 AI 新回复默认关闭，可用性取决于声音和麦克风权限。
- 学习建议是可检查的本地规则。阅读时间、课件“已看完”和活动自报分数不等同于掌握或正式成绩；比赛原型和自动化测试不证明教学效果。

## 检查

Knodo ZIP 不入 Git，首次克隆或修改资产后先重建；完整检查使用隔离测试库和 fixture：

```bash
python3 scripts/package-knodo.py build
python3 k12-autoplay-examples-v1/source/build.py
./k12 check
```

可按范围单独运行：

```bash
python3 contracts/test_contracts.py -v
npm test --prefix frontend
npm run typecheck --prefix frontend
npm run build --prefix frontend
python3 scripts/package-knodo.py verify
QA_WEB_PORT=15175 QA_ISOLATED=1 npm run test:e2e:ui --prefix frontend
```

Windows 上完整检查为 `.\k12.ps1 check`，范围命令把 `python3` 换成
`uv run --project backend --locked python`（见 [Windows 运行说明](docs/operations/LOCAL_DEV_WINDOWS.md#检查)）。

单独运行后端 pytest 前加载私有配置并设置项目导入路径；pytest 只使用经过校验的隔离测试库，示例见[运行说明](docs/operations/LOCAL_DEV.md#测试与结果范围)。

真实模型和 Docker 执行分别使用 `./scripts/knodo-live-test.sh`、`./scripts/runner-live-test.sh`；
前提与结果范围见[运行说明](docs/operations/LOCAL_DEV.md)。共用测试库的检查必须串行。
浏览器截图和日志写入 `frontend/test-results/`，不提交。旧截图、一次性验收与重复接收包已移出工作树备份，
当前结果以当次日志为准。

## 项目导航

| 目录 | 内容 |
| --- | --- |
| `backend/app`、`backend/tests` | API、业务、后台任务与测试 |
| `frontend/src`、`frontend/public` | 页面、组件、浏览器测试与实际运行素材 |
| `contracts` | 业务 Schema、示例与 OpenAPI |
| `curriculum` | 来源、课程版本、视频、互动内容与编程题 |
| `platform/knodo` | 教师、Designer、记忆助手的提示词、Skill/Plugin 与打包源 |
| `runner`、`scripts` | 沙箱执行与开发工具；`scripts/windows` 为 Windows 入口 |
| `evals` | 合成教学用例、评分维度与离线结构检查，不调用模型 |

[开发指引](AGENTS.md) · [运行说明](docs/operations/LOCAL_DEV.md) ·
[Windows 运行说明](docs/operations/LOCAL_DEV_WINDOWS.md) ·
[互动内容](docs/operations/INTERACTIVE_CONTENT.md) · [浏览器回归](docs/acceptance/ui-reuse/README.md) ·
[Knodo 接入](docs/integrations/knodo/DEPLOYMENT_GUIDE.md) ·
[演示脚本](docs/competition/DEMO_SCRIPT.md) · [参赛报告](docs/competition/REPORT_DRAFT.md)
