"use client";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { Brand, Backdrop } from "../../client/Brand";
import { api } from "../../client/api.mjs";
export default function Login() {
  const [signup, setSignup] = useState(false),
    [show, setShow] = useState(false),
    [cfg, setConfig] = useState(),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setSignup(q.get("mode") === "signup");
    if (q.has("error"))
      setMsg("Sign-in was cancelled or the provider is unavailable.");
    api("config")
      .then(setConfig)
      .catch((e) => setMsg(e.message));
  }, []);
  async function login(provider, form) {
    if (busy) return;
    if (provider && !cfg?.providers[provider])
      return setMsg(
        "This provider needs its OAuth credentials. You can use email when enabled.",
      );
    setBusy(true);
    setMsg("");
    try {
      const data = provider
        ? await api("auth/sign-in/social", { provider })
        : await api(
            signup ? "auth/sign-up/email" : "auth/sign-in/email",
            Object.fromEntries(new FormData(form)),
          );
      if (provider) {
        const url = new URL(data.url);
        if (
          !["https://accounts.google.com", "https://github.com"].includes(
            url.origin,
          )
        )
          throw Error("Unexpected sign-in destination.");
        location.assign(url.href);
        return;
      }
      if (signup && !data.token) {
        setMsg("Check your email for a verification link before signing in.");
        return;
      }
      location.assign("/workspace");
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
          <ArrowLeft size={15} />
          Home
        </a>
      </div>
      <section className="loginCard">
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        <p>
          {signup
            ? "Start your first WingOS project."
            : "Sign in to open your projects."}
        </p>
        {["google", "github"].map((provider, i) => (
          <button
            className="btn secondary full"
            key={provider}
            disabled={busy || !cfg?.ready}
            onClick={() => login(provider)}
          >
            <b className="provider">{i ? "⌘" : "G"}</b>Continue with{" "}
            {i ? "GitHub" : "Google"}
            {cfg && !cfg.providers[provider] && <small>Setup needed</small>}
          </button>
        ))}
        {cfg?.ready && cfg.providers.email && (
          <>
            <div className="or">or use email</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                login(null, e.currentTarget);
              }}
            >
              {signup && (
                <label>
                  Name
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
                  placeholder="you@example.com"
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
                    minLength={signup ? 12 : 1}
                    maxLength={128}
                    placeholder={
                      signup ? "12 characters or more" : "Enter password"
                    }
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
                {busy ? "Please wait…" : signup ? "Sign up" : "Log in"}
                <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}
        {cfg && !cfg.ready && (
          <>
            <p className="alert">
              Account setup is pending. You can inspect your app in a temporary
              tab without saving a project.
            </p>
            <a className="btn full" href="/inspect">
              Inspect a URL <ArrowRight size={16} />
            </a>
          </>
        )}
        {msg && (
          <div className="alert" role="status">
            {msg}
          </div>
        )}
        <div className="switch">
          {signup ? "Already registered?" : "New to WingOS?"}{" "}
          <button
            className="plain orange"
            onClick={() => {
              setSignup(!signup);
              setMsg("");
            }}
          >
            {signup ? "Log in" : "Sign up"}
          </button>
        </div>
        <a className="textLink" href="/demo">
          Explore the demo <ArrowRight size={14} />
        </a>
      </section>
    </main>
  );
}
