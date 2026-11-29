# Windows 本地运行与开发

更新日期：2026-10-06。本文按 `k12.ps1`、`scripts/windows/`、`compose.yaml` 和本机实测结果编写。
Linux 与 macOS 仍使用 [本地运行说明](LOCAL_DEV.md) 中的 `./k12`；两套入口共享同一份运行配置、
数据库、课程源和运行数据，互不覆盖。

## 与 Linux 入口的差异

| 方面 | Linux `./k12` | Windows `k12.ps1` |
| --- | --- | --- |
| 入口 | `./k12 <命令>` | `.\k12.ps1 <命令>`，cmd 中可写 `k12 <命令>` |
| API、教学/记忆 worker | Compose 容器，或 `dev` 宿主机进程 | 宿主机进程（`uv run --locked uvicorn`） |
| 前端 | Nginx 容器，或 Vite 开发服务器 | Vite 开发服务器（`npm run dev`） |
| PostgreSQL | Compose 容器 | Compose 容器（相同端口与凭据） |
| 运行配置 | `~/.config/k12/runtime.env` | `%USERPROFILE%\.config\k12\runtime.env` |
| 运行文件 | `~/.local/share/k12/runtime-storage` | `%USERPROFILE%\.local\share\k12\runtime-storage` |
| 进程状态与日志 | `~/.local/state/k12` | `%USERPROFILE%\.local\state\k12` |
| 后台运行日志 | `host.log` | `host.out.log`、`host.err.log` |
| 文件权限 | `chmod 600/700` 校验 | 依赖账户配置目录 ACL；Windows 无 POSIX 模式位 |

`start`、`stop`、`restart`、`status`、`logs`、`doctor`、`check` 的语义与 Linux 一致：
`stop` 只停止应用，保留数据库、上传文件、预算账本和数据卷；`--build` 先安装依赖并构建前端。

Windows 不重建 Compose 的 `api`、`worker`、`memory-worker`、`web` 镜像：`backend/Dockerfile`
直接复制宿主机的 Linux 虚拟环境（`backend/.venv/lib/python3.12/site-packages`），Windows 虚拟环境
位于 `backend\.venv\Lib\site-packages` 且是 Windows 轮子，无法在 Linux 容器中运行。因此 Windows 上
`start` 用宿主机进程提供 API、Vite 和记忆 worker，PostgreSQL 仍由 Compose 提供。

## 环境要求

