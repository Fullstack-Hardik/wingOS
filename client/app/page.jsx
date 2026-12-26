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
  CheckCircle2,
  CircleAlert,
  Gauge,
  Send,
  ChevronRight,
  Compass,
  Sun,
  Moon,
} from "lucide-react";
import { Brand, Backdrop } from "../components/Brand";
import { useTheme } from "../components/ThemeProvider";
import { Spotlight } from "../components/Spotlight";
import { api } from "../lib/api.mjs";

const features = [
  [
    ShieldCheck,
    "URL & SEO Diagnostics",
    "Inspect your HTTPS site or local app for status codes, latency, HTML metadata, heading structure, missing alt tags, and security headers.",
  ],
  [
    Send,
    "API Endpoint Testing",
    "Test GET, POST, PUT, PATCH, and DELETE routes with custom headers and JSON bodies — directly from the browser or via the server.",
  ],
  [
    Waypoints,
    "Network & HAR Analysis",
    "Import Chrome HAR captures or trace live requests to pinpoint failing, slow, or blocked endpoints with automatic redaction.",
  ],
  [
    SquareTerminal,
    "Console & Runtime Errors",
    "Import real runtime errors and warnings from your own app, or use optional browser capture.",
  ],
  [
    FolderCode,
    "Code-to-Error Mapping",
    "Scan local folders or public GitHub repositories to find possible matches in Express, Fastify, and Next.js route handlers.",
  ],
  [
    Sparkles,
    "Wing AI Diagnosis",
    "Send a question, request counts, status codes and timings to Wing AI for suggested checks.",
  ],
];

export default function HomePage() {
  const [menu, setMenu] = useState(false);
  const [logged, setLogged] = useState(false);
  const [platformStatus,setPlatformStatus] = useState("checking");
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    api("session")
      .then((data) => setLogged(Boolean(data.active)))
      .catch(() => {});
    api("config").then(d=>setPlatformStatus(d.ready?"ready":"unavailable")).catch(()=>setPlatformStatus("unavailable"));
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
          <a href="/guide">Guide</a>
          <a onClick={() => setMenu(false)} href="/browser">Browser</a>
        </nav>
        <div className="row actions">
          <button
            type="button"
            className="icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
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
          Inspect your app.
          <br />
          <em>Trace failing requests.</em>
        </h1>
        <p>
          Start with a URL or public GitHub repository.
          <br className="wide" /> Review HTTP responses, network captures and route handlers.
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

      <section className="auditCapabilities" aria-label="Analysis capabilities">
        <div className="auditCapability"><Gauge size={22} className="orange"/><strong>HTTP-first analysis</strong><small>Status, response time, HTML metadata, redirects and TLS. No browser download required.</small></div>
        <div className="auditCapability"><FolderCode size={22} className="orange"/><strong>Source evidence</strong><small>Dependency inventory, static routes and repository architecture. Optional HAR and runtime capture.</small></div>
        <div className="auditCapability">{platformStatus==="ready"?<CheckCircle2 size={22} className="green"/>:platformStatus==="unavailable"?<CircleAlert size={22} className="orange"/>:<span className="auditDot"/>}<strong>{platformStatus==="ready"?"Backend reachable":platformStatus==="unavailable"?"Backend not ready":"Checking backend"}</strong><small>Live configuration check. Project-specific measurements appear after an audit.</small></div>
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
            Follow a <em>failed request.</em>
          </h2>
        </div>
        <div className="flow">
          <p>
            <strong>1. Connect your project</strong> — add your HTTPS site or a public GitHub repository. For localhost, use Browser Direct or run WingOS locally.
          </p>
          <p>
            <strong>2. Choose a check</strong> — WingOS checks status, latency, SEO metadata,
            security headers, API endpoints, and optional source code routes.
          </p>
          <p>
            <strong>3. Ask Wing AI when configured</strong> — get a prioritized investigation plan and clear fix
            instructions based on your real error evidence.
          </p>
        </div>
      </section>

      <footer>
        <Brand />
        <nav className="row wrap gap" aria-label="Resources">
          <a href="/about">About</a><a href="/guide">Guide</a><a href="/references">References</a>
          <a href="/privacy">Privacy</a><a href="/contact">Contact</a>
        </nav>
        <a className="textLink" href={studioUrl}>
          {logged ? "Open Workspace" : "Create Account"} <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
