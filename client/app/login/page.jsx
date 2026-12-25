"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, ShieldCheck, Sun, Moon } from "lucide-react";
import { Brand, Backdrop } from "../../components/Brand";
import { useTheme } from "../../components/ThemeProvider";
import { api } from "../../lib/api.mjs";
import { safeNextPath } from "../../lib/inspect.mjs";

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49v-1.7c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.36 1.12 2.93.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05a9.35 9.35 0 0 1 5 0c1.9-1.32 2.74-1.05 2.74-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9v2.82c0 .27.18.59.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

const ERROR_MESSAGES = {
  oauth: "Sign-in was cancelled or could not be completed. Please try again.",
  access_denied: "Access was denied by the sign-in provider.",
  account_not_linked: "An account already exists with this email using a different provider.",
};

export default function LoginPage() {
  const [nextPath, setNextPath] = useState("/workspace");
  const { theme, toggleTheme } = useTheme();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const [signup, setSignup] = useState(false);
  const [providers, setProviders] = useState({});
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy("email");
    setMsg("");
    try {
      await api(signup ? "auth/sign-up/email" : "auth/sign-in/email",
        Object.fromEntries(new FormData(e.currentTarget)));
      if (!(await api("session")).active) throw Error("Session unavailable. Check browser cookies.");
      location.replace(nextPath);
    } catch (err) {
      setMsg(err.message);
      setBusy("");
    }
  }

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setNextPath(safeNextPath(q.get("next"), "/workspace"));
    setSignup(q.get("mode") === "signup");
    api("config").then(config => {
      if (config.ready) setProviders(config.providers || {});
      else setMsg("Account service needs configuration.");
    }).catch(() => setMsg("Account service is unavailable. Please retry."));
    const err = q.get("error");
    if (err) setMsg(ERROR_MESSAGES[err] || "Sign-in failed. Please try again.");
  }, []);

  async function signIn(provider) {
    if (busy) return;
    setBusy(provider);
    setMsg("");
    try {
      const data = await api("auth/sign-in/social", { provider, next: nextPath });
      if (!data?.url) throw Error("Could not start sign-in. Please try again.");
      const dest = new URL(data.url);
      if (!["https://accounts.google.com", "https://github.com"].includes(dest.origin)) {
        throw Error("Unexpected sign-in destination.");
      }
      location.assign(dest.href);
    } catch (e) {
      setMsg(e.message);
      setBusy("");
    }
  }

  return (
    <main className="loginScreen">
      <Backdrop />
      <div className="loginBar row spread">
        <Brand />
        <div className="row gap">
          <button
            type="button"
            className="icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <a className="textLink" href="/">
            <ArrowLeft size={15} /> Home
          </a>
        </div>
      </div>
      <section className="loginCard">
        <div className="label" style={{ marginBottom: 14 }}>
          <ShieldCheck size={14} /> WingOS Account
        </div>
        <h1>{signup ? "Create your account" : "Sign in to WingOS"}</h1>
        <p>{signup ? "Start a workspace for your projects." : "Continue to your projects."}</p>
        <form onSubmit={submit} key={String(signup)} method="post">
          {signup && <label>Name<input name="name" autoComplete="name" maxLength={64} required /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" required minLength={12} maxLength={128}
            placeholder="At least 12 characters" autoComplete={signup ? "new-password" : "current-password"} /></label>
          <button disabled={!!busy} className="btn full">{busy === "email" ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
        </form>
        {(providers.github || providers.google) && <div className="or">or</div>}
        {providers.github && <button className="btn secondary full" disabled={!!busy} onClick={() => signIn("github")}>
          <GitHubIcon /> Continue with GitHub
        </button>}
        {providers.google && <button className="btn secondary full" disabled={!!busy} onClick={() => signIn("google")}>
          <GoogleIcon /> Continue with Google
        </button>}
        <div className="switch">
          {signup ? "Already registered? " : "New to WingOS? "}
          <a className="textLink" href={`/login?mode=${signup ? "login" : "signup"}&next=${encodeURIComponent(nextPath)}`}>
            {signup ? "Sign in" : "Sign up"}
          </a>
        </div>
        {msg && (
          <div className="alert" role="status" style={{ marginTop: 18 }}>
            {msg}
          </div>
        )}
      </section>
    </main>
  );
}
