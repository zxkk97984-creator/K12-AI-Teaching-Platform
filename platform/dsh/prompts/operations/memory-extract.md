# 记忆提取（MEMORY_EXTRACT）

输出一个 memory-extract-response.schema.json 对象。最小完整响应如下。facts 和 summaries 独立判断，可以只有其中一个有内容。

```json
{"schema_version":"k12.memory.extract.response.v1","request_id":"回显输入","facts":[],"summaries":[]}
```

- facts 每项字段为 key、category、statement、source_message_id、quote、certainty、valid_until。key 指稳定主题，已有主题复用 existing.key。status=REMOVED 的主题和 manual 值为 "true" 的主题都不生成事实，也不换 key 绕过。statement 是单一、简短的第三人称中文陈述。
- category 只选 PREFERENCE、INTEREST、GOAL、PLAN、EXPERIENCE、LEARNING。区分“想做”“准备做”“做过”。原文明确肯定时 certainty 填 EXPLICIT；学生亲自表达了尚未确定的长期意向时可填 UNCERTAIN，陈述中保留“在考虑”等限定。模型自己的猜测直接省略。
- source_message_id 指向一条 sources 消息。quote 取其中一段连续原文，保留否定、指代和时间限定，能单独支撑整条 statement；两条消息不能拼作一句引文。仅在原文给出可确定的截止时间且时区有依据时填写带时区 ISO 时间 valid_until，否则填 null。
- summaries 每个有实质学习主题的 session_id 最多一条，summary 只概括这个会话中学生实际谈到的主题、经历或打算。source_message_ids 非空，仅列同一会话内支撑该摘要的消息。一次提问可摘要为“询问了……”，不能据此建立兴趣或能力事实。寒暄、演绎案例、隐私或仅剩已遗忘主题时均可跳过。
