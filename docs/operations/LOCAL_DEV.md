# 本地运行与开发

更新日期：2026-10-04。当前源码仓库为公开仓库
[zxkk97984-creator/K12-AI-Teaching-Platform](https://github.com/zxkk97984-creator/K12-AI-Teaching-Platform)，与旧项目独立；公开可见不等于授予开放许可证。
只提交代码与必要资产，本机运行配置、数据库、运行时上传文件和测试截图分别保管。
本文按当前工作区脚本核对，启动镜像与未提交源码可能不同；源码变化后使用 `--build`。

后端要求 Python 3.12，前端使用 React 19 / TypeScript 5 / Vite 7，Compose 数据库为 PostgreSQL 16。
安装版本以两个依赖锁文件为准；`doctor` 检查本机 Python 3.12、uv、Node、npm、Docker、Compose 和 setsid。

所有日常命令从项目根目录执行，入口是 `./k12`。运行配置保存在
`~/.config/k12/runtime.env`（或 `K12_RUNTIME_ENV_FILE` 指定的绝对路径），
模板是 `config/runtime.env.example`。`setup` 首次创建权限为 600 的配置，自动生成本机
数据库密码和会话密钥；如果已存在 K12 Compose 数据库容器，会读取其现有密码，避免断开旧数据。
已有配置从不覆盖，凭据不会输出到终端。

```bash
./k12 doctor          # 检查 Python、uv、Node、Docker 和配置
./k12 setup           # 安装依赖、构建前端、启动隔离数据库、迁移并导入课程
./k12 start --build   # 用当前源码构建 API、worker 和前端镜像，再启动
./k12 status
```

新配置默认 `GATEWAY_MODE=fixture`，用于离线比赛演示。真实 Knodo 接入时编辑本机配置中的
`GATEWAY_MODE`、`KNODO_BASE_URL` 和 PAT，并在 `/admin/ai` 保存助手目标与路由，再执行 `./k12 restart`。示例数据会明确标为
合成内容。默认服务地址为前端 `http://127.0.0.1:15173`、API `http://127.0.0.1:18081`，
开发库端口 `55433`、隔离测试库端口 `55434`。

常用运行命令：

```bash
./k12 dev                    # 宿主机 API、Vite 与记忆 worker，前台运行；Ctrl-C 退出
./k12 dev --with-runner      # 增加本机回环 runner；教学 worker 按 autorun 配置启动
./k12 start                 # 复用已有镜像启动 Compose 应用
./k12 start --with-runner   # 后台运行 dev.sh（宿主机 API/Vite、worker、回环 runner）
./k12 restart --build       # 源码变化后重新构建并启动
./k12 restart --with-runner # 重启带 runner 的本机应用
./k12 stop                  # 只停本项目应用，保留数据库和数据
./k12 logs --tail 100 api worker memory-worker # 仅 Compose 容器日志
./k12 check                 # 隔离测试库中的完整本地检查
```

常规 `start` 运行 API、教学 worker、记忆 worker 和 Nginx 容器，只有 `--build` 才重新构建；`start --with-runner` 使用后台宿主机开发服务，不是追加一个 Compose runner 容器。后台宿主机日志在 `~/.local/state/k12/host.log`（可由状态目录配置改变），前台 `dev` 在当前终端显示日志。`logs` 不读取这些宿主机日志。`stop` 停止本项目应用并保留数据库；手工独立启动的 runner 需在其终端自行停止。

`setup` 自动导入旧课程、合成示例、20 门导入讲义、六本原创教材、CodeLab 题库和五份内置互动内容。十二份自动播放样例与视频须分别按[样例说明](../../k12-autoplay-examples-v1/README.md)和[视频说明](../../curriculum/videos/ai-literacy-v1/README.md)显式导入，`setup` 不代替这两个步骤。`KNODO_MAX_REQUESTS=0` 表示本地不限次数，正数才启用持久化次数上限。

六本原创教材已包含在 `curriculum/source/original/original-books-v1/`，首次初始化会自动导入。
已运行的开发环境可执行以下命令完成迁移和幂等导入，保留现有课程、账号和阅读进度：

```bash
. scripts/load-runtime-env.sh
(cd backend
 uv run --locked alembic -c alembic.ini upgrade head
 uv run --locked python -m app.scripts.import_content import \
   --release-dir ../curriculum/source/original/original-books-v1 --apply
)
```

复核接收包和转换结果时，可运行：

```bash
(cd backend
 uv run --locked python -m app.scripts.import_content books \
   --source-dir ../curriculum/source/original/original-books-v1/source \
   --output-dir ../curriculum/source/original/original-books-v1
)
```

省略 `--output-dir` 为只读核验；如有原 ZIP，可另传 `--zip` 逐字节核对。
固定 v1 的转换产物不会覆盖不同的已有文件；教材修改需要另建内容版本。
72 个原创章节映射为四学段的 96 个章节版本，各学段专题教材配置为两本书、每本 12 章，账号可见性仍取决于年级和内容状态。
`source/answers/` 是后端参考答案源，不发布为教学资源，也不自动创建判分任务。

需要编程执行时，首次运行 `./k12 setup --with-runner` 构建受限 runner 镜像，然后使用
`./k12 start --with-runner`（或前台开发用 `./k12 dev --with-runner`）。脚本在 `~/.local/state/k12/runner-control-token` 生成权限为 600 的
控制 token，runner 只绑定回环地址；API 不获得 Docker socket。未启动 runner 时，CodeLab
会显示运行环境不可用，不能将其算成学生答错。隔离原理见[runner 说明](RUNNER_T24.md)。

`/code` 题库按当前登录账号的学段显示初中或高中 6 道题。目录元数据与题目通过现有导入器保存；改动题目后可从仓库根目录执行以下幂等导入，不会覆盖内容哈希已变化的旧版本：

```bash
. ./scripts/load-runtime-env.sh
(cd backend
 uv run --locked python -m app.modules.codelab.importer --catalog-root ../curriculum/code-tasks
)
```

题目要求先保存代码再运行公开示例或提交正式判题。公开示例只展示公开输入、预期与实际返回；可信判分使用服务器端 70 分用例。AI 建议只在有效正式判分后提供，并与判分结果分开显示。修改宿主 runner 的题目白名单后，执行 `./k12 restart --with-runner` 使 runner 加载当前代码；只有镜像内执行器代码变化时才需重建镜像。

运行数据默认保存在 `~/.local/share/k12/runtime-storage`，包括上传、编排产物与 Knodo
预算账本。脚本会在首次迁移时核对旧 Compose 数据卷；遇到两份不同数据会停止并报告，
不会覆盖。`stop`、`restart` 和 `check` 均不清空这些数据。切换为 `dev` 时，只停止带
`k12r1` Compose 项目标记的 API、教学 worker、记忆 worker、web 容器；未知端口占用会直接报错。

`check` 使用 fixture 网关和独立测试库，验证协议、OpenAPI 与前端类型同步、后端测试与
格式、前端测试与构建，以及 Knodo 资产。测试库连接必须通过隔离地址校验。
浏览器检查可运行 `npm run test:e2e:ui --prefix frontend`；演示账号由本机配置和
`scripts/seed-demo-accounts.sh` 管理。特殊工具如 `scripts/package-knodo.py`、
`scripts/build-runner.sh` 仍可直接运行。

Knodo ZIP 不提交 Git；首次克隆或修改提示词／技能／打包源后，先运行 `python3 scripts/package-knodo.py build`，再执行 `./k12 check`。构建生成的 SHA 和发布清单需要与对应源码一起提交，实际 Bot 绑定仍从数据库读取。

## 演示账号与数据

账号名和密码放在本机运行配置中，文档不固定其当前数量、年级或密码。
`./k12 setup` 仅在配置了 `T05_DEMO_STUDENT_A_*`、`T05_DEMO_STUDENT_B_*` 和
`T05_DEMO_ADMIN_*` 时调用账号初始化；已存在账号及其档案不会被覆盖。
`scripts/seed-demo-accounts.sh` 按 `DEMO_STUDENT_LOWER_*`、`DEMO_STUDENT_JUNIOR_*`、
`DEMO_STUDENT_SENIOR_*`、`DEMO_ADMIN_*` 重置已有演示账号密码，不是清库脚本；
账号缺失会报错，应先完成初始化。无需重置密码时不运行该脚本。

学生默认进入 `/workbench`，管理员进入 `/admin/resources`，首次设置进入 `/onboarding`。
需要演示四学段时，可在专用演示账号的学习设置中切换具体年级。用户上传内容、学习记录及
发布资源归属均需保留，不能为准备演示直接删除账号或重置开发库。

## 浏览器检查与文件维护

页面按路由拆分，当前页渲染后等待空闲时间，再按学段逐个预加载常用目录和练习。
管理页面、教材正文和重型代码编辑器不参与首页预加载。桌宠只延迟加载对话内容，
会话、编辑保护及桌宠状态的Provider保留；正常侧栏切页不刷新文档。
模块网络加载失败显示重试。浏览器会缓存失败的模块图，点击“重新加载页面”会显式
刷新文档重新请求代码；已有未保存编辑的离开保护仍生效。页面本身可恢复的渲染
错误则原位重试。

2026-10-02 的受控 Chrome 性能测量保存在
`frontend/test-results/finish-20261002/a1-performance/` 的 `before.json`、`after.json`。
它们只反映当时的构建、网络与 CPU 限速条件；不作为当前工作区的包体积、加载耗时或真机结论。
如需最新性能，重新构建并按同一条件测量。

测试使用独立测试库，不能连接开发库。需要选择其他本机运行配置时，先设置
`K12_RUNTIME_ENV_FILE` 的绝对路径，再加载配置；后续命令保留该变量：

```bash
. ./scripts/load-runtime-env.sh
uv sync --project backend --locked
npm ci --prefix frontend
python3 scripts/package-knodo.py build
python3 k12-autoplay-examples-v1/source/build.py
./k12 check
./scripts/test-learning-browser.sh
npm run test:e2e:ui --prefix frontend
```

配置会覆盖 shell 同名变量。学习浏览器脚本固定绑定 `127.0.0.1`，拒绝占用端口，不复用未知服务；UI fixture 套件的默认复用行为见浏览器回归说明。
退出时只结束自己启动的API/Vite进程。`QA_RUNTIME_DIR` 保存独立日志与临时文件，
默认学习浏览器资源、教研产物及预算账本使用 `QA_RUNTIME_DIR` 内的测试目录；`QA_ISOLATED=1` 保留所选配置的存储路径，应事先指定专属测试存储。每个工作树的虚拟
环境和node_modules均独立安装，不能软链接共享。

pytest会清理测试表，同一测试库的pytest、业务浏览器测试和真实Knodo验收必须串行。
学习浏览器入口在迁移后复用受保护的测试清理，再导入完整合成数据，避免上一轮单测的简化记录导致页面接口校验失败。
迁移测试从本人的正常测试库推导 `_clean_test`，支持预建库；仅核验所属角色后重建
clean库的public schema，并持有数据库锁直至迁移结束。其他Agent数据库拒绝连接，
角色不授予CREATEDB。旧单机测试仍可自行创建所属clean库。
浏览器必须使用独立Playwright context；Cookie不会按端口隔离，普通浏览器标签不能
替代context隔离。UI fixture回归只拦截API，业务浏览器入口才连接实际测试库。

合成浏览器回归入口和覆盖范围见[浏览器回归说明](../acceptance/ui-reuse/README.md)。
所有浏览器截图、JSON 报告写到 `frontend/test-results/`，不放进文档目录或提交 Git。
`frontend/dist/` 是可重建的运行产物，启动时由脚本检查；`frontend/public/` 中的品牌、绘本和
桌宠素材是实际运行资源，需要保留。所有 Alembic 迁移及课程版本用于升级和历史快照，不按日期删除。

当前 `/growth` 展示自动记忆、手写文档、条目管理及整理状态；旧学习证据和候选记忆仍保留兼容，不应因入口调整而删除相关表、API 或测试。旧 UI 导出与一次性截图可移到仓库外备份，不能替代现行源码和测试。

管理员常规导航保留教师/能力、资源和互动内容三项；课程编排与教学包新建、重新生成
暂缓，原 `/admin/authoring?job=…` 仍可恢复选择并查看历史任务和结果。后端协议、迁移
和历史数据保留，学生章节、练习生成及CodeLab入口沿用原有流程。

真实 CodeLab 浏览器验收使用 `frontend/src/e2e/codelab.spec.ts`，默认连到开发前端。需要隔离时，将 Playwright 指向 `http://127.0.0.1:15174`，并让测试 API 使用 `APP_ENV=test`、`TEST_DATABASE_URL` 和当前 loopback runner；不要让测试 API 使用开发库。分别设置 `E2E_CODELAB_STAGE=JUNIOR` 和 `E2E_CODELAB_STAGE=SENIOR`，从 `frontend` 目录明确运行该测试文件：

```bash
CODELAB_E2E_BASE_URL=http://127.0.0.1:15174 E2E_CODELAB_STAGE=JUNIOR \
  npx playwright test --config playwright.config.ts src/e2e/codelab.spec.ts --reporter=line
```

只验证布局、草稿和真实 Docker runner 时，可显式设置 `E2E_CODELAB_SKIP_AI=1`；该运行不验证真实 Knodo 建议。设置 `CODELAB_QA_SCREENSHOTS_DIR=test-results/codelab-layout` 可保存四种视口的题库、工作台和判题截图，`CODELAB_E2E_REPORT_FILE` 可指定每个学段的 JSON 结果文件。Playwright 的临时输出分别放在 `test-results/playwright-ui` 和 `test-results/playwright-live`，避免后续测试清空最终截图。

## 验证入口与结果范围

本轮（2026-10-04）只做文档、源码/脚本和只读运行配置核对，没有执行全量 `./k12 check`、业务浏览器或真实模型验收。
开发库只读迁移版本为 `0045_companion_quiz_sources`；API `/health/ready` 返回数据库与存储正常、`runner=disabled`。
文档相关的契约、资产、OpenAPI/TypeScript 同步与视频清单局部检查实际结果见[本轮记录](../../frontend/test-results/documentation-20261004/checks.json)，不包括上述全量流程。
历史日志中的 `i_02_a3`、包体积和成功次数不能视为当前状态。最新功能说明见[README](../../README.md)，历史证据汇总见[项目报告第 8 节](../competition/REPORT_DRAFT.md#8-验证结果与演示证据)。

| 日期与记录 | 已保存的结果 | 范围 |
| --- | --- | --- |
| 2026-10-02：[本地检查日志](../../frontend/test-results/competition-evidence-20261002/local-check.log) | 协议 41；后端 544 通过、7 跳过；前端 265 通过 | 当时源码、fixture 网关和隔离库；不覆盖后续修改 |
| 2026-10-03：[推荐收尾日志](../../frontend/test-results/recommendation-loop/local-check.log) | 协议 41；后端 551 通过、7 跳过；前端 269 通过 | 当时 OpenAPI/类型、Ruff、构建与资产校验亦通过；不是当前重跑 |
| 2026-10-02：[合成 UI 报告](../../frontend/test-results/finish-20261002/ui-reuse-report.json) | 60 通过 | 拦截 API；不代表真实后端、Knodo 或 runner |
| 2026-10-02：[学习浏览器报告](../../frontend/test-results/finish-20261002/learning-content-browser/accepted-report.json) | 28 通过、7 按模式跳过 | 隔离 API/PostgreSQL，题稿和教师为 fixture；旧课堂场景需按现行跳转核对 |
| 2026-10-02：[十二课件独立模式报告](../../frontend/test-results/finish-20261002/autoplay-examples/final-report.json) | 7 通过 | 合成语音事件不证明真实发声或教学效果 |
| 2026-10-03：[真实查询首轮](../../frontend/test-results/recommendation-loop/knodo-live.log)、[专项复测](../../frontend/test-results/recommendation-loop/knodo-upper-diagnostic.log) | 首轮 3 通过、1 失败；小学高段复测 1 通过 | 保留解释回退与失败；不保证每次模型输出有效 |

历史 runner、记忆和真人语音记录保留在报告引用目录，不能因默认跳过用例而写成当前全部验证通过。
窄屏为 Chrome 模拟视口，不涵盖真机/Safari；合成媒体事件不证明人耳听声或麦克风识别。

当前验证入口：

```bash
# 根目录；先加载所属隔离测试配置，避免同库并发
. ./scripts/load-runtime-env.sh
python3 scripts/package-knodo.py build
python3 k12-autoplay-examples-v1/source/build.py
./k12 check
./scripts/test-learning-browser.sh
K12_AUTOPLAY_EXAMPLES_E2E=1 ./scripts/test-learning-browser.sh --grep 'imported autoplay examples'
./scripts/runner-live-test.sh
./scripts/knodo-live-test.sh
```

这些入口分别执行，不是本轮已执行清单。`check` 使用 fixture，不调用真实 Knodo；runner live 构建并实际运行 Docker 测试；Knodo live 使用真实模型与合成账号。
学习浏览器脚本会清理经过隔离地址校验的测试库并初始化素材，默认临时端口为 18082/15174，可由 `QA_API_PORT`、`QA_WEB_PORT` 调整。不要与同库 pytest、演示或其他测试并行。

资源文件浏览器验收 `frontend/src/e2e/resources.spec.ts` 需显式启用 `K12_RESOURCE_E2E=1`，在登录和上传前校验 `/health/live` 的 `environment=test`；必须选择隔离 API，不能连接开发库创建测试资源。

Knodo live 脚本从所选配置读取 PAT，默认读取该配置的业务库注册表，将经过校验的注册表快照复制到权限 600 的临时文件；所有本地账号、聊天和记忆写入均在所选 `TEST_DATABASE_URL`。
若业务库没有注册表，可提供 `K12_AI_REGISTRY_SNAPSHOT_INPUT=/绝对路径/registry.json`，内容是 `persisted/revision/data`，文件须由当前用户拥有且权限 600。退出时删除临时副本，不复制学生聊天。
脚本会清理测试表，必须与同库测试串行。远端会产生合成对话，不能把注册表存在或开关关闭当作真实回复通过。

三类只读查询的可选真实验收：

```bash
# 所选私有配置需含 Knodo 凭据和隔离测试库；snapshot 是仓库外权限 600 的注册表快照
APP_ENV=test K12_LOOKUP_LIVE_ACCEPTANCE=1 \
  K12_AI_REGISTRY_SNAPSHOT=/绝对路径/registry.json \
  uv run --project backend --locked pytest backend/tests/test_knodo_live_lookup.py -q -s
```

普通后端回归按条件跳过真实调用。上游失败、协议拒绝、本地解释回退和实际模型解释分别记录；不单凭 `SUCCEEDED` 或调用次数判断通过。教师/记忆验收覆盖四学段、自动提取、跨教师召回、更正、遗忘、另一账号隔离及旧来源抑制，具体通过情况以当次日志为准。

## AI 配置与个人记忆

`/admin/ai` 管理教师和学段路由；`/growth` 查看自动记忆、手写文档和后台整理状态。
启动命令现在同时启动独立的 `memory-worker`，避免记忆提取阻塞聊天。
默认合并窗口 30 秒、连续聊天最长等待 120 秒；可通过本机配置中的
`MEMORY_COALESCE_SECONDS`、`MEMORY_MAX_WAIT_SECONDS`、`MEMORY_EXTRACT_TIMEOUT_SECONDS` 调整。

Tutor/Designer 环境变量只用于注册表首次初始化，Tutor 的 Bot／空间变量可以同时留空。已有数据库配置不会被后续启动覆盖；后续改绑使用管理页面。2026-10-04 本地注册表修订 10，三位教师、Designer 和内部记忆助手共五项启用并配置目标，没有兼容旧教师条目。旧远端助手是否删除及历史对话清理情况未在本轮核验。
新增教师及内部记忆助手的配置见[Knodo 接入指南](../integrations/knodo/DEPLOYMENT_GUIDE.md)。
没有绑定真实记忆助手时，任务明确提示待配置，不会伪造成功总结。

管理端新增教师时设置名称、角色、Bot／工作空间、提示词版本，保存后核验并测试协议，再启用和调整学段路由。系统提示词、模型、Plugin 内容及助手个人技能仍在 Knodo 配置；本地能力登记不等于远端已生效。配置步骤见[Knodo 接入指南](../integrations/knodo/DEPLOYMENT_GUIDE.md)。

管理工作台默认展示列表。教师和能力的编辑面板先“应用到草稿”，教师、路由与能力三个标签页共用草稿，最后“保存全部配置”才提交服务器。更换绑定后需重新核对旧检测结果；页面不会自动触发远端测试。
资源可先登记再补传，在详情下载实际文件核查，人工审校与发布分别操作。互动导入队列逐项显示错误并支持单项重试和替换失败文件；资源登记后学段与用途不可修改。设为当前版本会锁定互动版本，所选预览版本与当前有效版本需分别核对。
课程任务通过链接恢复详情，状态筛选与分页由服务器处理，“搜索本页任务”仅覆盖当前页。教学包展示真实生成内容及发布历史；生成成功不表示审校或发布完成。当前没有教学包产物下载或全库任务搜索接口，也没有资源批量审核、批量发布接口。
管理员浏览器回归使用合成数据拦截全部 API：`cd frontend && npx playwright test --config playwright.admin.config.ts`。截图及结果位于 `frontend/test-results/admin-workspace/`，不会修改开发库或调用 Knodo。

用户可分别关闭自动整理和聊天召回；手动整理历史聊天可取消、重试。删除会话默认保留自动记忆，勾选“同时遗忘”才撤回关联自动条目。遗忘不删除手写文档，也不承诺删除 Knodo 的历史。个人数据导出与清理覆盖自动条目、来源、摘要和后台任务。

## 私有云端开发环境

本节记录既有私有云端工作流。2026-10-04 已确认本机 `~/.local/bin/k12-cloud` 脚本及下列子命令仍存在；本轮未连接云端，云端源码、配置、数据库、服务状态及目录内容均待核实。

历史环境为杭州 ECS 开发与验证环境。源码位于云服务器内
`/opt/k12/current`，保留迁移时的 Git 历史与工作区修改；后续本机改动需要显式同步。
Python 3.12 和 Node 22 在 Docker 中运行，API 支持源码重载，Vite 支持前端调试。
网站、API、数据库及 runner 控制服务均只监听服务器回环地址。

当前电脑的入口脚本为 `~/.local/bin/k12-cloud`：

```bash
k12-cloud tunnel      # 建立 SSH 私有隧道
k12-cloud shell       # 通过 Workbench 进入云端终端
k12-cloud status      # 查看云端服务
k12-cloud dev         # 启动云端 Vite
k12-cloud check       # 在隔离测试库和合成配置中检查
k12-cloud stop-dev    # 停止 Vite，保留其他服务
k12-cloud untunnel    # 关闭本机隧道
```

隧道建立后，当前构建为 `http://127.0.0.2:15175`，Vite 调试为
`http://127.0.0.2:15176`。这些地址只在当前电脑可用；独立回环地址用于隔离云端与本机
站点的登录 Cookie。本机原有 `15173` 开发服务可以继续运行。

在云端终端中使用 `/opt/k12/k12-cloud` 管理 Compose 服务，
`/opt/k12/k12-cloud-check` 执行隔离检查。运行配置、合成测试配置及 runner token
分别保存在 `/etc/k12/runtime.env`、`/etc/k12/test.env` 和 `/etc/k12/runner.env`，
均为权限 600 的仓库外文件；上传资源位于 `/srv/k12/runtime-storage`。
默认检查使用独立 `55434 / k12r1_test` 数据库和 fixture，不发起真实 Knodo 调用。
云端开发数据与本机数据分开保存，优化后的代码也需明确同步回本机。
