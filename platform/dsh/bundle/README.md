# dsh-knodo-agents

DeepSeek Harness 本地预设包：把 Knodo K12 助手角色带到本机，并加上可执行的正确性保证。

**兼容层**：`knodo-primary` / `knodo-junior` / `knodo-senior`（三学段教师）、`knodo-designer`（教研助手）、`knodo-memory`（记忆整理）、`knodo-ops`（配置与运维）。

**升级层**：`knodo-orchestrator`（教学总控）、`knodo-reviewer`（教学审校）。

**确定性工具**：`contract_validate`（契约 schema + 语义校验）、`citation_verify`（引用核验）、`memory_ledger`（哈希链记忆账本）、`eval_run`（黄金用例回归）；另有只读知识库 `kb_list` / `kb_search` / `kb_read`。

## 快速验证

```powershell
cd "E:\Deepseek-harness project\knodo-agents"
node scripts/test-kb.mjs
node scripts/test-contract.mjs
python scripts/dump-preset-configs.py
node scripts/test-presets.mjs
```

真实 Host 验证（临时 profile，不动 desktop profile）：

```powershell
dsh plugin --profile knodo-verify add "E:\Deepseek-harness project\knodo-agents"
dsh --profile knodo-verify --patch evals\verify-overlay.yml "先调用 eval_run，再调用 kb_search 查「小学教师 低年级」"
dsh --profile knodo-verify --patch evals\verify-preset-fragment.yml "加载 k12-teaching-core 并跑 contract_validate"
```

`knodo-verify` 需要 `DEEPSEEK_API_KEY`（桌面端 key 在 `~/.dsh/.credentials.yaml` 的 refs 中）。用完可删：`Remove-Item -Recurse "$HOME\.dsh\profiles\knodo-verify"`。

## 文档

- 架构与升级理由：[docs/ARCHITECTURE_V2.md](docs/ARCHITECTURE_V2.md)
- 预设、工具与限制：[docs/DETAIL.md](docs/DETAIL.md)
- 线上 Knodo 只读快照：[docs/KNODO_LIVE_CONFIG.md](docs/KNODO_LIVE_CONFIG.md)

安装：`plugin_manager install_bundle`，target 为本目录绝对路径。不调用 Knodo API，不包含密钥。
