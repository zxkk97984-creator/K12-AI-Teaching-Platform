"""Render the K12 architecture diagrams (PNG) with matplotlib.

Run:  python docs/agent-architecture/diagrams/make_diagrams.py
"""

from __future__ import annotations

import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "DengXian"]
plt.rcParams["axes.unicode_minus"] = False

W, H = 160, 90
BG = "#F6F7F9"
INK = "#111827"
MUT = "#5B6474"
LINE = "#94A3B8"

C_BLUE = ("#E9F1FF", "#2563EB", "#1E3A8A")
C_TEAL = ("#E6F7F1", "#0F766E", "#134E4A")
C_AMBER = ("#FFF4D6", "#B45309", "#78350F")
C_VIOLET = ("#F1EBFF", "#6D28D9", "#4C1D95")
C_ROSE = ("#FFE8EC", "#BE123C", "#881337")
C_SLATE = ("#EEF2F7", "#475569", "#1E293B")
C_GREEN = ("#E7F8EC", "#15803D", "#14532D")
C_GRAY = ("#F3F4F6", "#9CA3AF", "#4B5563")


def canvas():
    fig = plt.figure(figsize=(16, 9), dpi=180)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, W)
    ax.set_ylim(0, H)
    ax.axis("off")
    ax.add_patch(plt.Rectangle((0, 0), W, H, fc=BG, ec="none", zorder=0))
    return fig, ax


def title(ax, main: str, sub: str | None = None):
    ax.text(W / 2, 88.4, main, ha="center", va="center", fontsize=20.5, fontweight="bold", color=INK)
    if sub:
        ax.text(W / 2, 85.4, sub, ha="center", va="center", fontsize=10.2, color=MUT)


def box(
    ax,
    x,
    y,
    w,
    h,
    title_text=None,
    body=(),
    colors=C_SLATE,
    ts=10.6,
    bs=8.5,
    dashed=False,
    shadow=True,
    r=1.2,
    lw=1.15,
    tc=None,
    bc=MUT,
    align="center",
):
    fc, ec, default_tc = colors
    tc = tc or default_tc
    if shadow:
        ax.add_patch(
            FancyBboxPatch(
                (x + 0.35, y - 0.35),
                w,
                h,
                boxstyle=f"round,pad=0,rounding_size={r}",
                fc="#0F172A",
                ec="none",
                alpha=0.07,
                zorder=1,
            )
        )
    ax.add_patch(
        FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle=f"round,pad=0,rounding_size={r}",
            fc=fc,
            ec=ec,
            lw=lw,
            zorder=2,
            linestyle=(0, (4, 2)) if dashed else "-",
        )
    )
    if title_text and body:
        ax.text(x + w / 2, y + h - 2.35, title_text, ha="center", va="center", fontsize=ts,
                fontweight="bold", color=tc, zorder=3)
        top = y + h - 4.7
        step = min(3.15, (h - 4.9) / max(len(body), 1))
        for index, line in enumerate(body):
            ax.text(x + w / 2, top - index * step, line, ha="center", va="center",
                    fontsize=bs, color=bc, zorder=3)
    elif title_text:
        ax.text(x + w / 2, y + h / 2, title_text, ha="center", va="center", fontsize=ts,
                fontweight="bold", color=tc, zorder=3, linespacing=1.3)


def panel(ax, x, y, w, h, label, fc="#FFFFFF", ec="#E2E8F0", lw=1.0):
    ax.add_patch(
        FancyBboxPatch(
            (x, y), w, h, boxstyle="round,pad=0,rounding_size=1.6",
            fc=fc, ec=ec, lw=lw, zorder=0.7,
        )
    )
    ax.text(x + 2.0, y + h - 2.2, label, ha="left", va="center", fontsize=11.4,
            fontweight="bold", color="#374151", zorder=0.8)


def arrow(ax, p, q, color="#475569", lw=1.35, ls="-", rad=0.0, label=None, fs=8.2,
          lpos=0.5, lo=(0, 0), head=12):
    ax.add_patch(
        FancyArrowPatch(
            p, q, arrowstyle="-|>", mutation_scale=head, color=color, lw=lw,
            linestyle=ls, connectionstyle=f"arc3,rad={rad}", zorder=4,
            shrinkA=0, shrinkB=0,
        )
    )
    if label:
        mx = p[0] + (q[0] - p[0]) * lpos + lo[0]
        my = p[1] + (q[1] - p[1]) * lpos + lo[1]
        ax.text(mx, my, label, ha="center", va="center", fontsize=fs, color="#334155",
                zorder=5, bbox=dict(boxstyle="round,pad=0.22", fc="white", ec="none", alpha=0.92))


