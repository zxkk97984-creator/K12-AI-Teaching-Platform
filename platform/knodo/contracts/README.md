# Knodo 版本化契约副本

这里只保存根目录 `contracts` 的本地语义 schema 发布副本，与三位教师、Designer、记忆助手和 Skill 对齐。教学／教研契约保留 `1.0.0` 版本，记忆使用独立的 `k12.memory.extract.*.v1`。它们不是 Knodo 官方 HTTP 请求／响应定义。

实际 HTTP 适配在 `backend/app/integrations/knodo`；记忆提取入口在 `backend/app/modules/ai/extraction.py`，均包装成官方 Bot Chat 请求。校验器核对协议副本和 SHA，不根据未知字段猜接口。Knodo 官方接口与历史 wire 证据说明见 [Simple API](../../../docs/integrations/knodo/SIMPLE_API_SUMMARY.md)。


教学查询轮次另由 `teaching-turn-response.schema.json`（`k12.teaching.turn.v1`）约束，最终回复仍用 `teaching-response.schema.json`。学生题组上限 20，模型单次出题最多 5；完整运行口径与四份 OpenAPI 说明见[根契约说明](../../../contracts/README.md)。本目录副本不作为学生身份、HTTP 权限或运行配置的另一个来源。