- Windows 10/11，Windows PowerShell 5.1 或 PowerShell 7（`k12.cmd` 优先使用 `pwsh`）。
- [uv](https://docs.astral.sh/uv/)：`winget install --id astral-sh.uv`。后端固定 Python 3.12，由 uv 管理。
- Node.js 18 以上（含 npm）。
- Docker Desktop（WSL2 后端）用于 PostgreSQL 16 和可选的 CodeLab runner。
- 不需要系统 Python、bash、WSL 或 `setsid`。

`k12.ps1 doctor` 检查以上工具、运行配置和端口 15173、18081、55433、55434、18090。

## 首次配置与启动

在仓库根目录执行（PowerShell）：

```powershell
.\k12.ps1 setup           # 配置、依赖、迁移和演示课程
.\k12.ps1 start           # 后台启动应用
.\k12.ps1 status
.\k12.ps1 stop            # 停止应用，保留数据库和运行数据
```

cmd 中可直接写 `k12 setup`、`k12 start`。若执行策略阻止脚本，用
`powershell -NoProfile -ExecutionPolicy Bypass -File .\k12.ps1 setup`，或使用 `k12.cmd`。

| 服务 | 默认地址 |
| --- | --- |
| 前端（Vite） | `http://127.0.0.1:15173` |
| API | `http://127.0.0.1:18081` |
| 本地 DSH Agent 服务 | `http://127.0.0.1:18082`（`LOCAL_AGENT_BASE_URL` 为空时不启动） |
| 开发 PostgreSQL | `127.0.0.1:55433`，`k12r1_dev` |
| 隔离测试 PostgreSQL | `127.0.0.1:55434`，`k12r1_test` |
| 可选 runner | `http://127.0.0.1:18090` |

`setup` 创建权限受账户保护的运行配置并生成数据库密码和会话密钥；已有配置不覆盖，已有数据库容器
的凭据会被复用。随后同步锁定依赖、构建前端、启动开发/测试数据库、执行迁移并幂等导入课程。

`start` 会先把 API、Vite 和记忆 worker 作为后台进程启动，日志写入
`%USERPROFILE%\.local\state\k12\host.out.log`（错误写入 `host.err.log`）。`stop` 通过进程树结束
本项目进程，不会误杀占用相同端口的其他程序。

配置了 `LOCAL_AGENT_BASE_URL` 时，`start`/`dev` 会额外启动 `local-agent`：Python 3.12 + 官方
`deepseek-harness-sdk`，用 `local-agent/uv.lock` 单独锁定依赖，避免与后端环境冲突。它使用独立
`%LOCALAPPDATA%\k12\dsh-home` 和受限 `k12-student` Profile；模型凭据只从本机私有配置或受支持的
凭据层读取。`setup`/`start --build` 会同步依赖并安装学生运行时 Profile。`status` 显示“本地 Agent：
健康”，日志用 `k12.ps1 logs local-agent`。`k12.ps1 check` 额外校验 DSH 资产哈希并运行 local-agent
的结构与负例测试（不发起真实模型调用）。

当前默认**完全本地**执行：`GATEWAY_MODE=local`，四个学段的 `TEACH_TURN`/`CODE_FEEDBACK`、Designer 的
`QUIZ_DRAFT`/`LESSON_PACKAGE_DRAFT`、`MEMORY_EXTRACT` 全部由本机 `local-agent` 执行；`KNODO_BASE_URL`
保持语法有效但不可达，Knodo 不参与运行，只保留为回退参考。注册表可用
`uv run --project backend python -m app.scripts.configure_local_agent show|apply|revert` 查看、切换或回退
（`apply` 前会自动备份注册表）。验收入口：

```powershell
python scripts\local-agent-live-test.py --replay --cancel --json
python scripts\local-agent-quiz-e2e.py
python scripts\local-agent-memory-e2e.py
npm --prefix frontend run test:e2e:local-dsh   # 浏览器真实登录/对话/出题/记忆/设置/管理端
```

## 日常运行与日志

```powershell
.\k12.ps1 dev                 # 前台运行 API、Vite、记忆 worker；Ctrl-C 退出
.\k12.ps1 dev --with-runner   # 同时启动本机 CodeLab runner
.\k12.ps1 start --build       # 源码变化后重新安装依赖并构建前端，再后台启动
.\k12.ps1 restart             # 配置变化后重启
.\k12.ps1 logs                # 本机运行日志；带服务名时读取 Compose 日志
.\k12.ps1 logs postgres-dev   # 只读数据库容器日志
```

`dev` 把各服务输出直接打到当前终端；`start` 写日志文件。两者都只管理本项目进程：切换到 `dev` 时
会先停止带 `k12r1` 标记的 Compose 应用容器，端口被未知进程占用时直接报错，不结束未知进程。

## 演示账号

首次 `setup` 会在新建的私有配置中写入本机合成演示账号（`T05_DEMO_*`），并调用
`app.modules.identity.demo` 幂等创建：

| 变量 | 账号用途 |
| --- | --- |
| `T05_DEMO_STUDENT_A_*` | 小学低段学生 |
| `T05_DEMO_STUDENT_B_*` | 初中学生 |
| `T05_DEMO_ADMIN_*` | 管理员 |

用户名会在 `setup` 末尾打印，密码只保存在 `%USERPROFILE%\.config\k12\runtime.env`，不打印、不提交。
账号已存在时不会覆盖，需要重置密码时使用 Linux 入口的 `scripts/seed-demo-accounts.sh`（需 bash）
或删除 `k12r1-postgres-dev-data` 数据卷后重新 `setup`。四学段演示可在 `/settings` 切换具体年级。

## 编程执行（可选 runner）

```powershell
.\k12.ps1 setup --with-runner
.\k12.ps1 restart --with-runner
```

runner 控制面在宿主机运行并只绑定回环地址，学生代码仍在 Linux 容器中执行；控制 token 保存在
`%USERPROFILE%\.local\state\k12\runner-control-token`。首次构建需要能拉取
`python:3.12-slim@sha256:229a2c…`（`runner/image.lock` 固定摘要）；离线环境可先在别处
`docker save` 该基础镜像再 `docker load`。runner 未就绪时 CodeLab 显示环境不可用，不计为学生答错。

本机实测：`scripts\windows\build-runner.ps1` 成功构建 `k12-codelab-runner:0.1.0`；
`k12.ps1 start --with-runner` 后 `/health/ready` 返回 `"runner":"ok"`，
经 API 提交 `even-sum` 得到 `execution_status=SUCCEEDED`、`deterministic_score=70/70`。
Windows 上宿主机读取容器输出改用线程而非 `selectors`（Windows 的 selector 只支持套接字，
不支持管道），见 `runner/host/runner.py`。

## 检查

```powershell
.\k12.ps1 check
```

`check` 强制 `APP_ENV=test`、`GATEWAY_MODE=fixture`，校验隔离测试库地址后执行：协议检查、
四份 OpenAPI 与前端类型同步、后端 pytest、Ruff 检查与格式、前端单测、类型检查、构建以及
Knodo 资产校验。它需要 Docker 中的 `postgres-test`，会清空隔离测试表，不影响开发库。

检查前先 `.\k12.ps1 stop`：前端 vitest 在 CPU 被 API、Vite 和容器争用时，jsdom 环境初始化会明显变慢，
个别 `findByRole` 用例可能因默认 1 秒等待超时而假失败（单独重跑即通过）。

Knodo 资产与自动播放样例仍需按 [运行说明](LOCAL_DEV.md#测试与结果范围) 单独构建：

```powershell
uv run --project backend --locked python scripts\package-knodo.py build
uv run --project backend --locked python k12-autoplay-examples-v1\source\build.py
```

## Windows 特有的注意事项

- **PowerShell 脚本必须是 UTF-8 带 BOM。** Windows PowerShell 5.1 会把无 BOM 的 `.ps1` 按 ANSI
  代码页解析，中文提示会乱码甚至导致语法错误。修改后运行
  `powershell -File scripts\windows\format-utf8bom.ps1`（`-Check` 只校验）。
- **执行策略。** 默认策略可能禁止运行未签名脚本；`k12.cmd` 已带
  `-ExecutionPolicy Bypass`，直接运行 `.\k12.ps1` 时如被拦截，请使用同样参数。
- **不要用 `Start-Process` 启动本项目服务。** 本机环境可能同时存在 `NO_PROXY` 与 `no_proxy`，
  `Start-Process` 重建环境变量时会因大小写不敏感的重复键抛错；`scripts/windows/common.ps1`
  统一用 `System.Diagnostics.Process` 直接继承父进程环境。
- **`@()` 不能包裹 `List[object]`。** Windows PowerShell 5.1 在把泛型 `List[object]` 转数组时可能
  抛 `ArgumentException`；脚本中的服务列表使用普通数组。
- **uv 缓存与仓库跨盘时** 硬链接不可用，Windows 入口默认设置 `UV_LINK_MODE=copy`。
- **权限边界。** Windows 没有 `600`/`700` 模式位，`load-runtime-env.sh` 的权限校验在 Windows 入口
  不适用；请把运行配置留在 `%USERPROFILE%` 内，不要复制到共享目录。
- **行尾。** Git 配置 `core.autocrlf=true` 时工作树为 CRLF，脚本已按此处理；`.ps1` 的 BOM 不受影响。
- **系统临时目录可能被沙箱进程破坏。** 本机 `%TEMP%\pytest-of-zxk` 曾被早前的沙箱进程创建为当前
  账户无法读取、改名或删除的目录，导致 pytest 的 `tmp_path` 全部报 `PermissionError: [WinError 5]`。
  `k12.ps1 check` 因此把 pytest 基目录固定到
  `%USERPROFILE%\.local\state\k12\pytest-tmp`（`--basetemp`），不再依赖系统临时目录。
  手工运行 pytest 时请加同样的参数，或先用管理员权限清理该目录：

  ```powershell
  uv run --project backend --locked pytest backend/tests -q `
    --basetemp "$env:USERPROFILE\.local\state\k12\pytest-tmp"
  ```

## 尚未覆盖

- Compose 的 `api`、`worker`、`memory-worker`、`web` 镜像不在 Windows 上构建（原因见上）。
  需要容器化运行整套应用时，请在 Linux/WSL 中使用 `./k12 start --build`。
- `scripts/*.sh` 仍只支持 bash：`seed-demo-accounts.sh`、`knodo-live-test.sh`、
  `runner-live-test.sh`、`test-learning-browser.sh` 需在 WSL 或 Linux 上执行。
- 语音、浏览器 Playwright 回归未针对 Windows 单独验证；`npm run test:e2e:*` 在 Windows 上按原样运行，
  结果以当次日志为准。
- 无法创建符号链接、无法表达 POSIX 权限位的宿主机（Windows 未开启开发者模式时）会跳过对应断言：
  `backend/tests/platform_capabilities.py` 在运行时探测能力，跳过时 pytest 会打印具体原因，
  Linux 覆盖率不变。受影响的用例：`test_knodo_wire_mapper.py` 的符号链接与 0600 断言、
  `test_original_books.py` 的符号链接用例、`test_resources.py` 的存储边界符号链接段、
  `test_interactive_session_upgrade.py` 的备份权限断言，以及仅验证 bash 辅助脚本的
  `test_qa_runtime.py`（Windows 由 `k12.ps1` 覆盖同等路径）。

## 本机验证结果（2026-10-06）

在 Windows 11 + Docker Desktop（Linux 容器）+ uv 0.12 + Node 24 上实测：

- `k12.ps1 setup`：创建运行配置、`uv sync --locked`、`npm ci`、前端构建、启动 PostgreSQL 16
  容器、45 个 Alembic 迁移、全部课程/教材/CodeLab/互动内容导入与演示账号创建一次通过。
- `k12.ps1 start` / `dev`：API `/health/ready` 返回 `{"status":"ready","database":"ok","storage":"ok"}`，
  Vite 前端 `http://127.0.0.1:15173/` 返回 200；`status`、`logs`、`stop` 行为与 Linux 一致。
- 登录与主流程：经前端同源地址登录演示账号成功（CSRF 与 Origin 校验保留），
  `/api/v1/recommendation/next-step`、`/api/v1/learning/catalog`、`/api/v1/learning/library`、
  `/api/v1/interactive/resources` 均返回数据。
- CodeLab：构建 `k12-codelab-runner:0.1.0` 后 `start --with-runner` 的 `/health/ready` 返回
  `"runner":"ok"`；经 API 提交 `even-sum` 得 `execution_status=SUCCEEDED`、
  `deterministic_score=70/70`。跨进程预算锁用 4 个并发进程验证：仅 1 次预留成功。
- `k12.ps1 check`（退出码 0）：协议 41 项、四份 OpenAPI 与 TypeScript 同步、后端 pytest
  **602 passed / 15 skipped**、Ruff 检查与格式、前端 vitest **348 passed / 57 files**、类型检查、
  生产构建与 Knodo 资产校验全部通过。15 项跳过分别是：真实 Docker runner（2）、真实 Knodo（9）、
  本机无符号链接权限（2）、bash 专用辅助脚本（2）。
  检查前先 `k12.ps1 stop`；应用运行时的 CPU 争用会让个别前端用例超出默认等待时间。
