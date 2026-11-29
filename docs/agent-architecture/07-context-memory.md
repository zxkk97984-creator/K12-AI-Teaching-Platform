# 上下文与长期记忆架构（V4）

2026-11-25 落地。本文说明 K12 如何为一轮教学请求组装上下文、如何治理长期记忆，以及这些行为在哪里可以被观测和回退。设计目标是"记得准确、找得到、不串用户、不恢复已遗忘内容"；不追求更多记忆层或更大的上下文。

## 1 五层记忆：逻辑分层，不重复建库

| 层 | 回答的问题 | 实际存储 |
| --- | --- | --- |
| 工作记忆 | 此刻在学什么 | `teaching_lesson_sessions`（阶段、生命周期、课程版本、章节目标）+ `teaching_agent_runs.scene_snapshot`；**每轮派生，不另存** |
| 情景记忆 | 过去说过什么 | `teaching_messages`（原始对话、角色、时间、会话归属），只回放 `SUCCEEDED` 轮次 |
| 语义记忆 | 学生是谁、偏好什么 | `personal_memory_items`（自动条目 + 来源 + 可信度）、`memory_candidates`（规则推导 + 学生确认）、`memory_documents`（手写 + 版本） |
| 学习记忆 | 实际掌握得怎么样 | `learning_evidence_items`、`learning_observations`（定性等级，**不生成掌握度百分比**） |
| 知识记忆 | 教材怎么说 | 章节版本的正文与来源三元组，按 `knowledge_context` 注入；跨章节检索走查询工具 |

工作记忆不做第二份持久化：会话已经拥有阶段、课程版本与目标，运行快照拥有页面状态，另存一份只会产生会过期的副本。

## 2 一轮请求的数据流

```text
run 领取
  -> 投影学习证据 / 派生记忆候选（既有逻辑）
  -> Context Builder：按优先级读五类来源，在字符与 token 预算内裁剪
  -> 写入 context_request_traces（只含统计与来源 ID，状态 BUILT）
  -> 网关调用（本地 DSH 或 Knodo，不改传输契约）
  -> finalize_run（既有事务与租约校验）
  -> 轨迹收敛为 COMPLETED / FAILED / CANCELLED / STALE
```

`Context Builder` 是纯函数（`backend/app/modules/context/builder.py`）：输入是本轮已取到的数据，输出是 `student_input`、各分区统计与决策记录。它不查库、不调模型，因此可以在影子模式下与旧逻辑并行且不改变实际发送内容。

## 3 预算：字符、token、字节是三个限制

| 限制 | 来源 | 默认值 |
| --- | --- | --- |
| 字符 | 冻结契约 `student_input maxLength` | 8000 码点 |
| token | 模型窗口减去预留 | 窗口 65536 − 预留 16372 = 49164，请求预算 `32000` |
| 字节 | 接收端 `local-agent` 的载荷上限 | 后端 200000，接收端 262144 |

**当前学生消息先占位**：`student_input` 内的所有可选块共享同一个 8000 字符额度，消息永远最后渲染且不被改写。分配顺序（也是让位顺序的逆序）：

| 顺序 | 内容 | 规模 | 裁剪方式 |
| --- | --- | --- | --- |
| 1 | 当前学生消息 | 接口已限制 8000 码点 | 永不裁剪 |
| 2 | 教师表达方式 | 固定句式 | 整段丢弃 |
| 3 | 服务端题组结果 / 已公开解析 | 摘要文本 | 从尾部截断并标注 |
| 4 | 最近对话 | 2400（消息级 600/400） | 整段丢弃，先丢最旧的助手消息 |
| 5 | 历史检索片段 | 800 | 整段丢弃 |
| 6 | 页面上下文（不可信） | 结构化快照，最多 4000 字符 | 从尾部截断并标注 |

裁剪从表的末行向前：页面 → 检索 → 历史 → 服务端摘要 → 教师表达方式，当前消息始终保留。可见的"整段丢弃"的块永远不会留下半句话；可截断的块会带 `…（已截断）`。

token 层分两阶段：先按住每个契约字段自身的上限缩限（`knowledge_context ≤ 12000`、`personal_context ≤ 4000`、`evidence ≤ 2000` token），再把整个载荷按 `knowledge → memory → evidence` 逐条删除直到总量合规；仍超限则进入**保底模式**（只保留当前消息与结构化元数据，再验一次双限制），保底仍不通过则以 `CONTEXT_OVER_BUDGET` 明确失败，不调用模型。字段顺序与字符让位是两条独立防线：字符层负责"页面/检索/历史给当前消息让路"，token 层负责"课程与记忆不超过各自上限"。

## 4 序列化口径必须两端一致

