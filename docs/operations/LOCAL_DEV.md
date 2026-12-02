# 本地运行与开发

更新日期：2026-12-02。本文对应 Linux 的 `./k12` 入口。Windows 命令见 [Windows 本地运行](LOCAL_DEV_WINDOWS.md)。
命令默认从仓库根目录执行；精确依赖版本以锁文件为准。

## 首次配置与启动

需要 Python 3.12、uv、Node/npm、Docker、Docker Compose 和 setsid。`doctor` 检查这些工具及本机配置。
运行配置为 `~/.config/k12/runtime.env`，也可用 `K12_RUNTIME_ENV_FILE` 指定仓库外的绝对路径。
模板为 [config/runtime.env.example](../../config/runtime.env.example)。
配置文件使用字面量 `NAME=value`，不写 `export`、引号或 Shell 表达式；通过 `load-runtime-env.sh` 读取，不能直接当 Shell 脚本执行。

```bash
./k12 doctor
./k12 setup
./k12 start --build
./k12 status
```

`setup` 创建权限 600 的新配置并生成数据库密码和会话密钥；已有配置不覆盖。
有既有 Compose 数据库容器时复用其密码；发现已有数据卷却无法恢复凭据时停止。
随后安装锁定依赖、构建前端、启动开发/测试数据库、执行迁移和幂等导入。

新配置使用 `GATEWAY_MODE=fixture`，可复现合成教学和题稿流程。比赛的实际模型链路通过 Windows 本地 Agent 演示。Knodo 的历史接入与独立回退配置见[接入说明](../integrations/knodo/DEPLOYMENT_GUIDE.md)。

| 服务 | 默认地址 |
| --- | --- |
| 前端 | `http://127.0.0.1:15173` |
| API | `http://127.0.0.1:18081` |
| 开发 PostgreSQL | `127.0.0.1:55433`，`k12r1_dev` |
| 隔离测试 PostgreSQL | `127.0.0.1:55434`，`k12r1_test` |
| 可选 runner | `http://127.0.0.1:18090` |

## 日常运行与日志

