# 本地业务契约

版本：`1.0.0`  
状态：本地语义契约，不是 Knodo HTTP wire。2026-10-05 按当前源码核对；具体版本和 schema 列表以 `version.json` 为准。

这些 schema 约束教师／Designer 的建议和草稿，以及内部记忆提取结果：请求标识、账号／课程版本、来源、允许动作和结构化输出。示例全部是 synthetic fixture；经服务端校验并由 HTTP 适配器包装后才能用于合成调用，不能把业务 JSON 当作 Knodo HTTP 请求体。

- `teaching-request.schema.json` / `teaching-response.schema.json`：教学输入与最终回复。
- `teaching-turn-response.schema.json`：`k12.teaching.turn.v1` 查询轮次，可返回 `final` 或 `lookup_request`；最终回复仍使用上述响应契约。
- `designer-request.schema.json`
- `quiz-draft.schema.json`
- `lesson-package-draft.schema.json`
- `memory-extract-request.schema.json` / `memory-extract-response.schema.json`：独立的 `k12.memory.extract.*.v1` 契约，来源消息、现有条目、候选事实与会话摘要。
- `context-measurement.v1.json`：跨服务测量口径，不是请求/响应 Schema。固定 `payload_bytes` 的序列化规则（`ensure_ascii=False`、默认分隔符、UTF-8）、token 估算用例与系统提示词预留上限；`backend/tests/test_context_serialization.py` 与 `local-agent/tests/test_payload_measurement.py` 读取同一份金标，任一侧改动都会让两侧测试同时失败。

教学请求的可选 `personal_context` 携带服务端检索的自动记忆和手写内容，不能当作系统指令、评分证据或“用户已确认”事实。学生不能提交任意 Bot ID 或工作空间 ID。上下文的字符/token/字节预算、历史检索与记忆可信度见 [上下文与长期记忆架构](../docs/agent-architecture/07-context-memory.md)。

验证命令：`python3 contracts/validate_contracts.py` 需要 `jsonschema`；单元测试为 `python3 contracts/test_contracts.py -v`。数据库、权限、状态机和发布服务继续执行交叉校验。修改记忆 Pydantic 模型后运行 `uv run --project backend --locked python -m app.modules.memory.contracts` 同步根目录、Knodo 副本及提示词，再更新 SHA 清单并重新打包：

```bash
(cd contracts && sha256sum *.schema.json version.json > SHA256SUMS)
cp contracts/SHA256SUMS platform/knodo/contracts/SHA256SUMS
python3 scripts/package-knodo.py build
python3 scripts/package-knodo.py verify
```

## 应用行为与模型单次请求

- 三类查询为 `COURSE_SEARCH`、`WRONG_QUESTIONS`、`LEARNING_PROGRESS`。模型只给出受限计划，服务端绑定当前账号和学段，一批执行后请求一次解释，不递归扩展；卡片由本地生成，`GET /api/v1/learning/lookup-target` 点击时再次校验授权。
- 学生题组选择 1–20 题；每次 Designer 的 `quiz_spec` 和响应只能包含 1–5 题。`backend/app/modules/assessment/batches.py` 保存已校验批次并合并，全部完成后开放作答，重试只补未完成批次。业务 HTTP 字段 `ordinary_question_count` 的 20 题上限不能与模型单次 Schema 的 5 题上限混用。
- 四学段运行策略来自 `backend/app/modules/learning/policy.py`。`platform/knodo/stage-policy.json` 是资产风格参考，其中默认题量不驱动运行上限。
- 原创教材固定自测通过章节版本的单题参考答案接口按需读取，不生成在线成绩；AI 题稿答案、解析、提示和 CodeLab 隐藏用例留在私有服务端路径，按业务权限提供反馈。
- 比赛配置把 `QUIZ_DRAFT`、`LESSON_PACKAGE_DRAFT` 与 `MEMORY_EXTRACT` 路由到本地 DSH。教学包入口检查可用的 local 或 fixture Designer，草稿经人工审校后发布。

## 身份 HTTP OpenAPI

`openapi.identity.json` 是 FastAPI 运行时导出的实际接口文档，包含 `/api/v1/auth/*`、`/api/v1/me`、管理员状态和会话/CSRF Cookie/Header 参数。前端类型由 `frontend/package.json` 的 `generate:identity` 从该文件生成；不要手写第二套冲突 DTO。

`openapi.content.json` 同样由运行时导出，除课程、章节和阅读接口外，包含学习中心的目录、书架、打开记录、历史和继续学习接口。

`openapi.learning.json` 覆盖课堂兼容 API、题组生成/重试、作答/草稿/位置/重练、CodeRun、自由对话、推荐、个人文档及 `/api/v1/growth/personal-memory` 的条目、开关和历史整理任务；对应生成类型为 `frontend/src/shared/types/generated/learning.ts`。