接收端在比较载荷前会重新序列化：`len(json.dumps(payload, ensure_ascii=False).encode("utf-8"))`。后端使用完全相同的表达式，判定对象是语义请求体本身。`contracts/context-measurement.v1.json` 固定了字节数与 token 估算的金标用例，后端与 `local-agent` 两侧测试读同一份文件；任一侧修改序列化或估算规则都会让两侧测试同时失败。

渲染层（`local-agent` 的 `render_user_message`）已改为紧凑 JSON：缩进只增加 token，不增加信息。

## 5 情景记忆：最近对话与按需检索

- **最近对话**：`context_history_mode=free` 时仅自由对话回放（12 条；`on` 按新预算 2400 字符、消息级 600/400，`off`/`shadow` 沿用旧的 4000 字符、1200/条）；`all` 时章节课堂也回放（默认 6 条）。查询固定为同会话、同账号、`SUCCEEDED` 轮次，并遵守遗忘截断。
- **按需检索**：仅当学生消息出现指代（"之前/刚才/上次/你讲过/第二种/接着"等规则族）时触发。SQL 预筛（内容二元组 + 概念别名，≤24 词）→ Python 打分（词面、别名、短语、同章节、时间、角色）→ 最低分 `2.0` 且至少一个强信号 → 去重 → 最多 3 条、每条 ≤400 字。命中不足时对同章节（无章节则同会话）最近 50 条做兜底；兜底只是扩大候选窗口，仍要求有词面或别名命中，**允许返回空**，并记录 `NO_HIT_ABOVE_THRESHOLD`。
- **概念别名**：`backend/app/modules/context/data/concept_aliases.v1.json` 维护少量通用同义概念（如 单调性 ↔ 增减性）。它只扩大召回，不提高分值上限，最多扩展 3 个概念。
- 检索结果作为"只读历史片段"渲染，明确不能作为本轮引用来源；权重与阈值均为可配置启发式，附回归夹具 `backend/tests/fixtures/context_retrieval_cases.json`，不宣称当前系数最优。

## 6 记忆治理：状态、可信度、可复核性三轴分离

| 维度 | 取值 | 含义 |
| --- | --- | --- |
| `status` | ACTIVE / CANDIDATE / DISPUTED / REMOVED + 过期 | 当前能否使用 |
| `credibility` | CONFIRMED / STATED / INFERRED / UNKNOWN / BUSINESS | 这句话怎么来的 |
| `provenance_state` | VERIFIED / SOURCE_DELETED / UNKNOWN | 原始用户消息现在还能不能复核 |

可信度不来自状态：`manual=true` 是 CONFIRMED；`statement_basis=EXPLICIT` 是 STATED；`INFERRED` 只用于模型不确定的推断与规则候选；历史数据无法确认时是 UNKNOWN。`BUSINESS` 用于学习证据类记录（如真实答题），不会出现在语义记忆条目上。`provenance_state` 只由 `sources[].deleted` 派生，不额外查库。

注入规则：UNKNOWN 与 SOURCE_DELETED 的条目仍可使用，但会在摘要前加上数据标记（"来源未确认，仅作参考" / "来源会话已删除"），且**永远不会进入 `evidence` 的 CONFIRMED_MEMORY**；`REMOVED`、过期或关闭召回时不注入。两个开关 `memory_inject_unknown_basis`、`memory_inject_source_deleted` 可整体停止注入，而不改动已存状态。

生成式会话摘要是独立通道：只做历史导航（`source=SESSION_SUMMARY`，带导航前缀），不进入证据、不回流抽取，也不能把推断升级为事实。

**历史回填**：迁移 `0047` 只为六项条件全部满足的旧记录标记 `EXPLICIT`——来源消息存在、同账号、`role=USER`、会话同账号、`deleted` 不为真、且没有 `EDIT` 事件；其余一律 `UNKNOWN`，不按 `ACTIVE` 推测来源。回填只处理 `UNKNOWN` 行且用 `jsonb_typeof`/正则保护，可安全重复执行。

**记忆地图**：`GET /api/v1/growth/personal-memory/map` 返回五层计数、可信度分布与可推导关联（语义条目 → 来源消息；学习证据 → 知识点目标），`/growth` 页面在记忆列表下方展示这张卡片。它只解释"信息在哪、来源多可信"，不显示百分比、不给掌握度打分，也不渲染条目原文。

## 7 可观测性：Context Trace 与 Inspector

每次教学运行在派发前写入 `context_request_traces`：预算、分区统计（条数、字符、估算 token、是否截断、来源 ID）、决策（构建模式、历史模式、是否触发检索、召回条数、丢弃数）与实际用量（provider 返回的 token）。表结构里**没有任何可以存原话、Prompt 或回复的列**——这是隐私约束，不是疏忽。

