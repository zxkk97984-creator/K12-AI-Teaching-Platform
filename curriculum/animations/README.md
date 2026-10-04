# 受控模板动画定义（兼容入口）

本目录是**受控模板动画定义的主源**：固定模板 ID、受限参数 schema、章节/知识点绑定与发布状态。
学生端只拿到后端过滤后的定义与参数规范；**步骤由前端纯函数生成**，定义文件里**没有任何可执行代码**。

规则：

1. 只允许两种模板：`SORT_STEPS`（冒泡排序）与 `BINARY_SEARCH`（二分查找）。未知模板一律被后端丢弃（fail-closed）。
2. Teacher 只能**选择已登记 ID**，或提交**通过 schema 校验的参数**；非法 ID、未知参数键、超长数组、越界数值都被拒绝。
3. `publication_status != PUBLISHED` 且非显式合成夹具的定义不会出现在学生端；合成夹具（`is_test_fixture=true`）只在开发/测试 profile 可见，且界面必须标注「测试内容，未作人工教学审校」。示例 `anim-sort-bubble-fixture-v1` 和 `anim-binary-search-fixture-junior-v1` 绑定合成章节，只用于对应模板控制器测试，不代表正式审校动画。
4. 定义绑定的章节是真实存在的课程章节；章节自身不可见（未发布/撤回/跨学段）时，动画也不会被提供（复用内容权限真相）。
5. 这里不是「模型生成动画」：模型只能选 ID 或填参数，不能提供代码、外链或任意 HTML。

当前 `/animations` 默认展示互动资源中的 `LESSON` 和同学段可用视频；本目录的模板控制器保留在 `/animations?legacy=1` 及 `/animations/:animationId`。离线 HTML/ZIP 的维护源为 `curriculum/interactive/` 与 `k12-autoplay-examples-v1/`，不能把两类动画目录混为一套实现。