Linux 的 `./k12 start` 和 `./k12 dev` 启动应用与 worker。本地 DSH Agent 的自动安装与启动由 [Windows 入口](LOCAL_DEV_WINDOWS.md#首次配置与启动)提供。

```bash
./k12 dev                      # 宿主机 API/Vite，前台；Ctrl-C 退出
./k12 start                    # Compose，复用已有镜像
./k12 restart --build          # 源码变化后重新构建
./k12 restart                  # 配置变化后重启
./k12 stop                     # 停止应用，保留数据库和运行数据
./k12 logs --tail 100 api worker memory-worker
```

常规 `start` 运行 API、教学 worker、记忆 worker 和 Nginx 容器，`--build` 才更新镜像。
`dev` 和 `start --with-runner` 使用宿主机 API/Vite，后者为后台进程；教学 worker 是否另起进程取决于 autorun 配置，
记忆 worker 独立启动。后台日志默认在 `~/.local/state/k12/host.log`，前台日志在当前终端；`k12 logs` 只读取 Compose 日志。
切换到 `dev` 时脚本只管理带 `k12r1` 项目标记的应用容器，未知端口占用会报错。

运行文件默认在 `~/.local/share/k12/runtime-storage`，包含资源上传、编排产物和预算账本。
`K12_RUNTIME_STORAGE_ROOT`、`K12_RUNTIME_STATE_DIR` 可改为其他绝对路径。
首次存储迁移核对旧数据卷，拒绝覆盖不同数据。`stop`、`restart` 不清空数据库或文件。

## 课程、视频与互动内容

开发模式下，`setup` 导入既有课程、合成示例、20 门导入讲义、六本原创教材、AI 通识课程、CodeLab 题库和两个互动包。互动包为 [AI 探索工坊](../../curriculum/interactive/ai-playgrounds-v1/README.md)和 [AI 素养互动工坊](../../curriculum/interactive/ai-literacy-studio-v1/README.md)。
生产模式不执行合成/导入讲义/原创教材及内置互动的演示初始化。
视频与自动播放样例按[视频导入说明](../../curriculum/videos/ai-literacy-v1/README.md)和[样例说明](../../k12-autoplay-examples-v1/README.md)显式导入。

原创教材维护源在 `curriculum/source/original/original-books-v1/`，72 个源章节映射为 96 个学段版本。
已有环境可迁移并幂等导入，保留现有账号、课程版本和阅读历史：

```bash
. ./scripts/load-runtime-env.sh
(cd backend
 uv run --locked alembic -c alembic.ini upgrade head
 uv run --locked python -m app.scripts.import_content import \
   --release-dir ../curriculum/source/original/original-books-v1 --apply
)
```

接收包只读核验与转换入口：

```bash
(cd backend
 uv run --locked python -m app.scripts.import_content books \
   --source-dir ../curriculum/source/original/original-books-v1/source
)
```

添加 `--output-dir ../curriculum/source/original/original-books-v1` 才写入转换产物；
已有不同文件不会被覆盖，教材修改应建立新版本。`source/answers/` 是后端参考答案源，不发布为学生正文。
仓库根目录的重复接收副本和 ZIP 已归档，日常维护使用上述源目录。

CodeLab 题库更新后可幂等导入：

```bash
. ./scripts/load-runtime-env.sh
(cd backend
 uv run --locked python -m app.modules.codelab.importer --catalog-root ../curriculum/code-tasks
)
```

资料上传、审核和发布分别进行。文件在源码中存在不等于学生已经能打开；还要检查资源登记、当前版本和演示/发布状态。

## 编程执行

首次准备镜像后启动宿主机 runner：

```bash
./k12 setup --with-runner
./k12 restart --with-runner
# 前台开发也可用 ./k12 dev --with-runner
```

runner 只绑定回环地址；控制 token 默认保存在 `~/.local/state/k12/runner-control-token`，权限为 600。
API 不持有 Docker socket。runner 未就绪时 CodeLab 显示环境不可用，不能记作学生答错。
`/health/ready` 的 HTTP 200 本身不证明 runner 可执行，需核对响应中的 runner 状态。

初中和高中各 16 道题（共 32 道）；公开示例不计分，正式判题使用服务端可信用例与 70 分制。
AI 建议只在有效正式结果后提供，不改变成绩。宿主机代码改动后重启 runner；容器内执行器改动后重建镜像。
手工独立启动的 runner 在其终端停止。详细边界见[runner 说明](RUNNER_T24.md)。

## 测试与结果范围

`check` 强制 `APP_ENV=test`、`GATEWAY_MODE=fixture` 并校验测试库地址，
执行协议、四份 OpenAPI/TypeScript 同步、后端 pytest/Ruff、前端单测/类型/构建及 Knodo 资产检查。
先准备隔离测试库。pytest 会清理隔离测试表，共用该库的后端、业务浏览器和真实调用验证必须串行。Agent 单测与 DSH 校验见[离线检查](../../platform/dsh/README.md#离线检查)。

```bash
. ./scripts/load-runtime-env.sh
python3 scripts/package-knodo.py build
python3 k12-autoplay-examples-v1/source/build.py
./k12 check
```

单独执行后端测试时，从根目录运行，例如：

```bash
. ./scripts/load-runtime-env.sh
export PYTHONPATH="$PWD:$PWD/backend${PYTHONPATH:+:$PYTHONPATH}"
APP_ENV=test GATEWAY_MODE=fixture uv run --project backend --locked pytest backend/tests/test_identity_auth.py -q
```

测试库需先启动；`./k12 setup` 准备数据库，测试会话在受保护的测试地址运行迁移和表清理。不要把 `DATABASE_URL` 改成测试库来代替 `TEST_DATABASE_URL`。
四份 OpenAPI 导出与类型比较可按[契约说明](../../contracts/README.md#openapi-与前端类型同步)单独运行，不启动应用、不连接数据库。

合成 UI 回归使用独立端口运行当前源码，所有 API 都由测试拦截：

```bash
QA_WEB_PORT=15175 QA_ISOLATED=1 npm run test:e2e:ui --prefix frontend
```

连接真实 API、使用 fixture 教师/题稿的学习回归：

```bash
. ./scripts/load-runtime-env.sh
./scripts/test-learning-browser.sh
K12_AUTOPLAY_EXAMPLES_E2E=1 ./scripts/test-learning-browser.sh --grep 'imported autoplay examples'
```

学习脚本清理经过地址校验的测试库、迁移并导入合成数据，默认端口为 API 18082、前端 15174。
`QA_API_PORT`、`QA_WEB_PORT` 可调整，脚本拒绝占用端口。资源、教研产物与预算默认在 `QA_RUNTIME_DIR` 的测试目录；
`QA_ISOLATED=1` 保留所选配置的存储路径，须先指定专属测试存储。
浏览器使用独立 Playwright context；Cookie 不按端口隔离，普通标签页不替代 context 隔离。

真实 Docker 和 Knodo 验证分别执行：

```bash
. ./scripts/load-runtime-env.sh
./scripts/runner-live-test.sh
./scripts/knodo-live-test.sh
```

runner 脚本构建镜像并运行 Docker 集成测试。Knodo 脚本从所选配置的业务库只读注册表，
用权限 600 的临时快照把目标交给隔离测试库中的合成账号，覆盖教师和个人记忆流程；远端会产生合成对话。
可用 `K12_AI_REGISTRY_SNAPSHOT_INPUT=/绝对路径/registry.json` 指定已有私有快照，内容为 `persisted/revision/data`，
须由当前用户拥有且权限 600。普通后端回归按条件跳过真实调用。

CodeLab 业务浏览器需显式选择 `frontend/src/e2e/codelab.spec.ts`，API 使用 `APP_ENV=test` 和隔离库，
Playwright 指向独立前端；详细开关以该测试文件为准。资源上传浏览器用例需 `K12_RESOURCE_E2E=1`，并检查 API 为 test 环境。
其余浏览器配置和覆盖见[浏览器回归](../acceptance/ui-reuse/README.md)。

结果以当次日志为准；fixture、真实 API、真实模型、真实 Docker 和浏览器语音分别说明。
窄屏模拟不涵盖真机/Safari，合成媒体事件不证明真实发声或麦克风识别。旧测试记录已归档，
不再将旧数据库数量、服务状态或历史通过数列为当前验收。

## 演示账号与维护

`setup` 只在非生产模式且配齐 `T05_DEMO_STUDENT_A_*`、`T05_DEMO_STUDENT_B_*`、`T05_DEMO_ADMIN_*` 时初始化账号，
已有账号及档案不会覆盖。`scripts/seed-demo-accounts.sh` 按 `DEMO_*` 配置重置已有演示账号密码，
账号缺失会报错；不需要重置时不运行它。文档不固定账号密码或当前数量。

公开介绍入口为 `/` 或 `/about`，登录入口为 `/login`；介绍页内的界面演示不产生学习数据。
登录后的学生入口为 `/workbench`，管理员入口为 `/admin/resources`，首次设置为 `/onboarding`，旧 `/home` 保留跳转。
四学段演示可切换专用账号的具体年级并新建会话；已有聊天保留教师快照。
`/admin/ai` 的教师、路由与能力共用草稿，点击“保存全部配置”后提交。本地 DSH 路由关联 Agent 角色和资产修订，历史远端配置见 [Knodo 接入说明](../integrations/knodo/DEPLOYMENT_GUIDE.md)。
`/growth` 的自动整理和聊天召回可分别关闭，更正和遗忘由本地验证；删除聊天默认保留已提炼记忆。

所有浏览器截图、日志与 JSON 报告写在 `frontend/test-results/`，不提交。
`frontend/dist/` 是构建产物；`frontend/public/` 是实际品牌、绘本、背景和桌宠资源。
课程历史版本、Alembic 迁移、兼容 API、固定答案和运行数据仍用于升级、归属或恢复，不能按日期删除。
