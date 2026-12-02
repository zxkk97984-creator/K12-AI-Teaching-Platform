# platform/dsh —— K12 本地 Agent 资产与运行配置

本目录是 K12 的 DSH（DeepSeek Harness）资产的**版本控制源**，同时保存学生运行时的受限
Profile 模板。比赛的模型调用经 `local-agent` 执行，`platform/knodo/` 保留历史回退与打包资产。

## 目录

```
platform/dsh/
  manifest.json                 # 角色、操作、学段、提示词/Skill 路径、资产修订与文件哈希
  prompts/                      # DSH 运行时专用的受信提示词片段
    00-runtime-rules.md         # 无工具运行、数据边界、单 JSON 输出
    stages/primary-lower.md     # 小学低段表达规则
    stages/primary-upper.md     # 小学高段表达规则
    operations/teach-turn.md    # TEACH_TURN 输出契约（final / lookup_request）
  skills/k12-teaching-core/     # DSH 运行时内联使用的教学 Skill（与 Knodo 版同源改写）
  runtime-profile/              # 学生运行时的 DSH profile 模板（零工具、只留 opencode-go）
  bundle/                       # 八个 Creator Preset 的逐字节镜像（dsh-knodo-agents 1.1.0）
  scripts/                      # 哈希刷新/校验、Creator bundle 渲染与安装
  README.md
```

## 两种用途、两个 Profile

| 用途 | Profile | 位置 | 工具 |
|---|---|---|---|
| 学生运行时（K12 业务调用） | `k12-student` | 独立 DSH_HOME：`%LOCALAPPDATA%\k12\dsh-home` | **零模型可调用工具**，只挂 `opencode-go/deepseek-v4.1-flash` |
| 创作/调试（教师与教研） | 用户已有的 `desktop` profile | `%USERPROFILE%\.dsh` | 保持用户原样：8 个 Preset、Skill、`contract_validate` 等确定性工具 |

学生运行时**不修改**用户的 desktop profile。`bundle/` 是 desktop 已安装插件
（`dsh-knodo-agents`）的逐字节镜像，用来证明仓库与已安装版本一致：

```powershell
uv run --project local-agent python platform\dsh\scripts\verify_creator_bundle.py
```

需要给另一个独立 profile 安装同一批 Preset 时（不碰 desktop）：

```powershell
uv run --project local-agent python platform\dsh\scripts\install_creator_bundle.py --profile k12-creator --apply
```

它会先按当前检出路径渲染一份可安装副本（`render_creator_bundle.py`），再调用该 DSH
安装自带的 `dsh plugin add`。切换 desktop link 属于用户级操作，迁移工具不代做；迁移前先运行
`scripts/dsh/backup-presets.ps1` 备份，需要时用 `scripts/dsh/restore-presets.ps1` 恢复。

## 角色与 Preset 映射

| agent_key | 复用的 Creator Preset | 操作 | 状态 |
|---|---|---|---|
| `tutor-primary` | `knodo-primary` 霜铃·小学教师 | `TEACH_TURN`、`CODE_FEEDBACK` | 已迁移 |
| `tutor-junior` | `knodo-junior` 霜铃·初中教师 | `TEACH_TURN`、`CODE_FEEDBACK` | 已迁移 |
| `tutor-senior` | `knodo-senior` 霜铃·高中教师 | `TEACH_TURN`、`CODE_FEEDBACK` | 已迁移 |
| `tutor-designer` | `knodo-designer` 霜铃·教研助手 | `QUIZ_DRAFT`、`LESSON_PACKAGE_DRAFT` | 已迁移 |
| `memory-curator` | `knodo-memory` 个人记忆整理助手 | `MEMORY_EXTRACT` | 已迁移 |

`knodo-orchestrator`（教学总控）与 `knodo-reviewer`（教学审校）只作为 Creator 内部能力保留，
不进入学生运行路径。`knodo-ops` 只用于配置与运维。

## 运行时装配

SDK 不支持按调用选择 Preset，因此 local-agent 在每次调用前：

1. 读取 `manifest.json`，校验 `agent_key + operation + asset_revision + stage`；
2. 按 `runtime rules → 教师通用提示词 → 学段人设 → 学段规则 → Skill → 操作契约` 顺序拼接受信系统提示；
3. 生成一次性 role patch（覆盖 `system-prompt.personaPrefix`），连同受限 profile 通过 `patches=()` 传给 SDK；
4. 模型只返回一个 JSON 对象，local-agent 做 JSON Schema 与业务语义校验后才交给 K12。

### 离线检查

在仓库根目录运行。仓库主检查 `k12 check` 与这两项分开执行。

```bash
uv run --project local-agent --locked pytest local-agent/tests
uv run --project local-agent --locked python platform/dsh/scripts/manifest_hashes.py --check
```

测试默认跳过需真实模型的用例。Windows 临时目录权限问题见 [Windows 检查说明](../../docs/operations/LOCAL_DEV_WINDOWS.md#检查)，真实模型验证入口见[本机启动](../../docs/operations/LOCAL_DEV_WINDOWS.md#首次配置与启动)。

可信提示词或 Profile 资产变更后，先用 `manifest_hashes.py --write` 刷新登记，再用 `--check` 校验。资产变更应提升 `asset_revision`，随后在已加载私有配置的环境中执行 `uv run --project backend --locked python -m app.scripts.configure_local_agent apply`，重新登记路由。

## 学生运行时 Profile

`runtime-profile/` 由 `local-agent/scripts/bootstrap_dsh_home.py` 安装到独立 HOME：

- 组成：`@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-sdk-app`；
- 禁用：全部模型可调用工具、shell、文件系统工具、web、MCP、skills 工具、子 Agent、工作流、
  定时任务、plugin_manager、命令与自动压缩、`session-log-deepseek`、`otel`、`session-telemetry-otel`、
  `llm-deepseek`、typert/remote-access/settings/config-editor；
- 只挂 `llm-pi-ai` 的 `opencode-go` 路由与 `deepseek-v4.1-flash`；凭据用 `apiKeyEnv:
  OPENCODE_GO_API_KEY` 引用，经受支持的凭据层解析，不写入本仓库；
- 审计：`uv run --project local-agent python local-agent\scripts\audit_profile.py --json`
  从组合树确认没有工具行被激活。

## 安全边界

- 运行时没有工具，模型输入中的学生消息、教材与查询结果都按不可信数据处理；
- 每次调用一个独立 Worker 进程 + 独立 session + 临时 cwd，终态后清理；
- 运行日志不写学生正文与密钥；日志上传与 OTel 在 profile 中关闭；
- K12 是唯一业务事实源，DSH 不接触 PostgreSQL，也不产生完成记录、成绩或审核结论。
