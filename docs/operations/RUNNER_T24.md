# CodeLab runner 运行与隔离边界

更新日期：2026-10-05。文件名保留以兼容现有链接。runner 分为两个进程边界：

1. `runner/host/runner.py` 通过 Docker CLI 启动学生执行容器；控制服务在 `runner/host/server.py`。它们是 API 外的宿主进程，FastAPI 不挂载 Docker socket，也不直接执行学生代码。
2. `runner/container/worker.py` 位于固定 Python 3.12 基础镜像，每次接收一个用例并返回结构化观察；不包含可信参考解、完整隐藏用例、Knodo PAT、会话密钥或学生令牌。

## 构建与启动

从仓库根目录执行，推荐使用项目统一入口：

```bash
./k12 setup --with-runner            # 首次准备依赖、题库与 runner 镜像
./k12 restart --build --with-runner  # 从当前源码运行后台宿主机 API/Vite、worker 和 runner
./k12 status
curl -fsS http://127.0.0.1:18081/health/ready
curl -fsS http://127.0.0.1:18090/health
```

`start --with-runner` 和 `dev --with-runner` 都调用 `scripts/dev.sh`，不是另建 Compose runner 容器。脚本在用户状态目录生成权限 600 的控制 token，注入同一份 API/runner 凭据；`dev` 前台运行，Ctrl-C 退出，后台服务用 `./k12 stop` 停止。
镜像执行器变化后需重建，宿主题库白名单或控制代码变化后需重启。默认端口 18090 只绑定 `127.0.0.1`。

也可独立运行 `./scripts/build-runner.sh`，在私有环境配置有效 `RUNNER_CONTROL_TOKEN` 后执行 `./scripts/codelab-runner-server.sh`。调用 API 的私有配置需要相同 token 的 `CODELAB_RUNNER_TOKEN` 和 `CODELAB_RUNNER_URL=http://127.0.0.1:18090`，修改后重启 API；独立启动的 runner 在它自己的终端停止。不要把 token 写入文档、命令截图或 Git。

## 执行与评分

`runner/Dockerfile` 固定 Python 基础镜像摘要，构建使用 `--pull=false`；`runner/image.lock` 保存既有构建的镜像与执行器哈希。当前启动器检查配置镜像存在，并按 `RUNNER_IMAGE`（默认 `k12-codelab-runner:0.1.0`）运行，没有在启动时比对 lock 中的输出摘要或 worker 哈希。重建后不能仅凭 lock 文件声称运行镜像已校验一致。
容器关闭网络、使用非 root 用户、只读根目录、移除 capabilities，并限制 CPU、内存、PID、输出和墙钟时间；请求不接受任意镜像、挂载或 Docker 参数。Docker CLI 继承宿主进程环境，学生容器只收到启动器显式列出的变量，二者不是同一环境边界。
可信用例与期望值在 `backend/app/modules/codelab/trusted.py`，评分在 `grading.py`。公开示例仅调试，正式判题为 70 分制。学生 stdout、自报通过数或 AI 建议不改变可信成绩。
Docker/镜像/控制服务不可用时明确返回平台错误，不降级为宿主 Python 执行或学生零分；保留草稿和已有记录。

## 验证与当前状态

```bash
. ./scripts/load-runtime-env.sh
./scripts/runner-live-test.sh
```

脚本重建镜像，要求会话密钥和受保护 `TEST_DATABASE_URL`，启用 `RUNNER_DOCKER_TESTS=1` 执行真实 Docker 用例。合成代码覆盖正常结果、语法/运行错误、超时、输出限制、网络与写入限制、未知请求字段、缺少 Docker/镜像以及精确清理。只能清理由本次项目/账号/租约标识确认的容器，不使用 `docker prune`。

当前运行状态由 `./k12 status`、API readiness 的 runner 字段和 runner `/health` 核对；真实执行结果以当次 live 测试日志为准。旧状态和边界记录已归档，不能从历史结果推断当前可用。
