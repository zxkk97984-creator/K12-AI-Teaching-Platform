# K12 代码卫生审计与清理计划

审计日期为 2026-12-02，源码基准为 `d7df395`。审计覆盖 Git 中的源码、生成产物和当前工作区，按问题合并记录。现有开发改动已单独提交。此次清理计划随审计和使用文档一起交付。

**先恢复检查基线。** Windows 的 `k12 check` 停在 `openapi.content.json`，该文件缺少已注册的知识星系接口。单独执行的 Ruff 检查也有失败，下方列出已运行的检查与后续处理顺序。

## 核查范围

| 领域 | 本次核查 |
| --- | --- |
| 前端与 3D | 从页面路由、场景清单和 Vite 多入口构建核对活动路径。主前端 15 个直接运行依赖均找到源码或样式引用。核对嵌入场景与仓库根目录的独立演示项目。[场景清单](../../frontend/src/features/experiences3d/catalog.ts) · [Vite 配置](../../frontend/vite.config.ts) |
| 后端与契约 | 核对 FastAPI 注册入口、教学批次、互动导入和语音路径。独立重导出四份 OpenAPI，并用同一个类型生成器比较仓库版本。[应用入口](../../backend/app/main.py) · [契约说明](../../contracts/README.md) |
| 本地 Agent、DSH、Knodo 与 Runner | 分别查看运行入口、提示词资产、历史回退资源和沙箱镜像来源。Runner 锁中的基础镜像摘要和执行器哈希与源码相符，运行验证范围见下表。[DSH](../../platform/dsh/README.md) · [Knodo 资产边界](../integrations/knodo/ASSET_BOUNDARIES.md) · [Runner 锁](../../runner/image.lock) |
| 课程与多模态素材 | 对照互动目录与磁盘包、两个视频清单与 SHA-256、绘本源清单和前端静态文件。四个互动清单合计 98 个目录在检出中均存在，绘本清单中的 140 个不同本地素材路径均存在。 |
| 启动、测试与文档 | 对照 Windows 和 Linux 入口、隔离库、Playwright 发现规则、Git 跟踪范围与使用文档。适合公开入库的 114 个既有变更路径已提交。恢复副本、图稿工作目录和一次性核验文件保留在本机。 |

## 审计发现

### P1 检查基线