- 学生接口 `GET /api/v1/agent-runs/{run_id}/context` 供兼容读取本人运行记录。界面上的诊断统计由管理员的上下文追踪入口呈现。
- 管理员：`GET /api/v1/admin/ai/context-traces`，返回最近轨迹、覆盖率（运行 vs 轨迹 vs 缺失）与构建耗时 P50/P95，不含学生身份。
- `BUILT` 超过 15 分钟且运行已结束、租约已过期或根本没有租约时，清扫器标记 `STALE`；运行中且租约有效的任务不会被误判。清理由 worker 每约 30 轮执行一次（`maintain_context_traces`），按 30 天保留裁剪旧记录；失败只记日志，不影响教学。运行结束时轨迹按 finalize 结果映射为 `COMPLETED / CANCELLED / FAILED / STALE`，不会把租约竞争导致的 STALE 记成普通失败。`CONTEXT_TRACE_ENABLED=false` 时既不写也不清扫。

## 8 开关与放量顺序

| 配置 | 取值 | 作用 |
| --- | --- | --- |
| `CONTEXT_BUILDER_MODE` | `off` / `shadow`（默认）/ `on` | off 走 V4 之前的装配（旧顺序、旧历史窗口），不构建包也不写轨迹；shadow 照旧发送旧装配结果，同时构建新包并记录轨迹；on 发送新包 |
| `CONTEXT_HISTORY_MODE` | `off` / `free`（默认）/ `all` | 是否回放最近对话，`all` 让章节课堂也连续（仅新包/on 生效；off/shadow 仍是旧规则：只有自由对话） |
| `CONTEXT_EPISODIC_MODE` | `off`（默认）/ `on` | 是否允许按需检索历史（仅新包/on 生效） |

`off` 与 `shadow` 的历史窗口沿用旧参数（12 条消息、每条 1200 字符、共 4000 字符）；`on` 使用新参数（12 条、每条 600/400 字符、共 2400 字符）。唯一在所有模式生效的修复是"当前学生消息永不被截断"：旧实现的 `[:8000]` 会切掉消息尾部，新装配改为丢弃整段可选块。轨迹的 STALE 清扫与 30 天保留由 worker 每约 30 轮维护一次；`CONTEXT_TRACE_ENABLED=false` 时完全不写轨迹，管理端的覆盖率也不会把它误算成缺失。

放量顺序：影子观察 → 自由对话 `on` → 章节课堂 `all` → 检索 `on` → 全场景 `on`。回退只需把 `CONTEXT_BUILDER_MODE` 设为 `off`。

## 9 已知限制与非目标

- 检索是词法加概念别名的轻量方案，不是 BM25 或向量检索；没有 pgvector，也没有引入 embeddings。兜底扫描只扩大候选窗口，**不会**做零词面重叠的语义召回，允许返回空。
- 语义记忆与教材知识点的关联尚未建立：抽取契约不输出知识点，需要另行修改 `MEMORY_EXTRACT` 契约。
- 每轮必有轨迹不是硬保证：trace 写入失败只记录日志并体现在覆盖率上；严格保证需要事务性 Outbox。
- 三个新增读取接口在 OpenAPI 中是宽松对象（统计字段随迭代增加），前端保留薄 DTO；接口路径与结构已在生成链中同步，但字段级契约尚未收紧。
- CodeLab 代码反馈仍使用自己的请求构造；轨迹表已预留 `subject_kind/subject_id` 语义，但本期未接入。
- 不默认开启生成式滚动摘要，不生成任何掌握度百分比或数值 confidence。

## 10 验证入口

| 关注点 | 测试 |
| --- | --- |
| 字符分配、消息零损失 | `backend/tests/test_context_budget.py` |
| 跨服务序列化与估算一致 | `backend/tests/test_context_serialization.py`、`local-agent/tests/test_payload_measurement.py` |
| 系统提示词预留足够 | `local-agent/tests/test_prompt_budget.py` |
| 影子/正式/关闭与轨迹 | `backend/tests/test_context_trace.py`（含 shadow 发送旧装配、on 发送新包、STALE 映射与维护清扫） |
| 课堂连续性与跨会话检索 | `backend/tests/test_context_history.py` |
| Inspector 权限与隐私 | `backend/tests/test_context_trace_api.py`、`frontend/src/e2e/context-inspector.spec.ts` |
| 可信度、回填与记忆地图 | `backend/tests/test_memory_layers.py`（含回填幂等、非法 JSON、大小写 deleted）、`frontend/src/features/growth/MemoryLayers.test.tsx` |
| 浏览器内观测面板 | `frontend/src/e2e/context-inspector.spec.ts` |