def badge(ax, x, y, text, color="#0F766E", fs=8.0):
    ax.text(x, y, text, ha="left", va="center", fontsize=fs, color=color,
            bbox=dict(boxstyle="round,pad=0.25", fc="#FFFFFF", ec=color, lw=0.6, alpha=0.95),
            zorder=6)


# --------------------------------------------------------------------------- #
# Figure 1 - layered architecture
# --------------------------------------------------------------------------- #
def fig_layers():
    fig, ax = canvas()
    title(
        ax,
        "霜铃 K12 · 总体分层架构（GATEWAY_MODE=local）",
        "浏览器 → FastAPI → 领域/编排 → AI 接入 → local-agent → DSH Runtime → 模型；右侧为数据与资产边界",
    )

    # layer panels
    panel(ax, 3, 69, 123, 13, "表现层 · React SPA（15173）", fc="#F8FBFF", ec="#BFDBFE")
    panel(ax, 3, 54, 123, 13, "接口层 · FastAPI（18081）", fc="#F7FDFB", ec="#99F6E4")
    panel(ax, 3, 39, 123, 13, "领域与编排层 · 短事务 + 租约 + 幂等", fc="#FFFCF3", ec="#FCD34D")
    panel(ax, 3, 24, 123, 13, "AI 接入层 · 唯一模型后端入口", fc="#FAF7FF", ec="#C4B5FD")
    panel(ax, 3, 6.5, 123, 16.2, "Agent 执行层 · 本机执行面（API 不 import DSH SDK）", fc="#FFF7F8", ec="#FDA4AF")

    # L1
    x1 = [6, 35.5, 65, 94.5]
    w1 = 27.5
    t1 = [
        ("页面与路由", ["main.tsx 页面分发", "登录 / 工作台 / 阅读"]),
        ("对话与桌宠", ["SSE 订阅 · 状态卡", "上下文快照"]),
        ("练习 / 代码 / 成长", ["作答 · 判题 · 反馈", "记忆与推荐"]),
        ("管理端", ["/admin/ai 注册表", "资源 / 课程包"]),
    ]
    for x, (t, b) in zip(x1, t1):
        box(ax, x, 70.6, w1, 8.4, t, b, C_BLUE, ts=10.4, bs=8.2)

    # L2
    x2 = [6, 25.6, 45.2, 64.8, 84.4, 104]
    w2 = 18.0
    t2 = [
        ("身份 / CSRF", ["会话 · 归属"]),
        ("teaching", ["对话 / 课时"]),
        ("assessment", ["出题 / 作答"]),
        ("codelab", ["代码 / 反馈"]),
        ("memory / growth", ["记忆 / 推荐"]),
        ("admin AI", ["注册表 / 探针"]),
    ]
    for x, (t, b) in zip(x2, t2):
        box(ax, x, 55.6, w2, 8.4, t, b, C_TEAL, ts=9.9, bs=7.9)

    # L3
    t3 = [
        ("教学 run 服务", ["租约 / 幂等"]),
        ("出题编排", ["批次 ≤ 5"]),
        ("课程包编排", ["fixture 专用"]),
        ("CodeLab 反馈", ["快照 / 校验"]),
        ("记忆整理", ["worker 队列"]),
        ("推荐 / 证据", ["本地规则"]),
    ]
    for x, (t, b) in zip(x2, t3):
        box(ax, x, 40.6, w2, 8.4, t, b, C_AMBER, ts=9.9, bs=7.9)

    # L4
    x4 = [6, 30, 54, 78, 102]
    w4 = 22.2
    t4 = [
        ("AI 注册表", ["agents / routes", "revision"]),
        ("AgentGateway", ["4 个固定操作", "Schema / 预算"]),
        ("LocalAgentClient", ["HTTP v1", "取消 / 状态"]),
        ("MEMORY_EXTRACT", ["独立客户端", "记忆整理"]),
        ("契约校验", ["JSON Schema", "业务语义"]),
    ]
    for x, (t, b) in zip(x4, t4):
        box(ax, x, 25.6, w4, 8.4, t, b, C_VIOLET, ts=9.9, bs=7.8)

    # L5
    t5 = [
        ("local-agent 服务", ["18082 · Bearer", "准入 / 并发槽"]),
        ("幂等账本 / 子进程", ["SQLite · 摘要", "每次调用一个"]),
        ("Worker 子进程", ["python -m app.worker", "独立 cwd / 超时"]),
        ("DSH SDK + Profile", ["k12-student 零工具", "role patch 覆盖"]),
        ("opencode-go", ["deepseek-v4.1-flash", "唯一模型路由"]),
    ]
    for x, (t, b) in zip(x4, t5):
        box(ax, x, 7.6, w4, 10.8, t, b, C_ROSE, ts=9.9, bs=7.8)

    # vertical flow arrows
    arrow(ax, (40, 69), (40, 66.9), label="HTTP /api/v1 · Cookie + CSRF", fs=8.0, lo=(0, 0.2))
    arrow(ax, (110, 66.9), (110, 69), label="SSE 状态", fs=8.0, lo=(0, -0.2), rad=0.0)
    arrow(ax, (30, 54), (30, 51.9), label="service 调用", fs=8.0)
    arrow(ax, (50, 39), (50, 36.9), label="TargetSpec + 冻结请求", fs=8.0)
    arrow(ax, (70, 24), (70, 22.6), label="k12.agent.invoke.v1（HTTP / 回环）", fs=8.0)

    # L5 internal arrows
    for x in (28.2, 52.2, 76.2, 100.2):
        arrow(ax, (x + 0.1, 14.4), (x + 1.7, 14.4), color="#9F1239", lw=1.2, head=10)

    # right rail
    box(ax, 129.5, 54, 27.5, 28, "PostgreSQL 16",
        ["业务事实源", "会话 / run / job /", "题稿 / 记忆 / 课程", "55433 · 55434"], C_SLATE, ts=10.6, bs=8.2)
    box(ax, 129.5, 39, 27.5, 12, "contracts/",
        ["冻结语义契约", "5 个操作 × Schema"], C_SLATE, ts=10.4, bs=8.0)
    box(ax, 129.5, 24, 27.5, 12, "platform/dsh/",
        ["manifest · prompts", "runtime-profile"], C_SLATE, ts=10.4, bs=8.0)
    box(ax, 129.5, 9, 27.5, 12, "curriculum / knodo",
        ["课程 · 教材", "历史资产（只读）"], C_SLATE, ts=10.4, bs=8.0)
    box(ax, 129.5, 1.5, 27.5, 5.2, "Docker runner", ["代码沙箱"], C_GRAY, ts=9.2, bs=7.6)

    arrow(ax, (126, 60), (129.5, 60), label="读写/租约", fs=7.8, lo=(0, 1.6))
    arrow(ax, (126, 45), (129.5, 45), label="Schema", fs=7.8, lo=(0, 1.4))
    arrow(ax, (126, 30), (129.5, 30), label="资产", fs=7.8, lo=(0, 1.4))
    arrow(ax, (126, 15), (129.5, 15), label="内容", fs=7.8, lo=(0, 1.4))

    # footer
    ax.add_patch(FancyBboxPatch((3, 1.2), 123, 4.2, boxstyle="round,pad=0,rounding_size=1.2",
                                fc="#F9FAFB", ec="#CBD5E1", lw=1.0, linestyle=(0, (4, 2)), zorder=1.5))
    ax.text(64.5, 3.3, "Knodo 远端：仅作回退参考。local 模式不构造 Knodo 传输；误指向 KNODO 的路由 fail-closed",
            ha="center", va="center", fontsize=8.8, color="#64748B", zorder=2)

    fig.savefig("docs/agent-architecture/diagrams/01-architecture-layers.png", dpi=180,
                facecolor=BG, bbox_inches=None)
    plt.close(fig)


