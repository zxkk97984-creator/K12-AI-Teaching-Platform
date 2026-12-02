import { useState } from "react";
import { WelcomeIcon } from "./WelcomeVisuals";

export const FEATURES = [
  {
    id: "book",
    label: "阅读探索",
    title: "从一页书，打开一个世界。",
    description: "在共享教学资料库中寻找教材、绘本与课程讲义。收藏感兴趣的内容，从上次阅读的位置继续。",
    detail: "教材 · 绘本 · 动画讲解",
  },
  {
    id: "chat",
    label: "AI 对话",
    title: "把不懂的地方，变成一次对话。",
    description: "按学段与 AI 老师交流，也能不选课程直接提问。阅读时，通过桌宠围绕当前章节继续追问。",
    detail: "学段教师 · 连续对话 · 章节提问",
  },
  {
    id: "practice",
    label: "练习巩固",
    title: "动手试一试，让理解多走一步。",
    description: "探索当前学段的趣味挑战，也能请 AI 老师生成 1–20 道题，在对话中作答与追问，或从历史记录回顾题组。",
    detail: "趣味挑战 · 题目练习 · 错题回顾",
  },
  {
    id: "code",
    label: "编程实践",
    title: "让一个想法，变成能运行的代码。",
    description: "初中与高中可进入 CodeLab：保存草稿、运行公开示例、提交判题，再回看自己的尝试。",
    detail: "初高中 CodeLab · 草稿 · 判题历史",
  },
  {
    id: "memory",
    label: "学习记忆",
    title: "记住你的兴趣，也尊重你的选择。",
    description: "查看从聊天整理的个人记忆及其来源，按需更正、遗忘或关闭使用。手写笔记也有自己的位置。",
    detail: "来源可查 · 自主更正 · 随时遗忘",
  },
] as const;

export type FeatureKind = (typeof FEATURES)[number]["id"];

