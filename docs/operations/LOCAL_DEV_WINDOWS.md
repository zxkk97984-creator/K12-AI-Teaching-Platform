# Windows 本地运行与开发

更新日期：2026-12-02。命令从仓库根目录运行。Linux 入口及共用的课程、存储和测试配置见[本地运行说明](LOCAL_DEV.md)。

## 与 Linux 入口的差异

| 方面 | Linux `./k12` | Windows `k12.ps1` |
| --- | --- | --- |
| 入口 | `./k12 <命令>` | `.\k12.ps1 <命令>`，cmd 中可写 `k12 <命令>` |
| API、教学/记忆 worker | Compose 容器，或 `dev` 宿主机进程 | 宿主机进程（`uv run --locked uvicorn`） |
| 前端 | Compose Nginx，开发时用 Vite | `start` 使用 Vite preview，`dev` 使用 Vite 热更新 |
| PostgreSQL | Compose 容器 | Compose 容器（相同端口与凭据） |
| 运行配置 | `~/.config/k12/runtime.env` | `%USERPROFILE%\.config\k12\runtime.env` |
| 运行文件 | `~/.local/share/k12/runtime-storage` | `%USERPROFILE%\.local\share\k12\runtime-storage` |
| 进程状态与日志 | `~/.local/state/k12` | `%USERPROFILE%\.local\state\k12` |
| 后台运行日志 | `host.log` | `host.out.log`、`host.err.log` |
| 文件权限 | `chmod 600/700` 校验 | 依赖账户配置目录 ACL；Windows 无 POSIX 模式位 |

`start`、`stop`、`restart`、`status`、`logs`、`doctor`、`check` 的语义与 Linux 一致：
`stop` 只停止应用，保留数据库、上传文件、预算账本和数据卷；`--build` 先安装依赖并构建前端。

Windows 在宿主机运行应用。现有 Compose 应用镜像复制的是 Linux Python 环境，PostgreSQL 仍由 Compose 提供。

## 环境要求

