import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { preloadPage } from "../../app/routing/pages";
import { STAGES, type Stage } from "../../features/identity/types";
import {
  CtaExLibrisArtwork,
  HeroBookplateArtwork,
  StageVignette,
  WelcomeBrand,
  WelcomeIcon,
} from "./WelcomeVisuals";
import { FeatureDemo, FEATURES } from "./FeatureDemo";
import "./welcome-shared.css";
import "./welcome.css";

const STAGE_COPY: Record<
  Stage,
  {
    label: string;
    title: string;
    copy: string;
    tags: string[];
    prompt: string;
    activity: string;
    theme: string;
  }
> = {
  PRIMARY_LOWER: {
    label: "小学低段",
    title: "从故事和小游戏里，发现新知识。",
    copy: "读绘本、看动画、玩分类小游戏。把抽象的概念变成看得见的小发现，有问题就问问 AI 老师。",
    tags: ["绘本阅读", "动画讲解", "趣味挑战"],
    prompt: "AI 怎么认出一个苹果？",
    activity: "训练小小 AI · 水果分类员",
    theme: "lower",
  },
  PRIMARY_UPPER: {
    label: "小学高段",
    title: "多问一个为什么，多懂一点世界。",
    copy: "从专题教材和课程讲义开始，在互动讲解与练习中探索规律。让 AI 老师陪你把问题一步步想清楚。",
    tags: ["专题教材", "互动讲解", "提问与练习"],
    prompt: "计算机为什么用 0 和 1？",
    activity: "二进制卡片 · 探索数字的另一种写法",
    theme: "upper",
  },
  JUNIOR: {
    label: "初中",
    title: "理解一个概念，再亲手验证它。",
    copy: "阅读概念资料，尝试动画与实验，用 Python 练习解决问题。在追问和实践中建立自己的理解。",
    tags: ["概念资料", "互动实验", "编程入门"],
    prompt: "怎样让程序重复做一件事？",
    activity: "条件与循环 · 从规律走向代码",
    theme: "junior",
  },
  SENIOR: {
    label: "高中",
    title: "带着问题深入，带着方法前行。",
    copy: "围绕专题阅读、推理和编程展开学习。结合练习反馈与错题回顾，选择下一步要探索的方向。",
    tags: ["专题阅读", "推理巩固", "编程实践"],
    prompt: "二分查找为什么更快？",
    activity: "二分查找 · 在一次次比较中缩小范围",
    theme: "senior",
  },
};

const STEPS = [
  { title: "找到你的起点", copy: "登录后选择具体年级，打开适合当前学段的学习首页。" },
  { title: "读一读，问一问", copy: "从资料或一个问题开始，让 AI 老师帮你梳理思路。" },
  { title: "把理解用起来", copy: "做题、探索互动内容，或在初高中尝试编程实践。" },
  { title: "回顾，再向前", copy: "查看学习记录、错题与个人记忆，继续下一次探索。" },
];

function selectWithArrow(
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
  count: number,
  select: (index: number) => void,
) {
  let next: number;
  if (event.key === "ArrowRight") next = (index + 1) % count;
  else if (event.key === "ArrowLeft") next = (index - 1 + count) % count;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = count - 1;
  else return;
  event.preventDefault();
  select(next);
  const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons?.[next]?.focus();
}

function useReveal(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const elements = root.current?.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!elements || !window.IntersectionObserver) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | undefined;
    const showAll = () => elements.forEach((element) => element.classList.remove("reveal-pending"));
    const update = () => {
      observer?.disconnect();
      showAll();
      if (preference.matches) return;
      observer = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.remove("reveal-pending");
              observer?.unobserve(entry.target);
            }
          }),
        { threshold: 0.06 },
      );
      elements.forEach((element) => {
        if (element.getBoundingClientRect().top >= window.innerHeight) {
          element.classList.add("reveal-pending");
          observer?.observe(element);
        }
      });
    };
    update();
    preference.addEventListener("change", update);
    return () => {
      observer?.disconnect();
      preference.removeEventListener("change", update);
      showAll();
    };
  }, [root]);
}