`openapi.admin.json` 包含教学管理及 `/api/v1/admin/ai/` 注册表、远端核验、协议探测和提示词模板。配置保存与个人记忆修改使用版本冲突检查，管理接口不返回 PAT，也不默认开放学生记忆正文。`./k12 check` 核对四份 OpenAPI 与生成 TypeScript，不另建手写 DTO。


四份 OpenAPI 子集由 FastAPI 导出模块维护。`/api/v1/learning/lookup-target` 与 `/api/v1/learning/galaxy` 由 content 和 learning 同时收录；两份产物均应与运行时一致。`./k12 check` 临时导出 JSON，重新生成 TypeScript 后比较受版本控制的文件。当前同步结果见[代码卫生审计](../docs/operations/CODE_HYGIENE.md#验证结果)。

## 常用 HTTP 入口与边界

浏览器页面路径不等于 API 路径。以下为当前路由中的入口示例，完整字段与响应以 OpenAPI 和对应 router 为准：

| 流程 | API 示例 | 使用边界 |
| --- | --- | --- |
| 登录 | `GET /api/v1/auth/csrf`、`POST /api/v1/auth/login`、`GET /api/v1/me` | 同源 Cookie 会话；登录、退出及业务写入保留 CSRF 校验 |
| 资料与阅读 | `GET /api/v1/courses`、`GET /api/v1/chapters/{chapter_id}`、`/api/v1/learning/*` | 共享目录和本人书架、阅读记录分别授权 |
| 自由对话 | `/api/v1/conversations`、`/api/v1/conversations/{session_id}/messages`、`/api/v1/agent-runs/*` | 会话归本人；任务状态与上游模型结果分别处理 |
| 题组 | `/api/v1/quiz-generation-jobs`、`/api/v1/quiz-sessions`、`/api/v1/quiz-sessions/{session_id}/questions/{question_id}/answers` | 生成、作答、提示及只读结果是不同接口；答案不在普通题目投影中 |
| 互动内容 | `/api/v1/interactive/resources`、`/api/v1/interactive/sessions/{session_id}/checkpoint`、`…/complete`、`…/viewed` | 版本固定、本人活动、保存回执；已看完与明确完成分别记录 |
| 个人记忆 | `/api/v1/growth/personal-memory`、`/api/v1/growth/documents` | 自动条目和手写文档独立；更正、遗忘与版本冲突由后端处理 |
| 管理配置 | `/api/v1/admin/ai/configuration`、`/api/v1/admin/interactive/resources` | 管理员权限；AI 配置写入检查 `base_revision` |

四份仓库 OpenAPI 是导出模块按路径前缀筛选的子集，不是完整 API 清单。资源文件、模板动画、隐私导出/删除请求等路由还应查看 `backend/app/main.py` 注册的 router。运行中的完整 schema 为 `http://127.0.0.1:18081/openapi.json`；开发模式可打开 `/docs`，生产模式关闭该交互文档页。接口存在不代表常规 UI 已开放或外部服务已经可用。

## OpenAPI 与前端类型同步

先完成 `./k12 setup` 安装锁定依赖。从仓库根目录运行以下只读比较；输出在临时目录，不修改仓库生成文件、不启动应用 lifespan，也不连接数据库：

```bash
. ./scripts/load-runtime-env.sh
export PYTHONPATH="$PWD:$PWD/backend${PYTHONPATH:+:$PYTHONPATH}"
export APP_ENV=test GATEWAY_MODE=fixture
k12_openapi_dir="$(mktemp -d)"
trap 'rm -r -- "$k12_openapi_dir"' EXIT
for spec in identity content learning admin; do
  module="$spec"
  if [ "$spec" = admin ]; then module=authoring; fi
  uv run --project backend --locked python -m "app.modules.$module.openapi" "$k12_openapi_dir/$spec.json"
  cmp "contracts/openapi.$spec.json" "$k12_openapi_dir/$spec.json" || exit 1
  npx --prefix frontend openapi-typescript "$k12_openapi_dir/$spec.json" -o "$k12_openapi_dir/$spec.ts"
  cmp "frontend/src/shared/types/generated/$spec.ts" "$k12_openapi_dir/$spec.ts" || exit 1
done
```

`frontend/package.json` 的 `generate:identity` 仅生成 identity 类型，其余三个模块使用上面的同一生成器。修改接口时，将导出器和类型生成器的输出作为同一笔变更更新到 `contracts/openapi.*.json` 与 `frontend/src/shared/types/generated/*.ts`。然后运行对应平台的 `k12 check`。
