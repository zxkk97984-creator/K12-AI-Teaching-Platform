# K12 比赛作品开发指引

## 目标

这是霜铃 K12 教学助手的比赛作品。优先做好可运行的功能、完整的演示流程、界面体验和答辩材料。
以用户当前需求、现有代码和实际运行结果为准，不套用正式上线的审批流程。

## 项目与实现

- 工作目录：Windows 本机 `E:\K12`（Git 仓库根目录）；旧 K12、CareerMate 及其服务和数据库只作参考。
  文档中的 `/home/zxk/Projects/K12` 是历史 Linux 路径，以实际仓库根目录为准。
- 后端：`backend/app`，FastAPI / Python 3.12 / PostgreSQL；前端：`frontend/src`，React / TypeScript / Vite。
- AI 接入当前为**完全本地**：`GATEWAY_MODE=local`，四个学段的 Tutor（`TEACH_TURN` / `CODE_FEEDBACK`）、
  Designer（`QUIZ_DRAFT` / `LESSON_PACKAGE_DRAFT`）和 Memory（`MEMORY_EXTRACT`）全部由本机 `local-agent`
  调用 DeepSeek Harness 执行；Knodo 地址保持不可达，仅保留作回退参考，不参与运行。DSH 资产、受限 Profile
  与 Creator Preset 镜像在 `platform/dsh`，本地执行服务在 `local-agent`，Knodo 历史资产在 `platform/knodo`，
  业务协议在 `contracts`。学生运行时零工具、独立 DSH HOME，不直接访问 PostgreSQL。
- 课程与示例在 `curriculum`，代码执行在 `runner`，运行脚本在 `scripts`。
- 复用已有会话、四档学段、课程版本、题目快照和 OpenAPI 类型生成链，避免另建重复实现。

## 工作方式

- 默认单 Agent 直接完成修改、相关测试和第二遍复核。普通修复、重构、界面优化和文档维护连续推进。
- 不要求逐任务计划、进度 JSON、验收报告、角色 ACK 或审批单；复杂任务在对话里简述步骤即可。
- 历史 `.herdr-control` 仅为恢复记录，不加载其派工规则、不启动旧角色、不操作历史共享锁。
- 按实际改动选择测试；涉及行为变化时验证对应流程，涉及界面时检查浏览器效果。
- 完成后简要说明改动、验证结果和仍存在的问题；没有执行的测试不写成通过。
- 文档只维护使用者需要的说明。优先更新已有入口，不为每次工作新增计划、交接或总结文件。
- 当前功能入口以 `frontend/src/main.tsx`、`backend/app/main.py` 和 README 为准；旧静态页面、历史截图和验收批次不是实现依据。
- 浏览器截图和报告写入 `frontend/test-results/`；删除未跟踪的旧素材前先在仓库外保留可恢复副本，不把备份或一次性文件清单重新放入项目。

## 比赛范围与必要保护

- 演示可使用合成账号、示例课程和 fixture；展示时如实区分模拟结果与真实 Knodo 返回即可。
- 正式上线评审、真实未成年人准入、四档人工教学审校不作为本地比赛开发和演示的前置条件。
- 保留现有登录、CSRF、数据归属、答案隔离与 runner 沙箱保护；不为方便演示绕过它们。
- 密钥只放本机运行配置，不打印或提交；测试使用隔离测试库，不清空开发库、上传文件或旧项目数据。
- 已接入 Knodo 的本地调用次数不设项目上限，排查和验证可按需直接调用，无需按次数重新询问；新增购买额度、购买服务或公网发布需明确授权，不重复询问已授权事项。
- Git 保留用户未提交改动和已有历史；当前远端是用户授权的公开仓库 `zxkk97984-creator/K12-AI-Teaching-Platform`。按用户请求向当前仓库提交或推送，公开仓库属性无需重复确认；不修改仓库可见性、不推送到旧项目、不重写历史。提交时排除密钥、本地运行配置、截图、构建产物和临时计划文件。

## 常用入口

- 启动与配置：`README.md`、`docs/operations/LOCAL_DEV.md`；Windows 见 `docs/operations/LOCAL_DEV_WINDOWS.md`。
- 首次配置与初始化：`./k12 setup`；按当前源码构建并启动：`./k12 start --build`。
- 日常开发：`./k12 dev`；查看状态：`./k12 status`；完整本地检查：`./k12 check`。
- Windows：`.\k12.ps1 setup|start|dev|status|check`（cmd 中为 `k12 ...`）；脚本在 `scripts/windows/`，
  修改 `.ps1` 后运行 `powershell -File scripts\windows\format-utf8bom.ps1` 保证 UTF-8 BOM。
- 前端：`npm test --prefix frontend`、`npm run typecheck --prefix frontend`、`npm run build --prefix frontend`。
- 协议：`python3 contracts/test_contracts.py -v`；Knodo 资产：`python3 scripts/package-knodo.py verify`。
- 本地 Agent：`uv run --project local-agent pytest local-agent/tests`、`uv run --project local-agent python platform/dsh/scripts/manifest_hashes.py --check`；
  端到端：`python scripts/local-agent-live-test.py --replay --cancel --json`；DSH 资产与运行时说明：`platform/dsh/README.md`。
- 本地 Agent：`uv run --project local-agent pytest local-agent/tests`、`uv run --project local-agent python platform/dsh/scripts/manifest_hashes.py --check`；
  端到端：`python scripts/local-agent-live-test.py --replay --cancel --json`（教学）、
  `python scripts/local-agent-quiz-e2e.py`（出题）、`python scripts/local-agent-memory-e2e.py`（记忆）、
  `npm --prefix frontend run test:e2e:local-dsh`（浏览器真实用户流程）；
  DSH 资产与运行时说明：`platform/dsh/README.md`。
- 比赛演示与报告：`docs/competition/`；Knodo 配置：`docs/integrations/knodo/DEPLOYMENT_GUIDE.md`。
