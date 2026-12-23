"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Compass,
  Menu,
  X,
  SquareTerminal,
  Waypoints,
  FolderCode,
  Sparkles,
  MonitorPlay,
  ChevronRight,
  ShieldCheck,
  Send,
  Plug,
} from "lucide-react";
import { Brand, Backdrop } from "../components/Brand";
import { Spotlight } from "../components/Spotlight";
import { api } from "../lib/api.mjs";

const studioFeatures = [
  [Send, "API & Postman", "Run GET/POST/PUT/DELETE requests (no CORS proxy) and call your RapidAPI Postman Hub (`postman6.p.rapidapi.com`)."],
  [ShieldCheck, "SEO & Security", "Built-in server-side HTML SEO audit and security headers check — zero extra API keys needed."],
  [Waypoints, "Network & HAR", "Inspect live requests or import Chrome HAR captures up to 10 MB with automatic secret scrubbing."],
  [SquareTerminal, "Console Bridge", "Capture runtime errors, warnings, and unhandled rejections from local dev apps or paste stack traces."],
  [FolderCode, "Source Mapping", "Scan local folders or public GitHub repositories to match errors to Express, Fastify & Next.js handlers."],
  [Sparkles, "Groq Dual-Agent AI", "Planner + Writer dual Groq pipeline grounded with real-time World & Tech news context."],
];

export default function HomePage() {
  const [menu, setMenu] = useState(false);
  const [logged, setLogged] = useState(false);

  useEffect(() => {
    api("session")
      .then((data) => setLogged(Boolean(data.active)))
      .catch(() => {});
  }, []);

  const studioUrl = logged ? "/workspace" : "/login?mode=signup";

  return (
    <main className="landing" id="home">
      <Backdrop />
      <header className="nav">
        <Brand />
        <nav className={menu ? "open" : ""}>
          <a onClick={() => setMenu(false)} href="#studio">Debug Studio</a>
          <a onClick={() => setMenu(false)} href="/browser">Browser</a>
          <a onClick={() => setMenu(false)} href="/youtube">YouTube</a>
          <a onClick={() => setMenu(false)} href="/integrations">Integrations</a>
        </nav>
        <div className="row actions">
          {!logged && (
            <a href="/login" className="loginLink">
              Log in
            </a>
          )}
          <a className="btn light small" href={studioUrl}>
            {logged ? "Open Studio" : "Sign up"} <ArrowUpRight size={15} />
          </a>
          <button
            className="icon menu"
            aria-label="Toggle menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>

      <section className="hero">
        <a className="eyebrow" href="/integrations">
          <span className="tinyDot" /> WingOS Platform <span className="sep" /> Check connected APIs{" "}
          <ChevronRight size={14} />
        </a>
        <h1>
          Build, debug &amp; browse
          <br />
          <em>without limits.</em>
        </h1>
        <p>
          Two dedicated branches in one platform: a production-grade Developer Debug Studio
          <br className="wide" /> and a separate Fullscreen Chromium Browser &amp; YouTube Media Hub.
        </p>
        <div className="row ctas">
          <a className="btn" href={studioUrl}>
            Launch Debug Studio <ArrowRight size={17} />
          </a>
          <a href="/browser" className="btn secondary">
            <Compass size={16} /> Open Fullscreen Browser
          </a>
        </div>
      </section>

      {/* Two distinct WingOS branches showcase */}
      <section className="block branchCards">
        <a href={studioUrl} className="surface pad branchCard">
          <Spotlight size={380} />
          <div className="label">Branch 01 · Developer Platform</div>
          <h3>
            Debug <em>Studio</em>
          </h3>
          <p>
            Manage real localhost, staging, and production projects. Run API tests with RapidAPI
            Postman, built-in SEO &amp; security checks, source route matching, saved reports, and
            Groq Planner → Writer AI with live World &amp; Tech news.
          </p>
          <span className="textLink orange">
            Open Studio <ArrowRight size={15} />
          </span>
        </a>

        <a href="/browser" className="surface pad branchCard">
          <Spotlight size={380} />
          <div className="label">Branch 02 · Separate Media &amp; Web</div>
          <h3>
            Browser &amp; <em>YouTube</em>
          </h3>
          <p>
            Completely independent from the analyzer. Browse the real web inside a fullscreen live
            Chromium canvas (no iframe) and search, play, queue, and download YouTube videos.
          </p>
          <span className="textLink orange">
            Open Browser &amp; Media <ArrowRight size={15} />
          </span>
        </a>
      </section>

      <section className="block" id="studio">
        <div className="label">
          <Plug size={15} /> Studio Capabilities
        </div>
        <h2>
          Engineered for <em>real teams.</em>
        </h2>
        <div className="features">
          {studioFeatures.map(([Icon, title, text]) => (
            <a href={studioUrl} key={title}>
              <Spotlight size={330} />
              <Icon size={24} className="orange" />
              <h3>{title}</h3>
              <p>{text}</p>
              <ArrowUpRight size={17} />
            </a>
          ))}
        </div>
      </section>

      <section className="block twocol">
        <div>
          <div className="label">
            <MonitorPlay size={15} /> Separate Media Branch
          </div>
          <h2>
            Real web &amp; <em>media tools.</em>
          </h2>
        </div>
        <div className="flow">
          <p>
            The Browser and YouTube tools live on dedicated routes (<code>/browser</code> and{" "}
            <code>/youtube</code>) so they never clutter your debugging workspace.
          </p>
          <div className="row gap wrap">
            <a className="btn small" href="/browser">
              <Compass size={15} /> Launch Fullscreen Browser
            </a>
            <a className="btn small secondary" href="/youtube">
              <MonitorPlay size={15} /> Open YouTube Hub
            </a>
          </div>
        </div>
      </section>

      <footer>
        <Brand />
        <span>© 2026 WingOS</span>
        <a className="textLink" href="/integrations">
          System Integrations <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
