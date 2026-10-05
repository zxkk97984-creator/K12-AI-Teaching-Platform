# 当前界面的浏览器回归

2026-10-05 按当前测试配置核对。学生端采用四学段布局。本目录只保留测试入口说明；早期 CareerMate UI 复用清单、
批次日志和旧界面截图已移出工作树，不能作为当前版本的通过证明。

## 合成接口场景

从仓库根目录运行：

```bash
npm run test:e2e:ui --prefix frontend
```

`frontend/playwright.ui.config.ts` 默认使用 `127.0.0.1:15173`，可通过 `QA_WEB_PORT` 选择空闲端口。非 CI、非隔离且未指定端口时会复用已有服务；已有 Compose 镜像可能不包含工作区最新源码。建议用独立端口启动本轮 Vite：

```bash
QA_WEB_PORT=15175 QA_ISOLATED=1 npm run test:e2e:ui --prefix frontend
```

当前 `testMatch` 包含聊天出题、四学段布局、初中视觉、小学首页、页面组合、CodeLab、AI/记忆、管理工作台、选择控件、路由加载、语音、练习、密度和表单场景；具体文件列表以配置为准，不固定用例总数。接口由测试拦截，未匹配的 API 返回 503；
不会调用真实 Knodo、runner 或写入开发库。

覆盖四学段导航、首页、聊天与桌宠、资源与绘本、互动内容保存及重试、个人记忆编辑和版本恢复、
账号切换隔离、设置与头像，以及 CodeLab 题库和工作区。新增场景检查教师配置保存、路由和能力页面、自动记忆更正／遗忘与关闭召回。历史整理、任务取消、远端核验和删除联动的业务行为由后端测试覆盖，不将页面截图当作这些流程的真实通过证据。测试中有窄屏尺寸检查；
这些场景只有实际执行后才能给出本轮结果，不等于真实设备、Safari 或后端端到端验收。

公开产品介绍与登录页的组件测试为 `frontend/src/pages/welcome/WelcomePage.test.tsx`、`frontend/src/pages/login/LoginPage.test.tsx`；它们使用 Vitest，不在上述 Playwright `testMatch` 列表中。可从根目录执行：

```bash
npm test --prefix frontend -- src/pages/welcome/WelcomePage.test.tsx src/pages/login/LoginPage.test.tsx
```

组件测试检查学段/功能切换、演示标记、密码显示、重复提交保护及登录跳转等。检查真实认证时还需运行 API 并使用专用演示账号；实际页面验证另查 `/`、`/about`、`/login`、`/home`，包括悬停、窄屏溢出和减少动画偏好。组件通过不能替代这些浏览器和认证检查。

## 真实后端场景

`frontend/playwright.config.ts` 用于连接已运行的完整服务。按测试文件准备专用合成账号、
发布课程、资源及 runner，并显式选择文件运行，避免把 fixture 套件或缺少前提的旧场景一并执行。
使用隔离测试库，配置方法见[本地开发说明](../../operations/LOCAL_DEV.md)。

管理员专用配置 `frontend/playwright.admin.config.ts` 继承 UI 配置，只运行 `admin-workspace.spec.ts`，使用合成 API；从 `frontend` 目录执行 `npx playwright test --config playwright.admin.config.ts`。

个人记忆的手写文档覆盖位于 `ui-reuse.spec.ts`，自动整理和管理页面位于 `ai-memory-ui.spec.ts`；旧 `growth.spec.ts` 和依赖旧教师／旧布局的 `t13-live.spec.ts` 已退役。后台候选记忆状态机与账号隔离仍由 `backend/tests/test_growth_memory.py` 检查，
文档接口和 Tutor 注入分别由 `test_memory_documents.py`、`test_free_conversations.py` 检查。

自动记忆任务、来源合并、更正、遗忘、导出与清理由 `test_automatic_memory.py` 检查；`test_memory_extraction_response.py` 验证提取返回格式。实际教师与记忆验收运行 `./scripts/knodo-live-test.sh`，默认后端回归跳过该真实调用用例，不与其他后端 pytest 共用测试库并发运行。

报告和截图输出到 `frontend/test-results/`，不提交到 Git。检查结果以当次命令输出为准，
不把历史实测数量或跳过项写成当前通过。

旧截图与批次日志已归档。当前报告按当次执行命令和输出记录日期、版本、模式及失败/跳过项；
不沿用历史数量。操作流程见[演示脚本](../../competition/DEMO_SCRIPT.md)，验证范围见[项目报告](../../competition/REPORT_DRAFT.md#8-验证结果与演示证据)。
