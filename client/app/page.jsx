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
  Gauge,
  Send,
  ChevronRight,
  Sun,
  Moon,
} from "lucide-react";
import { Brand, Backdrop } from "../components/Brand";
import GithubCommitPill from "../components/GithubCommitPill";
import HeroSolarChart from "../components/HeroSolarChart";
import { useTheme } from "../components/ThemeProvider";
import { Spotlight } from "../components/Spotlight";
import {
  FaqAccordion,
  GlowPillButton,
  StatusDot,
} from "../components/ui/DesignPrimitives";
import { api } from "../lib/api.mjs";

const features = [
  [
    ShieldCheck,
    "Health, SEO & Security Checks",
    "Scan any live site or local app for HTTP status codes, server speed, missing meta tags, broken links, and TLS certificate health.",
  ],
  [
    Send,
    "Built-in API Testing",
    "Send GET, POST, PUT, PATCH, and DELETE requests with custom headers and JSON bodies to verify endpoints in seconds.",
  ],
  [
    Waypoints,
    "Network & HAR Waterfall",
    "Upload Chrome HAR files or inspect live requests to spot slow, failing, or blocked calls with sensitive tokens redacted.",
  ],
  [
    SquareTerminal,
    "Runtime Error Logs",
    "Review console errors, uncaught exceptions, and warnings captured from your app so bugs never hide in production.",
  ],
  [
    FolderCode,
    "GitHub & Folder Mapping",
    "Connect your GitHub repositories or open a local folder to visualize files, dependencies, and backend route handlers.",
  ],
  [
    Sparkles,
    "AI Root-Cause Assistant",
    "Turn real HTTP timings, status codes, and error evidence into clear next steps and practical fix suggestions.",
  ],
];

const faqItems = [
  {
    q: "Do I need to install anything to inspect a website?",
    a: "No. Paste any public HTTPS URL to run instant HTTP, SEO, and TLS checks straight from the workspace. Browser capture is completely optional.",
  },
  {
    q: "Can I connect private GitHub repositories?",
    a: "Yes. Sign in or link GitHub from your profile, then grant repository access when importing. You can also inspect a local folder without uploading code.",
  },
  {
    q: "Does WingOS test localhost apps?",
    a: "Yes. You can test local development servers directly when running WingOS locally or using the built-in API and folder inspection tools.",
  },
  {
    q: "How does Wing AI diagnose issues?",
    a: "When configured, Wing AI reads your measured response codes, latencies, and captured error summaries to suggest targeted checks without guessing.",
  },
  {
    q: "Are my credentials and tokens kept safe?",
    a: "All OAuth tokens stay server-side. Sensitive headers and secrets are redacted before network logs or reports are displayed or saved.",
  },
];

export default function HomePage() {
  const [menu, setMenu] = useState(false);
  const [logged, setLogged] = useState(false);
  const [platformStatus, setPlatformStatus] = useState("checking");
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    api("session")
      .then((data) => setLogged(Boolean(data.active)))
      .catch(() => {});
    api("config")
      .then((d) => setPlatformStatus(d.ready ? "ready" : "unavailable"))
      .catch(() => setPlatformStatus("unavailable"));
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
          <a onClick={() => setMenu(false)} href="#faq">FAQ</a>
          <a href="/guide">Guide</a>
          <a onClick={() => setMenu(false)} href="/browser">Browser</a>
        </nav>
        <div className="row actions">
          <GithubCommitPill compact className="wide" />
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
            {logged ? "Workspace" : "Sign up"} <ArrowUpRight size={15} />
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
          <span className="tinyDot" /> Developer Diagnostics Workspace <span className="sep" /> Explore tools{" "}
          <ChevronRight size={14} />
        </a>
        <h1>
          Debug faster.
          <br />
          <em>See every request clearly.</em>
        </h1>
        <p>
          Connect a website URL or GitHub repository to check performance, SEO, security,
          <br className="wide" /> API endpoints, and failing requests — all from one calm dashboard.
        </p>
        <div className="row ctas">
          <GlowPillButton href={studioUrl}>
            {logged ? "Open Workspace" : "Get Started"} <ArrowRight size={16} />
          </GlowPillButton>
          {!logged && (
            <a href="/login" className="btn secondary">
              Log in
            </a>
          )}
        </div>
        <HeroSolarChart />
      </section>

      <section className="auditCapabilities" aria-label="Platform capabilities">
        <div className="auditCapability">
          <Gauge size={22} className="orange" />
          <strong>Instant HTTP Checks</strong>
          <small>Measure response status, server latency, redirects, metadata, and TLS health without extra setup.</small>
        </div>
        <div className="auditCapability">
          <FolderCode size={22} className="orange" />
          <strong>Real Code Context</strong>
          <small>Browse your GitHub repositories, packages, and static routes alongside live audit results.</small>
        </div>
        <div className="auditCapability">
          <StatusDot
            state={
              platformStatus === "ready"
                ? "live"
                : platformStatus === "unavailable"
                  ? "error"
                  : "building"
            }
            label={
              platformStatus === "ready"
                ? "API Online"
                : platformStatus === "unavailable"
                  ? "Offline"
                  : "Checking"
            }
          />
          <strong>
            {platformStatus === "ready"
              ? "Ready to inspect"
              : platformStatus === "unavailable"
                ? "Backend unreachable"
                : "Checking connection"}
          </strong>
          <small>Live platform status. Detailed site telemetry appears as soon as you run your first check.</small>
        </div>
      </section>

      <section className="block" id="features">
        <div className="label">
          <Sparkles size={15} /> Core Platform
        </div>
        <h2>
          Built to make web debugging <em>simple.</em>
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
            From URL to root cause <em>in three steps.</em>
          </h2>
        </div>
        <div className="flow">
          <p>
            <strong>1. Add a site or repo</strong> — paste any HTTPS URL, link your GitHub account, or pick a local project folder.
          </p>
          <p>
            <strong>2. Run real checks</strong> — inspect status codes, speed, technical SEO, security headers, API responses, and code routes.
          </p>
          <p>
            <strong>3. Fix with clarity</strong> — review prioritized findings, save snapshots, and ask Wing AI for targeted next steps.
          </p>
        </div>
      </section>

      <section className="block" id="faq">
        <div className="label">
          <ShieldCheck size={15} /> Good to know
        </div>
        <h2>
          Quick answers before you <em>start.</em>
        </h2>
        <FaqAccordion title="Questions about WingOS" items={faqItems} />
      </section>

      <footer>
        <Brand />
        <nav className="row wrap gap" aria-label="Resources">
          <a href="/about">About</a>
          <a href="/guide">Guide</a>
          <a href="/references">References</a>
          <a href="/privacy">Privacy</a>
          <a href="/contact">Contact</a>
        </nav>
        <a className="textLink" href={studioUrl}>
          {logged ? "Open Workspace" : "Create Account"} <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