1. **知识星系契约漏同步。** `GET /api/v1/learning/galaxy` 已由后端注册，两个导出器都将其纳入范围。learning 的 JSON 和 TypeScript 已同步，content 的两份产物缺少该路由和 8 个 Galaxy 类型。当前前端场景读取 learning 类型，所以正常构建通过，无法覆盖这个缺口。[路由](../../backend/app/modules/learning/growth_router.py#L77) · [content 导出器](../../backend/app/modules/content/openapi.py) · [场景类型引用](../../frontend/src/features/experiences3d/protocol.ts#L1)
2. **绘本进度回归使用已退役的 ID。** 全量后端唯一失败的用例插入了 `crow` 和 `tortoise`，当前清单已移除这两个 ID。进度查询先按本人筛选记录，再根据学段可见目录查找绘本，旧 ID 会被跳过。应使用当前有效的绘本重测本人和跨账号访问，并明确历史记录的兼容行为。[失败用例](../../backend/tests/test_lookup.py#L770) · [查询逻辑](../../backend/app/modules/lookup/service.py#L299) · [现行绘本清单](../../curriculum/source/synthetic/k12-demo-v1/student-content.json)
3. **后端 lint 与格式检查尚未恢复。** Ruff 报 13 项，其中 4 项 `B023` 出自教学题组批处理内的异步回调。进度回调引用外层的批次大小和已保存题数，应核对回调何时结束，并将状态明确绑定到本批。格式检查另有 5 个文件待处理。[题组批处理](../../backend/app/modules/assessment/batches.py#L113)

### P2 日常维护

4. **两端的生成文件比较标准不同。** Windows 使用 `Compare-Object` 比较行集合。实测交换行顺序或只改变大小写时，它都返回零差异。Linux 入口用 `diff -u`。主检查目前没有串接 Agent 离线单测与 DSH 哈希，仓库也没有跟踪 GitHub Actions 工作流。[Windows 比较函数](../../k12.ps1#L629) · [Linux 检查入口](../../k12#L418)
5. **课程退役缺少旧库校核。** 内置导入遍历当前清单，两个 `setup` 入口已不再自动导入旧课件，历史样例仍是显式导入和测试的来源。清单移除条目时，导入器不会下架旧库中的同名资源。工坊换章时，当前链接清理还以标题变化为条件，同名换章需要专项回归覆盖。`--content-key` 过滤分支还使用系统默认编码读取清单，本机 Windows 的 cp936 实测无法解码全部 40 份 UTF-8 工坊清单。[互动导入](../../backend/app/modules/interactive/learning_bundle.py#L80) · [互动内容说明](INTERACTIVE_CONTENT.md)
6. **前端有可收敛的未使用声明和调试入口。** 额外开启 TypeScript 的未使用检查后发现 50 项 `TS6133`，其中 42 项在计算机博物馆。比如场景控制器写入了不再读取的状态，场景构造中也有仅用于接收返回值的绑定。Playwright 的 live 配置还发现了工作区里两个本机 `debug-*.spec.ts`，会进入默认测试清单。[博物馆控制器](../../frontend/scene-players/computing-museum/src/core/FocusController.ts#L25) · [Playwright 配置](../../frontend/playwright.config.ts)
7. **Agent 和语音保留了重复或旧入口。** local-agent 的 Ruff 有 25 项，格式检查有 8 个待整理文件。运行和测试使用 `measurement.py`，同一包里的 `prompt_budget.py` 仍留着旧实现，只有后端注释提及它。几个真实验证脚本重复解析私有运行配置并创建登录客户端。另有固定返回语音不可用的早期能力对象，仅有包导出和单测引用，实际朗读走授权路由。[Agent 计量](../../local-agent/app/measurement.py) · [旧预算代码](../../local-agent/app/prompt_budget.py) · [语音能力对象](../../backend/app/modules/voice/capability.py) · [实际合成服务](../../backend/app/modules/voice/service.py)

### P3 可复现性与资产

8. **独立演示和 Runner 的构建证明可补强。** 五个独立 3D 项目都有各自的包清单，均未跟踪 npm 锁文件。两个受跟踪的冒烟脚本使用固定 Windows 输出路径。主平台的 Vite 多入口构建只包含场景清单中的计算机博物馆与知识星系。Runner 的 Dockerfile 与执行器哈希已锁定，但宿主端当前只检查配置的镜像名是否存在。[峡谷冒烟脚本](../../k12-3d-game-gradient-canyon/.tmp-smoke.mjs) · [边界冒烟脚本](../../k12-3d-game-decision-boundary/tests/_smoke.mjs) · [Runner 可用性检查](../../runner/host/runner.py#L358)
9. **媒体体积主要来自教学素材，优化时要按实际引用判断。** Git 审计快照约 152.3 MiB，其中视频目录约 81.5 MiB，`frontend/public` 约 43.9 MiB，按 Git 对象统计的重复媒体文件内容合计只占约 18.5 KiB 的额外工作树空间。Vite 生产构建提示博物馆入口约 633 kB、共享 Three.js 约 639 kB。分别保留离线素材引用清单，使用场景构建结果判断优化收益。

## 清理顺序与验收

| 顺序 | 改动 | 验收 |
| --- | --- | --- |
| 1. 恢复基线 | 用导出器更新 content JSON，再用已锁定的生成器更新 TypeScript。解决已复现的 P1 问题，单独处理后端 Ruff 报错及其相关格式。 | 四份 JSON 与生成类型均一致，内容契约包含知识星系接口。相关回归通过，后端全量、Ruff 和 `k12 check` 能跑到结束。 |
| 2. 巩固自动检查 | 让 Windows 对生成文件逐行按顺序、区分大小写比较，明确换行归一化。把主检查、Agent 测试、资产哈希列为可独立定位失败的验证步骤。收紧真实浏览器用例的发现范围。 | 只换行顺序或大小写的测试样例会报告差异。主项目、Agent 与资产命令均有可复验结果，正式 Playwright 列表排除临时探针。 |
| 3. 收敛活跃代码和历史包 | 对旧课程明确导入、换章和退役规则，清单按 UTF-8 读取，下架走现有版本及发布状态。再移除博物馆内证实无用的声明，统一同一进程内的计量及重复脚本入口。确认没有兼容消费者后再清理旧语音能力对象。 | 隔离库验证旧版到新版、同名换章、管理员改写、重复导入和旧会话回放，Windows 单活动导入可按内容键选中目标。3D 构建与浏览器冒烟通过，保留 Three.js 构造调用副作用。计量继续通过共享黄金向量，保留后端和 Agent 的独立环境。 |
| 4. 收敛仓库边界 | 明确独立 3D 演示的安装、构建和测试入口。将本机调试输出放入排除路径，课程媒体维护清单和校验。核对正式 Runner 使用的实际镜像和锁的关系，再决定是否增加匹配校验。 | 从干净检出复现需要交付的演示，正式课程和两套场景素材仍可打开。独立运行 Runner 真实验证，核对正式评分和实际镜像。 |

历史 Alembic 迁移、存档课程版本、学生会话绑定、固定答案隔离、Runner 沙箱和 Knodo 回退资产都需要保留对应的业务或验证入口。待清理目录先核实所有者、引用和本机恢复用途，再列入单独提交。

## 验证结果

下列检查在 Windows 的当前审计基准上执行。后端使用 fixture 网关及隔离 PostgreSQL 16 库。后续项独立运行，结果不计作 `k12 check` 整体通过。

| 检查 | 结果 |
| --- | --- |
| 主项目 Windows `k12.cmd check` | 隔离库和迁移通过，协议 41 项通过，在 content OpenAPI 同步处停止 |
| 四份 OpenAPI 与 TypeScript | identity、learning、admin 对比通过。content 的旧 TypeScript 与旧 JSON 一致，两者均缺少运行时知识星系接口 |
| 后端 pytest | 702 项通过，15 项跳过，1 项失败。单独复跑重现 `test_picturebook_progress_remains_owner_scoped` 的失败，两套互动课程的 5 项定向用例通过 |
| 后端 Ruff | 13 项 lint 报错，5 个文件未通过格式检查 |
| 前端 Vitest、TypeScript 与 Vite | 65 个测试文件，389 项通过，类型检查及生产构建通过。额外的未使用检查报告 50 项 |
| 本地 Agent pytest | 指定独立 `--basetemp` 后 85 项通过，11 项未选中。默认 Windows 临时目录权限报错 |
| 本地 Agent Ruff | 25 项 lint 报错，8 个文件未通过格式检查 |
| DSH 与 Knodo 静态资产 | DSH 25 个文件通过哈希核验，修订号 `2026-12-01.2`。Knodo 打包资产验证通过 |
| 课程、视频与独立样例 | 素养工坊 40 项生成与目录校验通过，探索工坊 7 项模型测试以 UTF-8 模式通过。两批视频 28 个文件对应 38 条登记，均通过大小和哈希校验。Code Stickman 解释器 54 项、关卡 36 项通过 |
| 文档与脚本 | 304 个本地相对链接和锚点核对通过。通过 Windows 入口及相关 Bash 脚本的静态语法检查 |

Playwright 本次只列出用例。真实模型、业务浏览器、真人语音、Runner 容器执行和既有开发库中的历史课程状态需按各自入口单独验证。

README、Windows 和 Linux 开发指南、互动内容、视频、DSH、契约以及比赛演示和报告已按核查结果更新。
