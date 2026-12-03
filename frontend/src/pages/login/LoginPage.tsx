import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getDemoLoginAccounts, login } from "../../features/identity/api";
import { navigate } from "../../features/identity/session";
import {
  gradeLabel,
  type DemoLoginAccount,
  type LoginRequest,
  type Stage,
} from "../../features/identity/types";
import { preloadAppLayout, preloadPage } from "../../app/routing/pages";
import { LoginBookplateArtwork, WelcomeBrand, WelcomeIcon } from "../welcome/WelcomeVisuals";
import "../welcome/welcome-shared.css";
import "./login.css";

const demoStageNames: Record<Stage, string> = {
  PRIMARY_LOWER: "小学低段",
  PRIMARY_UPPER: "小学高段",
  JUNIOR: "初中",
  SENIOR: "高中",
};

export function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoLoginAccount[]>([]);
  const submitting = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useEffect(() => {
    const title = document.title;
    document.title = "登录 · 霜铃 K12";
    return () => {
      document.title = title;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void getDemoLoginAccounts(controller.signal).then((accounts) => {
      if (!controller.signal.aborted && accounts.length > 0) setDemoAccounts(accounts);
    }).catch(() => {
      // The regular login form also works with servers without demo accounts.
    });
    return () => controller.abort();
  }, []);

  async function submit(credentials: LoginRequest) {
    if (submitting.current) return;
    if (!credentials.username.trim() || !credentials.password) {
      setError("请输入用户名和密码。");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await login(credentials);
      if (result.user.role === "admin") navigate("/admin/resources");
      else navigate(result.profile?.onboarding_completed ? "/workbench" : "/onboarding");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登录失败");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function signInWithDemo({ username, password }: DemoLoginAccount) {
    if (submitting.current) return;
    setUsername(username);
    setPassword(password);
    setShowPassword(false);
    setCapsLock(false);
    void submit({ username, password });
  }

  return (
    <div className="welcome-surface od-login">
      <header className="od-login-header">
        <WelcomeBrand />
        <Link className="od-login-back" to="/">
          <span aria-hidden="true">←</span> 产品介绍
        </Link>
      </header>

      <main className="od-login-layout">
        <section className="od-login-story" aria-label="欢迎来到霜铃">
          <p className="welcome-kicker">让好奇，成为学习的开始</p>
          <h2>
            每一点好奇，
            <br />
            都值得被认真回答。
          </h2>
          <p className="od-login-story-copy">
            读一本书，问一个问题，试一个新想法。
            <br />
            霜铃陪你，把小小的发现连成成长的足迹。
          </p>

          <figure className="od-login-plate">
            <LoginBookplateArtwork />
            <figcaption>今天，也向新知识靠近一点。</figcaption>
          </figure>

          <div className="od-login-story-footer">
            <span>
              <WelcomeIcon kind="book" />
              四档学段
            </span>
            <span>
              <WelcomeIcon kind="chat" />
              AI 学习伙伴
            </span>
            <span>
              <WelcomeIcon kind="memory" />
              个人记忆
            </span>
          </div>
        </section>

        <section className="od-login-panel" aria-labelledby="login-form-title">
          <div className="od-login-panel-head">
            <div>
              <p className="od-login-greeting">欢迎回来</p>
              <h1 id="login-form-title">登录学习空间</h1>
            </div>
            <span className="od-login-seal" aria-hidden="true">
              霜铃
            </span>
          </div>
          <p className="od-login-subtitle">接着上次的发现，继续向前。</p>

          {demoAccounts.length > 0 && (
            <section className="od-login-demos" aria-labelledby="login-demo-title">
              <div className="od-login-demo-head">
                <h2 id="login-demo-title">演示账号</h2>
                <p>点选学段立即登录</p>
              </div>
              <div className="od-login-demo-grid">
                {demoAccounts.map((account) => (
                  <button
                    key={account.username}
                    className="od-login-demo"
                    type="button"
                    disabled={busy}
                    onClick={() => signInWithDemo(account)}
                  >
                    <span>
                      <strong>{demoStageNames[account.stage]}</strong>
                      <small>{busy && username === account.username ? "正在登录…" : gradeLabel(account.grade)}</small>
                    </span>
                    <WelcomeIcon kind="arrow" />
                  </button>
                ))}
              </div>
            </section>
          )}

          <form
            method="post"
            noValidate
            aria-busy={busy}
            aria-labelledby="login-form-title"
            onFocus={() => {
              preloadAppLayout();
              preloadPage("/workbench");
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void submit({ username, password });
            }}
          >
            {error && (
              <p id="login-error" className="od-login-error" role="alert" tabIndex={-1} ref={errorRef}>
                <span aria-hidden="true">!</span>
                {error}
              </p>
            )}

            <div className="od-login-field">
              <label htmlFor="login-username">用户名</label>
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                required
                readOnly={busy}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                placeholder="输入你的账号"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setError(null);
                }}
              />
            </div>

            <div className="od-login-field">
              <label htmlFor="login-password">密码</label>
              <div className="od-login-password">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  readOnly={busy}
                  aria-invalid={Boolean(error)}
                  aria-describedby={
                    [error ? "login-error" : "", capsLock ? "login-caps-lock" : ""].filter(Boolean).join(" ") ||
                    undefined
                  }
                  placeholder="输入你的密码"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
                  onBlur={() => setCapsLock(false)}
                />
                <button
                  type="button"
                  className="od-login-password-toggle"
                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                  aria-pressed={showPassword}
                  aria-controls="login-password"
                  onClick={() => setShowPassword((value) => !value)}
                >
                  <WelcomeIcon kind={showPassword ? "eye-off" : "eye"} />
                </button>
              </div>
              {capsLock && (
                <p className="od-login-caps" id="login-caps-lock" role="status">
                  大写锁定已开启
                </p>
              )}
            </div>

            <button className="od-login-submit" type="submit" disabled={busy}>
              <span>{busy ? "正在登录…" : "登录并继续"}</span>
              {busy ? <span className="od-login-spinner" aria-hidden="true" /> : <WelcomeIcon kind="arrow" />}
            </button>

            <span className="sr-only" role="status">
              {busy ? "正在验证账号，请稍候。" : ""}
            </span>
          </form>

          <p className="od-login-help">账号或密码有疑问？请联系演示管理员。</p>

          <div className="od-login-privacy">
            <span aria-hidden="true">✦</span>
            <p>
              比赛演示使用合成账号，暂不开放自助注册。
              <br />
              登录后按年级进入相应学段的学习空间。
            </p>
          </div>
        </section>
      </main>

      <footer className="od-login-footer">
        霜铃 K12 <span aria-hidden="true">·</span> 每一次探索，都有新的可能。
      </footer>
    </div>
  );
}