# --------------------------------------------------------------------------- #
# Figure 2 - teaching turn sequence
# --------------------------------------------------------------------------- #
def fig_sequence():
    fig, ax = canvas()
    title(ax, "一次教学回合 · 端到端调用时序",
          "以自由对话 / 章节提问的 TEACH_TURN 为例；实线为请求，虚线为响应或通知")

    bounds = [0, 22, 42, 60, 82, 103, 127, 146, 160]
    names = ["浏览器", "FastAPI", "PostgreSQL", "teaching_worker", "AgentGateway", "local-agent",
             "DSH Runtime", "模型 / Provider"]
    colors = [C_BLUE, C_TEAL, C_SLATE, C_AMBER, C_VIOLET, C_ROSE, C_ROSE, C_GREEN]
    centers = []
    for i, name in enumerate(names):
        x0, x1 = bounds[i], bounds[i + 1]
        cx = (x0 + x1) / 2
        centers.append(cx)
        box(ax, x0 + 1.0, 78.0, x1 - x0 - 2.0, 5.4, name, colors=colors[i], ts=9.8)
        ax.plot([cx, cx], [77.8, 7.2], color="#CBD5E1", lw=1.0, ls=(0, (4, 3)), zorder=1)

    y = 74.2
    step = 4.25

    arrow(ax, (centers[0], y), (centers[1], y), label="① POST /messages → 202 受理", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[1], y), (centers[2], y), label="② create_turn：用户消息 + AgentRun(QUEUED)", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[1], y), (centers[3], y), label="③ schedule_run / worker 轮询（异步）", fs=8.1, lo=(0, 1.5), ls=(0, (3, 2)))
    y -= step
    arrow(ax, (centers[3], y), (centers[2], y), label="④ acquire_lease（QUEUED → RUNNING）", fs=8.1, lo=(0, 1.5))
    y -= step
    box(ax, centers[3] - 9.5, y - 1.5, 19.0, 3.2, "⑤ 组装请求：上下文 / 记忆 / 场景 / 策略",
        colors=("#FFFFFF", "#F59E0B", "#92400E"), ts=8.2, dashed=True, shadow=False)
    y -= step
    arrow(ax, (centers[3], y), (centers[4], y), label="⑥ invoke(TEACH_TURN, request, target)", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[4], y), (centers[5], y), label="⑦ POST /v1/invocations", fs=8.1, lo=(0, 1.5))
    y -= step
    box(ax, centers[5] - 9.8, y - 1.5, 19.6, 3.2, "⑧ 鉴权 / 账本 / 并发槽 / 子进程",
        colors=("#FFFFFF", "#FB7185", "#9F1239"), ts=8.2, dashed=True, shadow=False)
    y -= step
    arrow(ax, (centers[5], y), (centers[6], y), label="⑨ DeepSeekHarness.run(role patch)", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[6], y), (centers[7], y), label="⑩ 推理请求", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[7], y), (centers[5], y), label="⑪ 最终 JSON（返回）", fs=8.1, lo=(0, 1.5), ls=(0, (4, 2)), color="#64748B")
    y -= step
    arrow(ax, (centers[5], y), (centers[4], y), label="⑫ k12.agent.result.v1", fs=8.1, lo=(0, 1.5), ls=(0, (4, 2)), color="#64748B")
    y -= step
    arrow(ax, (centers[4], y), (centers[3], y), label="⑬ GatewayResult（Schema / 预算）", fs=8.1, lo=(0, 1.5), ls=(0, (4, 2)), color="#64748B")
    y -= step
    arrow(ax, (centers[3], y), (centers[2], y), label="⑭ finalize_run：卡片 + SUCCEEDED", fs=8.1, lo=(0, 1.5))
    y -= step
    arrow(ax, (centers[2], y), (centers[0], y), label="⑮ SSE update / done（浏览器读状态）", fs=8.1, lo=(0, 1.5), ls=(0, (4, 2)), color="#64748B")
    y -= step
    arrow(ax, (centers[3], y), (centers[2], y), label="⑯ enqueue 记忆任务（异步，不阻塞回复）", fs=8.1, lo=(0, 1.5), ls=(0, (3, 2)))

    ax.text(80, 3.0,
            "关键点：模型只被调用一次（查询回合最多两次）；⑬ 网关与 ⑭ 业务层各校验一次；迟到结果由租约判 STALE，不覆盖新状态",
            ha="center", va="center", fontsize=8.8, color="#475569")

    fig.savefig("docs/agent-architecture/diagrams/02-teaching-turn-sequence.png", dpi=180, facecolor=BG)
    plt.close(fig)


