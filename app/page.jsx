"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Globe,
  Menu,
  X,
  Play,
  SquareTerminal,
  Waypoints,
  FolderCode,
  Sparkles,
  MonitorPlay,
  ChevronRight,
  PanelLeft,
  Activity,
  Braces,
  ScanLine,
  FileJson,
  Box,
  MousePointer2,
} from "lucide-react";
import { Brand, Backdrop } from "../client/Brand";
import { Spotlight } from "../client/Spotlight";
import { api } from "../client/api.mjs";
const features = [
  [
    Globe,
    "Browser",
    "Preview a local or hosted page at desktop and mobile widths.",
  ],
  [
    Waypoints,
    "Network",
    "Check an endpoint or import a DevTools HAR to review timings and HTTP status codes.",
  ],
  [
    SquareTerminal,
    "Console",
    "Connect your app to stream errors, or paste a stack trace from DevTools.",
  ],
  [
    FolderCode,
    "Source code",
    "Match requests to possible Express and Next.js handlers in a selected folder or public repository.",
  ],
  [
    Sparkles,
    "Wing AI",
    "See local checks right away. Ask Gemini about the findings when connected.",
  ],
  [
    MonitorPlay,
    "YouTube",
    "Keep a walkthrough beside your project and open Studio to download your uploads.",
  ],
];
const sample = [
  [
    "GET",
    "/api/catalog",
    200,
    124,
    "12 products returned. The catalog is available.",
  ],
  ["GET", "/api/cart", 200, 86, "The cart loaded before checkout."],
  [
    "POST",
    "/api/checkout",
    500,
    1284,
    "The checkout handler failed after the cart loaded. Check the server log at checkout.ts, line 42.",
  ],
  ["GET", "/assets/logo.svg", 200, 32, "The logo loaded normally."],
];
function Preview() {
  const [active, setActive] = useState(2),
    item = sample[active];
  return (
    <div className="previewWrap" id="preview">
      <div className="preview">
        <div className="previewBar">
          <div className="row gap">
            <PanelLeft size={16} />
            <strong>Workspace</strong>
            <ChevronRight size={13} />
            <Box size={15} />
            Atlas Store
          </div>
          <div className="row gap dim">
            <span className="tinyDot" />
            Interactive sample
          </div>
        </div>
        <div className="previewBody">
          <aside>
            {[
              [Activity, "Overview"],
              [Globe, "Browser"],
              [Waypoints, "Network"],
              [SquareTerminal, "Console"],
              [Braces, "Source code"],
              [Sparkles, "Wing AI"],
            ].map(([Icon, t]) => (
              <a
                key={t}
                href="/demo"
                className={t === "Network" ? "chosen" : ""}
              >
                <Icon size={16} />
                {t}
              </a>
            ))}
          </aside>
          <div className="trace">
            <div className="row spread">
              <strong>Network activity</strong>
              <span className="mono dim">4 requests</span>
            </div>
            <svg
              className="graph"
              aria-label="Sample request activity"
              viewBox="0 0 550 72"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#ef8351" stopOpacity=".4" />
                  <stop offset="1" stopColor="#ef8351" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0 56L32 55L50 46L66 54L93 51L110 40L121 46L140 42L160 44L176 37L191 45L218 43L241 51L265 47L281 33L294 38L305 22L316 40L327 43L346 36L374 39L390 29L408 35L425 8L439 24L451 16L468 35L480 32L501 49L514 43L528 47L550 38V72H0Z"
                fill="url(#fill)"
                stroke="#ef8351"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="425" cy="8" r="4" fill="#fcc6a0" />
            </svg>
            {sample.map(([method, path, status, ms], i) => (
              <button
                className={"traceRow mono " + (active === i ? "picked" : "")}
                onClick={() => setActive(i)}
                key={path}
              >
                <span>{method}</span>
                <span>{path}</span>
                <span className={status > 399 ? "orange" : ""}>{status}</span>
                <span>{ms} ms</span>
              </button>
            ))}
          </div>
          <div className="explain">
            <div className="row gap">
              <Sparkles className="orange" size={17} />
              <strong>Wing AI</strong>
            </div>
            <div className="mono orange">
              {item[2]} · {item[1]}
            </div>
            <p>{item[4]}</p>
            <a className="textLink" href="/demo">
              Open sample <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Home() {
  const [menu, setMenu] = useState(false),
    [logged, setLogged] = useState(false),
    [localOnly, setLocalOnly] = useState(false);
  useEffect(() => {
    api("config")
      .then((data) => setLocalOnly(!data.ready))
      .catch(() => {});
    api("session")
      .then((data) => setLogged(data.active))
      .catch(() => {});
  }, []);
  const account = logged ? "/workspace" : "/login?mode=signup";
  const start = localOnly ? "/inspect" : account;
  return (
    <main className="landing" id="home">
      <Backdrop />
      <header className="nav">
        <Brand />
        <nav className={menu ? "open" : ""}>
          {["Home", "Features", "References", "About", "Contact"].map((x) => (
            <a
              key={x}
              onClick={() => setMenu(false)}
              href={"#" + x.toLowerCase()}
            >
              {x}
            </a>
          ))}
        </nav>
        <div className="row actions">
          {!logged && (
            <a href="/login" className="loginLink">
              Log in
            </a>
          )}
          <a className="btn light small" href={account}>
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
          <span className="tinyDot" /> WingOS 0.4 <span className="sep" />{" "}
          What's inside <ChevronRight size={14} />
        </a>
        <h1>
          Debug your app
          <br />
          <em>in one place.</em>
        </h1>
        <p>
          Follow a failed request from the browser to your code.
          <br className="wide" /> See what went wrong and what to check next.
        </p>
        <div className="row ctas">
          <a className="btn" href={start}>
            {localOnly ? "Inspect a URL" : "Start a project"}{" "}
            <ArrowRight size={17} />
          </a>
          <a href="/demo" className="btn secondary">
            <Play size={14} fill="currentColor" />
            Try the demo
          </a>
        </div>
      </section>
      <Preview />
      <section className="block" id="features">
        <div className="label">
          <ScanLine size={15} /> Workspace tools
        </div>
        <h2>
          From a URL to a <em>line of code.</em>
        </h2>
        <div className="features">
          {features.map(([Icon, title, text]) => (
            <a href={start} key={title}>
              <Spotlight size={330} />
              <Icon size={24} className="orange" />
              <h3>{title}</h3>
              <p>{text}</p>
              <ArrowUpRight size={17} />
            </a>
          ))}
        </div>
      </section>
      <section className="block twocol" id="references">
        <div>
          <div className="label">
            <FileJson size={15} /> References
          </div>
          <h2>
            Developer <em>guides.</em>
          </h2>
        </div>
        <div>
          {[
            [
              "Export a HAR from Chrome",
              "https://developer.chrome.com/docs/devtools/network/reference/#save-as-har",
            ],
            [
              "Understand browser permissions",
              "https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy",
            ],
            [
              "Read the WingOS setup guide",
              "https://github.com/Fullstack-Hardik/wingOS#readme",
            ],
          ].map(([title, url]) => (
            <a
              className="ref row spread"
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {title}
              <ArrowUpRight size={17} />
            </a>
          ))}
        </div>
      </section>
      <section className="block twocol" id="about">
        <div>
          <div className="label">
            <MousePointer2 size={15} /> About WingOS
          </div>
          <h2>
            Built by <em>Hardik Yadav.</em>
          </h2>
        </div>
        <div>
          <p>
            WingOS is a browser-based workspace for developers working on their
            own apps. Start with a URL and add a network capture or source
            folder when you need more context.
          </p>
          <p>
            Signed-in projects save their name and URL. Temporary sessions stay
            in this tab. Imported logs and code stay in this tab. Gemini
            receives counts, status codes and your question only when you choose
            to ask.
          </p>
        </div>
      </section>
      <footer id="contact">
        <Brand />
        <span>© 2026 WingOS</span>
        <a
          className="textLink"
          href="https://github.com/Fullstack-Hardik/wingOS/issues/new"
          target="_blank"
          rel="noreferrer"
        >
          Contact via GitHub <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