- Windows 10/11，Windows PowerShell 5.1 或 PowerShell 7（`k12.cmd` 优先使用 `pwsh`）。
- [uv](https://docs.astral.sh/uv/)：`winget install --id astral-sh.uv`。后端固定 Python 3.12，由 uv 管理。
- Node.js 20.19 起的 20.x 版本，或 22.12 及以上（含 npm）。版本范围来自锁定的 Vite。
- Docker Desktop（WSL2 后端）用于 PostgreSQL 16 和可选的 CodeLab runner。
- uv 安装项目需要的 Python。应用入口可直接用 PowerShell 或 cmd。

`k12.ps1 doctor` 检查工具及运行配置。脚本使用端口 15173、18081、18082、55433、55434、18090。

## 首次配置与启动

在仓库根目录执行（PowerShell）：

```powershell
.\k12.ps1 setup           # 配置、依赖、迁移和演示课程
.\k12.ps1 start --build   # 从当前源码构建并后台启动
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

`start` 在后台运行 API、Vite preview 和记忆 worker。已有 `frontend/dist` 时复用构建，`--build` 会同步依赖并重新构建。`--with-runner` 同时启动独立教学 worker 和 runner。后台日志写入 `%USERPROFILE%\.local\state\k12\` 的 `host.out.log`、`host.err.log` 与各服务日志。

配置了 `LOCAL_AGENT_BASE_URL` 和 `LOCAL_AGENT_TOKEN` 时，`start` 和 `dev` 会启动独立环境中的 `local-agent`。
`setup` 与 `start --build` 同步锁定的依赖并安装学生 Profile。运行时使用独立的 `%LOCALAPPDATA%\k12\dsh-home`。通过 `status` 查看本地 Agent 状态，通过 `k12.ps1 logs local-agent` 查看日志。

比赛使用 `GATEWAY_MODE=local`，由本机 `local-agent` 执行 `TEACH_TURN`、`CODE_FEEDBACK`、`QUIZ_DRAFT`、`LESSON_PACKAGE_DRAFT` 和 `MEMORY_EXTRACT`。Knodo 保留历史回退配置。私有配置加载后，可用 `uv run --project backend --locked python -m app.scripts.configure_local_agent show` 查看路由，使用 `apply` 或 `revert` 切换相应配置。

以下命令需要本机应用、已配置的模型服务和合成演示账号。它们验证实际调用。

```powershell
uv run --project backend --locked python scripts\local-agent-live-test.py --replay --cancel --json
uv run --project backend --locked python scripts\local-agent-quiz-e2e.py
uv run --project backend --locked python scripts\local-agent-memory-e2e.py
npm.cmd --prefix frontend run test:e2e:local-dsh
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

## 用平板在同一热点演示 3D

1. 电脑和平板连接同一个手机热点。电脑首次准备完整演示时先执行 `k12.cmd setup --with-runner`。
2. 双击项目根目录的 `k12-lan.cmd`，或在 cmd 运行 `k12.cmd lan`。终端会显示本次的「平板登录」和「3D 体验」地址。
3. 平板打开「平板登录」，选择演示账号或手动登录，再进入「3D 体验」。

局域网演示默认启动编程判题。只演示阅读和 3D 时，可运行 `k12.cmd lan --without-runner`。前端代码有更新时可加 `--build`。同一地址和配置下会复用运行中的服务。换热点或电脑 IP 后，再执行一次脚本即可按新地址启动。演示结束用 `k12.cmd stop` 停止服务。

入口用构建版前端，只监听当前物理 Wi-Fi 的私网 IPv4 和 TCP 15273。电脑本机也可使用 `http://127.0.0.1:15173`。若电脑能用 Wi-Fi 地址访问而平板超时，检查手机热点是否允许设备互访，以及 Windows 防火墙是否允许该 Wi-Fi 上的 Node.js 入站 TCP 15273。已有私有配置 `K12_TABLET_WIFI=1` 仍可用于常规 `start` 和 `restart`。

博物馆「自由探索」支持左手摇杆行走、右手滑动转向、靠近展品后点「进入互动」。知识星系可单指旋转、双指缩放，点章节星打开详情。

触屏设备会自动启用较轻的渲染效果，负载较高时优先减少装饰开销，绘制分辨率至少保留到页面显示尺寸。博物馆可在「帮助 → 画面质量」选择「自动（推荐）」或「流畅」。

## 演示账号

要在登录页提供四学段一键登录，在本机私有 `runtime.env` 中设置 `DEMO_QUICK_LOGIN_PASSWORD`，值使用这四个合成学生专用的密码。启动时会准备 `demo1`（二年级）、`demo2`（五年级）、`demo3`（初二）、`demo4`（高二）。登录页点选学段即登录，平板热点入口也可使用。清空该配置并重启可隐藏快捷入口。此功能仅在开发模式可用。

首次 `setup` 会在新建的私有配置中写入本机合成演示账号（`T05_DEMO_*`），并调用
`app.modules.identity.demo` 幂等创建：

| 变量 | 账号用途 |
| --- | --- |
| `T05_DEMO_STUDENT_A_*` | 小学低段学生 |
| `T05_DEMO_STUDENT_B_*` | 初中学生 |
| `T05_DEMO_ADMIN_*` | 管理员 |

用户名会在 `setup` 末尾打印，密码只保存在 `%USERPROFILE%\.config\k12\runtime.env`，不打印、不提交。
`setup` 保留已有账号。重置演示账号密码使用[演示账号维护流程](LOCAL_DEV.md#演示账号与维护)，以保留课程与学习记录。四学段演示可在 `/settings` 切换具体年级。

## 编程执行（可选 runner）

```powershell
.\k12.ps1 setup --with-runner
.\k12.ps1 restart --with-runner
```

runner 控制面在宿主机运行并只绑定回环地址，学生代码仍在 Linux 容器中执行；控制 token 保存在
`%USERPROFILE%\.local\state\k12\runner-control-token`。首次构建需要能拉取
`python:3.12-slim@sha256:229a2c…`（`runner/image.lock` 固定摘要）；离线环境可先在别处
`docker save` 该基础镜像再 `docker load`。runner 未就绪时 CodeLab 显示环境不可用，不计为学生答错。

启动后用 `/health/ready` 核对 runner 字段，再使用一条合成练习确认正式执行。构建与独立验证见 [runner 说明](RUNNER_T24.md)。

## 检查

### 主项目

```powershell
uv run --project backend --locked python scripts\package-knodo.py build
.\k12.ps1 check
```

`check` 启动并校验 `postgres-test`，使用 `APP_ENV=test` 和 `GATEWAY_MODE=fixture`。它按顺序运行协议、四份 OpenAPI 和前端生成类型、后端 pytest 和 Ruff、前端单测和构建，以及 Knodo 资产校验。pytest 使用隔离库并清理测试表。共用该库的检查要串行。

### 本地 Agent 和 DSH

```powershell
uv run --project local-agent --locked pytest local-agent/tests
uv run --project local-agent --locked python platform\dsh\scripts\manifest_hashes.py --check
```

这两项独立于 `k12.ps1 check`。如果 pytest 无法访问默认临时目录，可为本次运行指定独立目录。

```powershell
$agentTestDir = Join-Path $env:TEMP ("k12-agent-tests-" + [guid]::NewGuid().ToString("N"))
uv run --project local-agent --locked pytest local-agent/tests --basetemp $agentTestDir
```

需要验证自动播放样例时，先按[样例说明](../../k12-autoplay-examples-v1/README.md)构建。更多检查见[本地运行说明](LOCAL_DEV.md#测试与结果范围)，本次结果见[代码卫生审计](CODE_HYGIENE.md#验证结果)。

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
- 浏览器与真人语音各自取证。Windows 上用 `npm.cmd` 运行相应的 Playwright 脚本，结果以当次日志为准。
- 无法创建符号链接、无法表达 POSIX 权限位的宿主机（Windows 未开启开发者模式时）会跳过对应断言：
  `backend/tests/platform_capabilities.py` 在运行时探测能力，跳过时 pytest 会打印具体原因，
  Linux 覆盖率不变。受影响的用例：`test_knodo_wire_mapper.py` 的符号链接与 0600 断言、
  `test_original_books.py` 的符号链接用例、`test_resources.py` 的存储边界符号链接段、
  `test_interactive_session_upgrade.py` 的备份权限断言，以及仅验证 bash 辅助脚本的
  `test_qa_runtime.py`（Windows 由 `k12.ps1` 覆盖同等路径）。

## 历史验证结果（2026-10-06）

以下为当日 Windows 11、Docker Desktop、uv 0.12 与 Node 24 的记录。当前检查见[代码卫生审计](CODE_HYGIENE.md#验证结果)。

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