# --------------------------------------------------------------------------- #
# Figure 3 - agents / operations / workflows
# --------------------------------------------------------------------------- #
def fig_relations():
    fig, ax = canvas()
    title(ax, "工作流 × 操作 × Agent 的关系",
          "K12 代码负责编排；Agent 只执行单次操作；唯一回环是 TEACH_TURN 的 lookup_request")

    ax.text(25.5, 83.4, "工作流（K12 代码编排）", ha="center", va="center", fontsize=11.4,
            fontweight="bold", color="#92400E")
    ax.text(79, 83.4, "网关 / 编排层", ha="center", va="center", fontsize=11.4,
            fontweight="bold", color="#5B21B6")
    ax.text(134.5, 83.4, "Agent 执行层（DSH）", ha="center", va="center", fontsize=11.4,
            fontweight="bold", color="#9F1239")

    flows = [
        ("1  教学回合", "teaching_worker", "TEACH_TURN"),
        ("2  课堂事件 / 主动开场", "phase + start_event_run", "TEACH_TURN"),
        ("3  查询回合（PLAN → FINAL）", "lookup/rounds", "TEACH_TURN ×2"),
        ("4  出题（学生 / 管理端）", "assessment + batches", "QUIZ_DRAFT"),
        ("5  CodeLab AI 反馈", "codelab/router", "CODE_FEEDBACK"),
        ("6  课程包草稿", "authoring_worker", "LESSON_PACKAGE（仅 fixture）"),
        ("7  自动记忆整理", "memory_worker", "MEMORY_EXTRACT"),
    ]
    ys = [73.6, 63.8, 54.0, 44.2, 34.4, 24.6, 14.8]
    for (name, sub, op), yy in zip(flows, ys):
        box(ax, 3, yy, 45, 8.0, name, [sub, op], C_AMBER, ts=10.0, bs=8.0)

    # center
    box(ax, 54, 70, 50, 9.2, "K12 编排器",
        ["短事务 · 租约 · 幂等键 · 校验 · 落库"], C_SLATE, ts=10.4, bs=8.3)
    box(ax, 54, 52, 50, 12.5, "AI 注册表",
        ["operation + stage → agent_id", "provider = LOCAL / KNODO", "revision / signature"], C_VIOLET, ts=10.2, bs=8.2)
    box(ax, 54, 33, 50, 15.5, "AgentGateway（4 个固定操作）",
        ["TEACH_TURN / CODE_FEEDBACK", "QUIZ_DRAFT / LESSON_PACKAGE_DRAFT", "请求/响应 Schema · 字节预算"], C_VIOLET, ts=10.2, bs=8.2)
    box(ax, 54, 21, 50, 8.6, "受限只读查询工具",
        ["COURSE_SEARCH / WRONG_QUESTIONS / LEARNING_PROGRESS"], C_TEAL, ts=9.6, bs=7.6)
    box(ax, 54, 7.2, 50, 9.4, "MEMORY_EXTRACT 客户端",
        ["独立于 AgentGateway 的直连链路"], C_TEAL, ts=9.8, bs=8.0)

    # agents
    agents = [
        ("tutor-primary", "小学教师 · PRIMARY_LOWER/UPPER", "TEACH_TURN / CODE_FEEDBACK"),
        ("tutor-junior", "初中教师 · JUNIOR", "TEACH_TURN / CODE_FEEDBACK"),
        ("tutor-senior", "高中教师 · SENIOR", "TEACH_TURN / CODE_FEEDBACK"),
        ("tutor-designer", "教研助手 · *", "QUIZ_DRAFT / LESSON_PACKAGE"),
        ("memory-curator", "记忆整理 · *", "MEMORY_EXTRACT"),
    ]
    ays = [70.0, 57.2, 44.4, 31.6, 15.0]
    for (name, sub, op), yy in zip(agents, ays):
        box(ax, 112, yy, 45, 11.2, name, [sub, op], C_ROSE, ts=10.0, bs=7.9)

    # orchestrator -> registry -> gateway
    arrow(ax, (79, 70), (79, 64.5), label="resolve", fs=8.0, lo=(3.0, 0))
    arrow(ax, (79, 52), (79, 48.5), label="TargetSpec", fs=8.0, lo=(4.0, 0))

    # workflows -> orchestrator / gateway
    arrow(ax, (48, 77.6), (54, 75.0), label="", color="#92400E")
    arrow(ax, (48, 67.8), (54, 73.2), label="", color="#92400E")
    arrow(ax, (48, 58.0), (54, 45.0), label="", color="#92400E", rad=-0.12)
    arrow(ax, (48, 48.2), (54, 42.5), label="", color="#92400E")
    arrow(ax, (48, 38.4), (54, 38.0), label="", color="#92400E")
    arrow(ax, (48, 28.6), (54, 35.0), label="", color="#92400E")
    arrow(ax, (48, 18.8), (54, 13.0), label="", color="#92400E")

    # gateway -> agents: routing bus (gateway operations only)
    ax.plot([108, 108], [37.2, 75.6], color="#9F1239", lw=1.5, zorder=3)
    arrow(ax, (104, 40.5), (108, 40.5), color="#9F1239", lw=1.4)
    for yy in (75.6, 62.8, 50.0, 37.2):
        arrow(ax, (108, yy), (112, yy), color="#9F1239", lw=1.4)
    ax.text(109.4, 56.0, "按 agent_key 路由", rotation=90, ha="center", va="center",
            fontsize=7.4, color="#9F1239")

    # memory extraction is a direct link, not through the gateway bus
    ax.plot([104, 110.2], [11.9, 11.9], color="#0F766E", lw=1.4, zorder=3)
    ax.plot([110.2, 110.2], [11.9, 20.6], color="#0F766E", lw=1.4, zorder=3)
    arrow(ax, (110.2, 20.6), (112, 20.6), color="#0F766E", lw=1.4)
    ax.text(106.2, 16.3, "直连", rotation=90, ha="center", va="center", fontsize=7.2, color="#0F766E")

    # lookup loop
    arrow(ax, (78, 33), (78, 29.6), label="执行查询", fs=7.8, lo=(-8.0, 0), color="#0F766E")
    arrow(ax, (88, 29.6), (88, 33), label="回填 FINAL", fs=7.8, lo=(8.5, 0),
          color="#0F766E", ls=(0, (4, 2)))

    # note
    ax.add_patch(FancyBboxPatch((3, 2.0), 154, 4.2, boxstyle="round,pad=0,rounding_size=1.2",
                                fc="#F8FAFC", ec="#CBD5E1", lw=1.0, linestyle=(0, (4, 2)), zorder=1.5))
    ax.text(80, 4.1,
            "Agent 不能反向调用工作流：k12-student Profile 禁用全部工具、workflow、subagent；Agent 输出只是数据，由 K12 校验后决定是否消费",
            ha="center", va="center", fontsize=8.6, color="#475569", zorder=2)

    fig.savefig("docs/agent-architecture/diagrams/03-workflow-operation-agent.png", dpi=180, facecolor=BG)
    plt.close(fig)