export function FeatureDemo({ kind }: { kind: FeatureKind }) {
  const [answer, setAnswer] = useState<string | null>(null);
  const isCorrect = answer?.startsWith("给") ?? false;

  return (
    <div className={`welcome-demo welcome-demo--${kind}`}>
      <div className="welcome-demo-bar">
        <span className="welcome-demo-folio">霜铃 · 学习空间</span>
        <small>界面演示</small>
      </div>

      <div className="welcome-demo-body">
        {kind === "book" && (
          <div className="welcome-reading-demo">
            <aside>
              <div className="welcome-reading-aside-head">
                <WelcomeIcon kind="book" />
                <strong>人工智能初探</strong>
              </div>
              <span className="is-current">01 · 认识人工智能</span>
              <span>02 · 从数据中学习</span>
              <span>03 · 与 AI 一起探索</span>
              <div className="welcome-reading-progress" aria-hidden="true">
                <small>第 1 / 3 节</small>
                <div><i /></div>
              </div>
            </aside>
            <article>
              <p className="welcome-demo-meta">专题阅读 / 认识人工智能</p>
              <h3>机器是怎样“学习”的？</h3>
              <p>我们认出一只猫，会观察它的耳朵、眼睛和胡须。人工智能也可以从许多图片中寻找规律。</p>
              <div className="welcome-reading-example">
                <span aria-hidden="true">例</span>
                <div>
                  <strong>从例子开始理解</strong>
                  <p>数据就像一本有很多例子的练习册，看过的样例越丰富，规律就越清晰。</p>
                </div>
              </div>
              <p className="welcome-reading-footnote">阅读时可随时唤起 AI 老师，围绕本页继续追问。</p>
            </article>
          </div>
        )}

        {kind === "chat" && (
          <div className="welcome-chat-demo">
            <div className="welcome-demo-teacher">
              <span className="welcome-demo-teacher-mark" aria-hidden="true">
                <WelcomeIcon kind="chat" />
              </span>
              <div>
                <strong>AI 老师</strong>
                <small>一起把问题想明白</small>
              </div>
            </div>
            <p className="welcome-chat-question">为什么 AI 有时候会认错图片？</p>
            <div className="welcome-chat-reply">
              <p>我们从一个例子想起：如果它只见过红苹果，会不会把绿色的苹果认错呢？</p>
              <span>试着想一想：学习样例够不够丰富？</span>
            </div>
            <div className="welcome-demo-composer">
              <span>把你的下一个“为什么”写在这里…</span>
              <WelcomeIcon kind="arrow" />
            </div>
          </div>
        )}

        {kind === "practice" && (
          <div className="welcome-practice-demo">
            <p className="welcome-demo-meta">试一道题 · 本地演示，不保存作答</p>
            <h3>想让 AI 认识更多种苹果，你会怎么做？</h3>
            <div className="welcome-demo-options">
              {["只给它看红苹果", "给它看不同颜色、大小的苹果"].map((text, i) => {
                const picked = answer === text;
                const tone = picked ? (text.startsWith("给") ? "is-picked is-correct" : "is-picked is-hint") : "";
                return (
                  <button
                    key={text}
                    type="button"
                    aria-pressed={picked}
                    className={tone}
                    onClick={() => setAnswer(text)}
                  >
                    <span className="welcome-option-key">{i === 0 ? "A" : "B"}</span>
                    <span className="welcome-option-text">{text}</span>
                    {picked && text.startsWith("给") && (
                      <span className="welcome-option-check" aria-hidden="true">
                        <WelcomeIcon kind="check" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p
              className={`welcome-demo-feedback ${answer ? (isCorrect ? "is-correct" : "is-hint") : ""}`}
              role="status"
            >
              {answer
                ? isCorrect
                  ? "答对了！丰富的样例有助于 AI 找到更全面的规律。"
                  : "再想想：只见过一种苹果，遇到其他苹果会怎样？"
                : "点击一个选项，看看思考提示。"}
            </p>
          </div>
        )}

        {kind === "code" && (
          <div className="welcome-code-demo">
            <div className="welcome-code-header">
              <div>
                <p className="welcome-demo-meta">CodeLab / Python 入门</p>
                <h3>用循环问候世界</h3>
                <p>把重复的事情，交给循环。</p>
              </div>
              <span className="welcome-code-lang">Python 3</span>
            </div>
            <div className="welcome-code-plate">
              <div className="welcome-code-plate-bar" aria-hidden="true">
                <span>hello_loop.py</span>
                <span>草稿</span>
              </div>
              <pre>
                <code>
                  <span className="code-line"><i aria-hidden="true">1</i><span className="code-comment"># 试着改变问候的次数</span></span>
                  <span className="code-line"><i aria-hidden="true">2</i><span className="code-kw">for</span> i <span className="code-kw">in</span> <span className="code-fn">range</span>(<span className="code-num">3</span>):</span>
                  <span className="code-line"><i aria-hidden="true">3</i>    <span className="code-fn">print</span>(<span className="code-str">"你好，世界！"</span>)</span>
                </code>
              </pre>
            </div>
            <div className="welcome-code-output">
              <span>预期输出示意</span>
              <code>
                你好，世界！
                <br />
                你好，世界！
                <br />
                你好，世界！
              </code>
            </div>
            <small>这里展示代码与预期输出。登录后的实际运行与判题需要可用的运行环境。</small>
          </div>
        )}

        {kind === "memory" && (
          <div className="welcome-memory-demo">
            <p className="welcome-demo-meta">个人记忆 / 卡片示例</p>
            <h3>让下一次交流，更了解你。</h3>
            <div className="welcome-memory-card">
              <div className="welcome-memory-card-top">
                <small>学习兴趣</small>
                <span>示例条目</span>
              </div>
              <strong>对机器人和人工智能感兴趣</strong>
              <p className="welcome-memory-source">来源：一次关于机器人的聊天 · 示例</p>
              <div className="welcome-memory-controls" aria-hidden="true">
                <span>查看来源</span>
                <span>更正</span>
                <span>遗忘</span>
              </div>
            </div>
            <p className="welcome-memory-note">
              由你决定哪些记忆可以用于聊天。
              <br />
              也可以随时关闭记忆使用。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
