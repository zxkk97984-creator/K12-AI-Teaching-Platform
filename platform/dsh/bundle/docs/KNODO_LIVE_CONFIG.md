# Knodo 线上配置只读快照

- 核对时间：2026-11-24 00:10–00:25（Asia/Shanghai）
- 方式：在 DSH 浏览器中登录 `knodo.vip`，只读浏览工作空间与空间设置；**未保存、未发布、未删除、未修改任何配置**。
- 组织：中国移动杯·2026 年第二届浙江省大学生人工智能竞赛--揭榜挂帅赛题 2

## 工作空间与 AI 成员

### 霜铃课堂教师（教师空间）

- 工作空间 ID：`cmu93gg8q00xia0ns0cm1ugq8`
- Slug：`sl-classroom-poc-UFB71N`
- 可见性：Private（仅成员可见）
- 成员：1 人；AI 成员：4 个，全部「已发布」、来源「本空间」

| AI 成员 | 平台描述 |
|---|---|
| 个人记忆整理助手 | 供 K12 平台后台提炼用户主动表达的长期偏好、兴趣、目标和计划；只返回结构化候选结果，不负责教学。 |
| 霜铃·高中教师 | 面向高中阶段，强调概念之间的联系、推导过程和规范表达。 |
| 霜铃·初中教师 | 面向初中阶段，先讲清概念，再逐步引导推理和练习。 |
| 霜铃·小学教师 | 面向小学阶段，使用直观、具体、鼓励式讲解；小学低、高年级都适用。 |

### 霜铃教研制作（教研空间）

- 工作空间 ID：`cmu93fuj000x5a0nsgzvf1iq7`
- Slug：`sl-design-studio-_bEOEl`
- 可见性：Private（仅会员可见）
- 成员：1 人；AI 成员：1 个，已发布

| AI 成员 | 平台描述 |
|---|---|
| 霜铃·教研助手 | （未填写介绍） |

### 其他空间

- `k12-a5-native-20261002-a`：1 个 Bot（管理员，约 2 个月前更新）
- `k12-a5-native-20261002-b`：1 个 Bot（管理员，约 2 个月前更新）

## AI 模型与记忆

两个业务空间一致：

- AgentOS：`Claude Code`
- 当前模型：`kimi-k2.7`
- 记忆系统：组织默认「智能选择记忆系统」
- Knodo 记忆插件：**禁用**
- Claude 记忆（旧版）：**禁用**
- 启用记忆系统：**禁用**
- 提示：「当前未启用记忆，模型配置会在启用后生效」

结论：线上两个空间当前都没有启用远端长期记忆；本地镜像也没有自动写入记忆。

## 插件与技能

### 教师空间

| Plugin | Skill | Agent | Command |
|---|---|---|---|
| `k12-teaching-core` | 1 | 0 | 0 |
| `pagecraft` | 4 | 0 | 6 |
| `wecom-robot` | 1 | 0 | 0 |
| `browser` | 1 | 0 | 0 |
| `dingtalk-robot` | 1 | 0 | 0 |
| `sc`（Super Claude） | 1 | 20 | 30 |
| `javis` | 18 | 0 | 0 |

- 教师空间中**没有** `knodo-mem` 插件绑定，与记忆禁用一致。
- 小学教师「关联技能」：未绑定个人 Plugin；使用空间 Plugin 合并。

### 教研空间

| Plugin | Skill | Agent | Command |
|---|---|---|---|
| `k12-content-author` | 1 | 0 | 0 |
| `k12-assessment-author` | 1 | 0 | 0 |
| `pagecraft` | 4 | 0 | 6 |
| `wecom-robot` | 1 | 0 | 0 |
| `browser` | 1 | 0 | 0 |
| `dingtalk-robot` | 1 | 0 | 0 |
| `sc`（Super Claude） | 1 | 20 | 30 |
| `javis` | 18 | 0 | 0 |

- 霜铃·教研助手「关联技能」：绑定 `k12-content-author` v1.0.0 与 `k12-assessment-author` v1.0.0（均启用，2026/09/20 绑定），页面提示「2 个 Plugin 同一 Plugin 自动去重」。

## 共享知识库

- 教师空间：暂无共享知识库引用。
- 教研空间：暂无共享知识库引用。

## 本地运行配置（来自 `~/.config/k12/runtime.env`，未打印密钥）

| 变量 | 值 |
|---|---|
| `GATEWAY_MODE` | `knodo` |
| `KNODO_BASE_URL` | `https://knodo.vip` |
| `KNODO_TUTOR_BOT_ID` | 空（以 `/admin/ai` 注册表为准） |
| `KNODO_TUTOR_WORKSPACE_ID` | 空（以 `/admin/ai` 注册表为准） |
| `KNODO_DESIGNER_BOT_ID` | `23caf7d4-d416-45f8-b1d1-6086b59a1ae5` |
| `KNODO_DESIGNER_WORKSPACE_ID` | `cmu93fuj000x5a0nsgzvf1iq7` |
| `KNODO_MAX_REQUESTS` | `0`（本地不限次数） |
| `GATEWAY_TIMEOUT_SECONDS` | `120` |
| `KNODO_STREAM_TIMEOUT_SECONDS` | `300` |
| `TEACHING_AUTORUN` / `AUTHORING_AUTORUN` | `true` / `true` |

> `KNODO_PAT` 只存在于本机运行配置，未读取、未打印、未写入任何文件。

## 2026-11-19 已核验的 Bot ID（以 `/admin/ai` 当前注册表为准）

| 角色 | Bot ID |
|---|---|
| 小学教师 | `79fcc601-d52d-4acb-a67c-3bf36797f1e0` |
| 初中教师 | `27a5b661-cc39-487b-84e7-5af8863ec871` |
| 高中教师 | `bab929ec-da07-44d7-a3d3-517f51fca42a` |
| 个人记忆整理助手 | `2264560e-9ae3-497d-83e3-76473673f754` |
| 教研助手 | `23caf7d4-d416-45f8-b1d1-6086b59a1ae5` |

本次 UI 只读浏览没有显示 Bot ID；上表来自此前网关 API 实测记录，使用前应重新 probe 或在 `/admin/ai` 核对。

## 本次只读浏览的边界

- 没有点击保存、创建、删除、发布、绑定/解绑、切换开关。
- 打开「编辑 AI 助手」只为读取人设与关联技能；关闭时页面出现过「创建 AI 助手」表单（平台 UI 行为），均点击「取消」退出，未提交，随后确认 AI 成员数量未变化（教师 4 个、教研 1 个）。
- 平台提示「当前分支：master」、公网模式等属于浏览状态，未做切换。

## 本地镜像对应

| 线上 | 本地预设 |
|---|---|
| 霜铃·小学教师 | `knodo-primary` |
| 霜铃·初中教师 | `knodo-junior` |
| 霜铃·高中教师 | `knodo-senior` |
| 霜铃·教研助手 | `knodo-designer` |
| 个人记忆整理助手 | `knodo-memory` |
| （无） | `knodo-ops`（本地新增运维助手） |
