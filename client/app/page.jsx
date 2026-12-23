"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Menu,
  X,
  SquareTerminal,
  Waypoints,
  FolderCode,
  Sparkles,
  ShieldCheck,
  Send,
  ChevronRight,
  Compass,
  MonitorPlay,
} from "lucide-react";
import { Brand, Backdrop } from "../components/Brand";
import { Spotlight } from "../components/Spotlight";
import { api } from "../lib/api.mjs";

const features = [
  [
    ShieldCheck,
    "URL & SEO Diagnostics",
    "Inspect any live or localhost URL for status codes, latency, HTML metadata, heading structure, missing alt tags, and security headers.",
  ],
  [
    Send,
    "API Endpoint Testing",
    "Test GET, POST, PUT, PATCH, and DELETE routes with custom headers and JSON bodies — directly from the browser or bypassing CORS.",
  ],
  [
    Waypoints,
    "Network & HAR Analysis",
    "Import Chrome HAR captures or trace live requests to pinpoint failing, slow, or blocked endpoints with automatic redaction.",
  ],
  [
    SquareTerminal,
    "Console & Runtime Errors",
    "Capture runtime errors, warnings, and unhandled rejections from development builds or paste stack traces for instant triage.",
  ],
  [
    FolderCode,
    "Code-to-Error Mapping",
    "Scan local folders or public GitHub repositories to trace failing API paths straight to Express, Fastify, and Next.js route handlers.",
  ],
  [
    Sparkles,
    "Wing AI Diagnosis",
    "Dual-agent AI analyzes your site telemetry and errors to separate facts from hypotheses and generate step-by-step fixes.",
  ],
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
          <a onClick={() => setMenu(false)} href="#features">Features</a>
          <a onClick={() => setMenu(false)} href="#workflow">How it works</a>
          <a onClick={() => setMenu(false)} href="#tools">Tools</a>
        </nav>
        <div className="row actions">
          {!logged && (
            <a href="/login" className="loginLink">
              Log in
            </a>
          )}
          <a className="btn light small" href={studioUrl}>
            {logged ? "Open Projects" : "Sign up"} <ArrowUpRight size={15} />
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
        <a className="eyebrow" href="#features">
          <span className="tinyDot" /> AI Web Debugging Workspace <span className="sep" /> See features{" "}
          <ChevronRight size={14} />
        </a>
        <h1>
          Inspect any URL.
          <br />
          <em>Fix every error with AI.</em>
        </h1>
        <p>
          Add your website or localhost app to analyze responses, SEO, security headers,
          <br className="wide" /> network failures, and source code — explained clearly by Wing AI.
        </p>
        <div className="row ctas">
          <a className="btn" href={studioUrl}>
            {logged ? "Go to Projects" : "Start Debugging"} <ArrowRight size={17} />
          </a>
          {!logged && (
            <a href="/login" className="btn secondary">
              Log in
            </a>
          )}
        </div>
      </section>

      <section className="block" id="features">
        <div className="label">
          <Sparkles size={15} /> Core Platform
        </div>
        <h2>
          Everything you need to <em>debug faster.</em>
        </h2>
        <div className="features">
          {features.map(([Icon, title, text]) => (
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

      <section className="block twocol" id="workflow">
        <div>
          <div className="label">
            <Waypoints size={15} /> How it works
          </div>
          <h2>
            From URL to <em>root cause.</em>
          </h2>
        </div>
        <div className="flow">
          <p>
            <strong>1. Add your project URL</strong> — paste a production HTTPS site or local dev
            server like <code>http://localhost:5173</code>.
          </p>
          <p>
            <strong>2. Run full inspection</strong> — WingOS checks status, latency, SEO metadata,
            security headers, API endpoints, and optional source code routes.
          </p>
          <p>
            <strong>3. Ask Wing AI</strong> — get a prioritized investigation plan and clear fix
            instructions based on your real error evidence.
          </p>
        </div>
      </section>

      <section className="block twocol" id="tools">
        <div>
          <div className="label">
            <Compass size={15} /> Side Utilities
          </div>
          <h2>
            Built-in <em>developer tools.</em>
          </h2>
        </div>
        <div className="flow">
          <p>
            Quick access to a fullscreen web browser and YouTube utility player alongside your
            workspace.
          </p>
          <div className="row gap wrap">
            <a className="btn small secondary" href="/browser">
              <Compass size={15} /> Browser
            </a>
            <a className="btn small secondary" href="/youtube">
              <MonitorPlay size={15} /> YouTube
            </a>
          </div>
        </div>
      </section>

      <footer>
        <Brand />
        <span>© 2026 WingOS</span>
        <a className="textLink" href={studioUrl}>
          {logged ? "Open Workspace" : "Create Account"} <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