export function WelcomePage() {
  const root = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("PRIMARY_LOWER");
  const [featureIndex, setFeatureIndex] = useState(0);
  const current = STAGE_COPY[stage];
  const feature = FEATURES[featureIndex];
  useReveal(root);

  useEffect(() => {
    const title = document.title;
    document.title = "霜铃 K12 · 让好奇成为学习的开始";
    return () => {
      document.title = title;
    };
  }, []);

  return (
    <div className="welcome-surface welcome-page" ref={root}>
      <a className="welcome-skip" href="#welcome-main">
        跳到主要内容
      </a>

      <div className="welcome-header-wrap">
        <header className="welcome-header welcome-container">
          <WelcomeBrand />
          <nav aria-label="产品导航">
            <a href="#stages">适合谁</a>
            <a href="#features">怎样学习</a>
            <a href="#journey">学习过程</a>
          </nav>
          <Link
            className="welcome-header-login"
            to="/login"
            onPointerEnter={() => preloadPage("/login")}
            onFocus={() => preloadPage("/login")}
          >
            登录 <WelcomeIcon kind="arrow" />
          </Link>
        </header>
      </div>

      <main id="welcome-main">
        <section className="welcome-hero welcome-container" aria-labelledby="welcome-title">
          <div className="welcome-hero-copy">
            <p className="welcome-kicker">你的 AI 学习伙伴</p>
            <h1 id="welcome-title">
              每一个「为什么」，
              <br />
              都有<span>新的发现。</span>
            </h1>
            <p className="welcome-lead">
              和霜铃一起读、问、练、探索。
              <br />
              从小学到高中，陪伴每一次探索。
            </p>
            <div className="welcome-hero-actions">
              <Link
                className="welcome-button"
                to="/login"
                onPointerEnter={() => preloadPage("/login")}
                onFocus={() => preloadPage("/login")}
              >
                开始学习 <WelcomeIcon kind="arrow" />
              </Link>
              <a className="welcome-text-link" href="#features">
                先看看霜铃 <span aria-hidden="true">↓</span>
              </a>
            </div>
            <p className="welcome-hero-note">
              <span aria-hidden="true">✦</span> 四档学段，同一个持续探索的学习空间
            </p>
          </div>

          <figure className="welcome-hero-plate">
            <HeroBookplateArtwork />
            <figcaption className="welcome-plate-caption">
              <span>图版 I · 好奇心，正在发芽。</span>
              <em>「今天，你想探索什么？」</em>
            </figcaption>
          </figure>
        </section>

        <div className="welcome-intro-strip welcome-container">
          <p>
            一个问题，
            <br />
            <strong>可以有很多种探索方式。</strong>
          </p>
          <div className="welcome-intro-links">
            {FEATURES.map((item, i) => (
              <a key={item.id} href="#features" onClick={() => setFeatureIndex(i)}>
                <WelcomeIcon kind={item.id} />
                {item.label}
              </a>
            ))}
          </div>
        </div>

        <section className="welcome-section welcome-container" id="stages" aria-labelledby="stages-title" data-reveal>
          <div className="welcome-section-heading">
            <div>
              <p className="welcome-kicker">陪伴每一段成长</p>
              <h2 id="stages-title">不同的起点，一样的好奇心。</h2>
            </div>
            <p>
              从看得见的故事，到想得深的原理，
              <br />
              学习入口与呈现方式，随学段自然变化。
            </p>
          </div>

          <div className="welcome-stage-book">
            <div className="welcome-stage-tabs" role="tablist" aria-label="了解四档学段">
              {STAGES.map((item, i) => (
                <button
                  key={item.value}
                  id={`stage-tab-${item.value}`}
                  type="button"
                  role="tab"
                  data-stage-theme={STAGE_COPY[item.value].theme}
                  aria-selected={stage === item.value}
                  aria-controls="stage-panel"
                  tabIndex={stage === item.value ? 0 : -1}
                  onClick={() => setStage(item.value)}
                  onKeyDown={(event) =>
                    selectWithArrow(event, i, STAGES.length, (next) => setStage(STAGES[next].value))
                  }
                >
                  <span className="welcome-stage-number">0{i + 1}</span>
                  <strong>{STAGE_COPY[item.value].label}</strong>
                  <small>{item.label.match(/（(.+)）/)?.[1]}</small>
                </button>
              ))}
            </div>

            <div
              className={`welcome-stage-panel welcome-stage-panel--${current.theme}`}
              role="tabpanel"
              id="stage-panel"
              aria-labelledby={`stage-tab-${stage}`}
              tabIndex={0}
            >
              <div key={stage} className="welcome-stage-copy">
                <p className="welcome-stage-folio">{current.label} · 学习方式</p>
                <h3>{current.title}</h3>
                <p>{current.copy}</p>
                <ul>
                  {current.tags.map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
              </div>

              <div key={`example-${stage}`} className="welcome-stage-example">
                <div className="welcome-stage-example-top">
                  <StageVignette stage={stage} />
                  <p>从一个小问题开始</p>
                </div>
                <strong>{current.prompt}</strong>
                <span>{current.activity}</span>
                <small>内容示例 · 具体可学内容以登录后的资料库为准</small>
              </div>
            </div>
          </div>

          <p className="welcome-section-note">这里的切换只用于了解产品；你的实际学段由登录后的年级设置决定。</p>
        </section>

        <section className="welcome-features" id="features" aria-labelledby="features-title">
          <div className="welcome-container" data-reveal>
            <div className="welcome-section-heading">
              <div>
                <p className="welcome-kicker">让学习连起来</p>
                <h2 id="features-title">读懂一点，试出一点，记下一点。</h2>
              </div>
              <p>
                资料、对话与实践在这里相遇。
                <br />
                让每一次尝试，都有继续探索的入口。
              </p>
            </div>

            <div className="welcome-feature-tabs" role="tablist" aria-label="核心功能演示">
              {FEATURES.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`feature-tab-${item.id}`}
                  aria-controls="feature-panel"
                  aria-selected={featureIndex === i}
                  tabIndex={featureIndex === i ? 0 : -1}
                  onClick={() => setFeatureIndex(i)}
                  onKeyDown={(event) => selectWithArrow(event, i, FEATURES.length, setFeatureIndex)}
                >
                  <WelcomeIcon kind={item.id} />
                  {item.label}
                </button>
              ))}
            </div>

            <div
              className="welcome-feature-panel"
              role="tabpanel"
              id="feature-panel"
              aria-labelledby={`feature-tab-${feature.id}`}
              tabIndex={0}
            >
              <div className="welcome-feature-copy" key={`copy-${feature.id}`}>
                <span className="welcome-feature-index">0{featureIndex + 1} / 05</span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <span className="welcome-feature-detail">{feature.detail}</span>
                <Link
                  className="welcome-text-link"
                  to="/login"
                  onPointerEnter={() => preloadPage("/login")}
                  onFocus={() => preloadPage("/login")}
                >
                  进入学习空间 <WelcomeIcon kind="arrow" />
                </Link>
              </div>
              <FeatureDemo key={`demo-${feature.id}`} kind={feature.id} />
            </div>

            <p className="welcome-section-note">
              以上为示意界面与预设文案，不是真实 AI 回复或学习记录。登录后使用实际功能。
            </p>
          </div>
        </section>

        <section className="welcome-section welcome-container" id="journey" aria-labelledby="journey-title" data-reveal>
          <div className="welcome-section-heading">
            <div>
              <p className="welcome-kicker">一步一步，也能走得很远</p>
              <h2 id="journey-title">让今天的发现，成为明天的起点。</h2>
            </div>
            <p>
              从确定学段，到提问、实践与回望，
              <br />
              每一步都留在自己的学习书页里。
            </p>
          </div>

          <ol className="welcome-steps">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="welcome-step-number">0{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="welcome-container welcome-cta-wrap" data-reveal>
          <section className="welcome-cta" aria-labelledby="cta-title">
            <div className="welcome-cta-copy">
              <p className="welcome-cta-eyebrow">下一次发现，从现在开始</p>
              <h2 id="cta-title">
                带上好奇心，
                <br />
                剩下的，一起探索。
              </h2>
              <Link
                className="welcome-button"
                to="/login"
                onPointerEnter={() => preloadPage("/login")}
                onFocus={() => preloadPage("/login")}
              >
                开始学习 <WelcomeIcon kind="arrow" />
              </Link>
            </div>
            <div className="welcome-cta-art">
              <CtaExLibrisArtwork />
            </div>
          </section>
        </div>
      </main>

      <footer className="welcome-footer welcome-container">
        <WelcomeBrand />
        <p>
          霜铃 K12 · AI 教学比赛作品
          <br />
          本地演示使用合成账号，暂不开放自助注册。
        </p>
        <a className="welcome-footer-top" href="#welcome-main">
          回到顶部 ↑
        </a>
      </footer>
    </div>
  );
}
