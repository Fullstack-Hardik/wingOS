"use client";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowLeft, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Brand, Backdrop } from "../../components/Brand";
import { api } from "../../lib/api.mjs";
import { safeNextPath } from "../../lib/inspect.mjs";

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49v-1.7c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.36 1.12 2.93.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05a9.35 9.35 0 0 1 5 0c1.9-1.32 2.74-1.05 2.74-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9v2.82c0 .27.18.59.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

const ERROR_MESSAGES = {
  oauth: "OAuth sign-in was cancelled or callback URL mismatch. Verify your Google/GitHub redirect URI matches this domain.",
  access_denied: "Access was denied by the OAuth provider.",
  account_not_linked: "An account already exists with this email using a different login method.",
};

export default function LoginPage() {
  const [signup, setSignup] = useState(false);
  const [show, setShow] = useState(false);
  const [cfg, setCfg] = useState(null);
  const [nextPath, setNextPath] = useState("/workspace");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setSignup(q.get("mode") === "signup");
    setNextPath(safeNextPath(q.get("next"), "/workspace"));
    const err = q.get("error");
    if (err) {
      setMsg(ERROR_MESSAGES[err] || "Sign-in failed. Please try again.");
    }
    api("config")
      .then(setCfg)
      .catch((e) => setMsg(e.message));
  }, []);

  async function submit(provider, form) {
    if (busy) return;
    if (provider && !cfg?.providers?.[provider]) {
      setMsg(`${provider === "google" ? "Google" : "GitHub"} OAuth credentials need to be configured on the server.`);
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const data = provider
        ? await api("auth/sign-in/social", { provider, next: nextPath })
        : await api(signup ? "auth/sign-up/email" : "auth/sign-in/email", {
            ...Object.fromEntries(new FormData(form)),
            next: nextPath,
          });
      if (provider) {
        const dest = new URL(data.url);
        if (!["https://accounts.google.com", "https://github.com"].includes(dest.origin)) {
          throw Error("Unexpected sign-in destination.");
        }
        location.assign(dest.href);
        return;
      }
      if (signup && cfg?.providers?.emailVerification && !data.token) {
        setMsg("Account created! Check your email inbox for the verification link.");
        return;
      }
      location.assign(nextPath);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="loginScreen">
      <Backdrop />
      <div className="loginBar row spread">
        <Brand />
        <a className="textLink" href="/">
          <ArrowLeft size={15} /> Home
        </a>
      </div>
      <section className="loginCard">
        <div className="label" style={{ marginBottom: 14 }}>
          <ShieldCheck size={14} /> WingOS Account
        </div>
        <h1>{signup ? "Create your account" : "Sign in to WingOS"}</h1>
        <p>
          {signup
            ? "Launch your Debug Studio, Fullscreen Browser, and YouTube Media Hub."
            : "Access your projects, saved reports, and connected developer tools."}
        </p>

        <button
          className="btn secondary full"
          disabled={busy || !cfg?.ready || !cfg?.providers?.google}
          onClick={() => submit("google")}
        >
          <GoogleIcon />
          Continue with Google
          {cfg && !cfg.providers?.google && <small>Setup needed</small>}
        </button>

        <button
          className="btn secondary full"
          disabled={busy || !cfg?.ready || !cfg?.providers?.github}
          onClick={() => submit("github")}
        >
          <GitHubIcon />
          Continue with GitHub
          {cfg && !cfg.providers?.github && <small>Setup needed</small>}
        </button>

        {cfg?.ready && cfg.providers?.email && (
          <>
            <div className="or">or use email</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(null, e.currentTarget);
              }}
            >
              {signup && (
                <label>
                  Full name
                  <input
                    name="name"
                    placeholder="Your name"
                    autoComplete="name"
                    maxLength={80}
                    required
                  />
                </label>
              )}
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  required
                />
              </label>
              <label>
                Password
                <span className="pass">
                  <input
                    name="password"
                    type={show ? "text" : "password"}
                    autoComplete={signup ? "new-password" : "current-password"}
                    minLength={signup ? 8 : 1}
                    maxLength={128}
                    placeholder={signup ? "8 characters or more" : "Enter password"}
                    required
                  />
                  <button
                    type="button"
                    aria-label="Show or hide password"
                    className="icon"
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
              <button disabled={busy} className="btn full">
                {busy ? "Please wait…" : signup ? "Create Account" : "Sign In"}
                <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}

        {cfg && !cfg.ready && (
          <div className="alert" role="alert">
            <strong>Hosted setup incomplete.</strong> Missing:{" "}
            {(cfg.missingAuth || []).join(", ")}. Once added to Render environment variables,
            Google, GitHub, and email sign-in activate automatically.
          </div>
        )}

        {msg && (
          <div className="alert" role="status">
            {msg}
          </div>
        )}

        <div className="switch">
          {signup ? "Already have an account?" : "New to WingOS?"}{" "}
          <button
            className="plain orange"
            onClick={() => {
              setSignup(!signup);
              setMsg("");
            }}
          >
            {signup ? "Sign in" : "Create account"}
          </button>
        </div>

        <a className="textLink" href="/integrations">
          View auth &amp; API setup status <ArrowRight size={14} />
        </a>
      </section>
    </main>
  );
}
