# CodeLab 题库

当前共 32 道 Python 函数题：初中 16 道、高中 16 道。每题一份 `k12.code-task.v1` JSON，
通过 `python -m app.modules.codelab.importer --catalog-root curriculum/code-tasks` 导入。
公开示例不计分；正式判分使用 `backend/app/modules/codelab/trusted.py` 中的可信 oracle
与隐藏用例，学生代码由独立 runner 执行。

## 来源类型

- `LEGACY_REUSED`：从历史题库迁移的原题，保留来源清单。
- `SYNTHETIC_FIXTURE`：合成练习，界面标注“合成练习 · 尚未人工审校”。
- `PROJECT_ORIGINAL`：为 AI 素养课程编写的项目原创题，按项目作者人工确认登记为
  `PUBLISHED / HUMAN_REVIEWED`；界面不显示合成练习或未审校标签。

## 项目原创题维护

项目原创题由 `source/build_project_tasks.py` 生成，参考解在 `source/solutions/`，
可信 oracle 与隐藏用例在 `backend/app/modules/codelab/project_tasks.py`。修改后重新生成并校验：

```bash
PYTHONPATH=backend uv run --project backend --locked python curriculum/code-tasks/source/build_project_tasks.py
PYTHONPATH=backend uv run --project backend --locked python curriculum/code-tasks/source/build_project_tasks.py --check
PYTHONPATH=backend uv run --project backend --locked python curriculum/code-tasks/source/verify_solutions.py
```

生成器会重算 `source_sha256`、`reference_solution_sha256`、`hidden_cases_sha256` 和
`curriculum/code-task-catalog.json` 元数据。不要手工修改已有 revision；内容变化应创建新 revision。