# --------------------------------------------------------------------------- #
# Figure 4 - deployment / process boundaries
# --------------------------------------------------------------------------- #
def fig_deploy():
    fig, ax = canvas()
    title(ax, "部署与进程边界（本机 local 模式）",
          "浏览器只访问 15173；API / worker / memory-worker 经回环 18082 调 local-agent；local-agent 每次调用拉起一个 DSH 子进程")

    # browser
    box(ax, 2.5, 58, 27, 22, "用户浏览器",
        ["React SPA（15173）", "页面 · 桌宠", "Cookie + CSRF", "SSE 状态订阅"], C_BLUE, ts=10.8, bs=8.4)

    # host panel
    panel(ax, 33, 6, 89, 78, "Windows 宿主机 · 本机 K12 运行时", fc="#FFFFFF", ec="#CBD5E1")
    box(ax, 36, 71, 22, 8.6, "web", ["15173 · Vite", "/api 反代"], C_BLUE, ts=10.0, bs=7.9)
    box(ax, 61, 71, 24, 8.6, "api", ["18081 · FastAPI", "网关 / 会话 / SSE"], C_TEAL, ts=10.0, bs=7.9)
    box(ax, 88, 71, 31, 8.6, "worker", ["app.jobs.worker", "4 类队列"], C_AMBER, ts=10.0, bs=7.9)
    box(ax, 36, 56, 24, 8.6, "memory-worker", ["app.jobs.memory_worker", "记忆队列"], C_AMBER, ts=9.6, bs=7.8)
    box(ax, 64, 56, 27, 8.6, "local-agent", ["18082 · FastAPI", "Bearer / 账本 / 并发槽"], C_ROSE, ts=9.8, bs=7.8)
    box(ax, 95, 56, 24, 8.6, "DSH 子进程", ["每次调用一个", "独立 session / cwd"], C_ROSE, ts=9.6, bs=7.8)
    box(ax, 36, 42, 24, 8.6, "runner", ["代码沙箱桥", "回环 HTTP"], C_GRAY, ts=9.8, bs=7.9)
    box(ax, 64, 42, 27, 8.6, "私有 runtime.env", ["token / API key", "不进入仓库"], C_SLATE, ts=9.8, bs=7.9)
    box(ax, 95, 42, 24, 8.6, "DSH HOME", ["k12-student Profile", "零工具 / 独立 HOME"], C_SLATE, ts=9.4, bs=7.5)

    # docker zone
    panel(ax, 36, 9, 83, 23, "Docker Desktop", fc="#F8FAFC", ec="#CBD5E1")
    box(ax, 39, 17, 23, 8.2, "postgres-dev", ["55433 · k12r1_dev"], C_GREEN, ts=9.2, bs=7.6)
    box(ax, 65, 17, 23, 8.2, "postgres-test", ["55434 · k12r1_test"], C_GREEN, ts=9.2, bs=7.6)
    box(ax, 91, 17, 24, 8.2, "runner image", ["k12-codelab-runner"], C_GREEN, ts=9.2, bs=7.6)
    ax.text(77.5, 12.2, "api / worker / memory-worker 以 asyncpg 访问 PostgreSQL（连线省略）",
            ha="center", va="center", fontsize=7.9, color="#64748B")

    # external
    box(ax, 126, 60, 31, 16, "opencode-go API",
        ["deepseek-v4.1-flash", "OpenAI 兼容", "HTTPS 外网"], C_GREEN, ts=10.2, bs=8.1)
    box(ax, 126, 38, 31, 12, "Knodo 远端", ["备选回退", "local 模式不调用"], C_GRAY, ts=9.8, bs=7.9, dashed=True)
    ax.text(141.5, 33.0, "（历史链路，不参与当前运行）", ha="center", va="center",
            fontsize=7.8, color="#94A3B8")

    # arrows
    arrow(ax, (29.5, 69), (36, 75.2), label="HTTP 15173", fs=7.9, lo=(-1.2, -2.0))
    arrow(ax, (58, 75.3), (61, 75.3), label="/api", fs=7.9, lo=(0, 1.5))
    arrow(ax, (73, 71), (75, 64.6), label="回环 18082", fs=7.8, lo=(4.0, 0))
    arrow(ax, (91, 71), (91, 64.6), label="调用", fs=7.8, lo=(3.0, 0))
    arrow(ax, (60, 60.3), (64, 60.3), label="记忆", fs=7.4, lo=(0, 2.0))
    arrow(ax, (91, 60.3), (95, 60.3), label="子进程", fs=7.4, lo=(0, 2.0))
    arrow(ax, (119, 60.3), (126, 64.0), label="HTTPS", fs=7.8, lo=(0, 1.8))
    arrow(ax, (48, 42), (103, 25.4), label="Docker API", fs=7.8, lo=(0, 1.8))

    # bottom note
    ax.text(80, 2.5,
            "边界：local-agent 只监听回环、Bearer 常量时间比较、无业务数据库访问；模型凭据只在私有 runtime.env 或支持的凭据层",
            ha="center", va="center", fontsize=8.7, color="#475569")

    fig.savefig("docs/agent-architecture/diagrams/04-deployment-boundaries.png", dpi=180, facecolor=BG)
    plt.close(fig)


if __name__ == "__main__":
    which = sys.argv[1:] or ["1", "2", "3", "4"]
    if "1" in which:
        fig_layers()
    if "2" in which:
        fig_sequence()
    if "3" in which:
        fig_relations()
    if "4" in which:
        fig_deploy()
    print("done")
