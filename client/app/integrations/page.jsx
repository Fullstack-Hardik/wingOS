"use client";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Shield,
  Sparkles,
  Globe,
  MonitorPlay,
  Newspaper,
} from "lucide-react";
import { TopNav } from "../../components/TopNav";
import { api } from "../../lib/api.mjs";

const GROUPS = [
  {
    title: "Authentication & Database",
    icon: Shield,
    items: [
      { key: "google", name: "Google OAuth Login", env: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET", purpose: "Sign in with Google account" },
      { key: "github", name: "GitHub OAuth Login", env: "GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET", purpose: "Sign in with GitHub account" },
      { key: "email", name: "Email & Password Auth", env: "Built-in (SQLite / Postgres / MongoDB)", purpose: "Direct account signup & login" },
    ],
  },
  {
    title: "Groq Dual-Agent AI (Planner + Writer)",
    icon: Sparkles,
    items: [
      { key: "groqPlanner", name: "Groq Planner Agent", env: "GROQ_PLANNER_API_KEY", purpose: "Step 1: Evidence analysis & root-cause plan" },
      { key: "groqWriter", name: "Groq Writer Agent", env: "GROQ_WRITER_API_KEY", purpose: "Step 2: Final diagnostic answer & fix guide" },
    ],
  },
  {
    title: "RapidAPI (News Context & Postman Hub)",
    icon: Newspaper,
    items: [
      { key: "news", name: "Real-Time World & Tech News", env: "RAPIDAPI_KEY (real-time-news-data.p.rapidapi.com)", purpose: "Daily & random news context for Wing AI" },
      { key: "postman", name: "RapidAPI Hub — Postman", env: "RAPIDAPI_KEY (postman6.p.rapidapi.com)", purpose: "Postman Hub proxy inside Debug Studio" },
    ],
  },
  {
    title: "WingOS Browser Branch",
    icon: Globe,
    items: [
      { key: "googleSearch", name: "Google Programmable Search", env: "GOOGLE_SEARCH_ENGINE_ID=73a4d030d06bf404f", purpose: "Embedded search engine inside /browser" },
      { key: "browserEngine", name: "Fullscreen Chromium Engine", env: "Local Chrome auto · BROWSER_WS_ENDPOINT on cloud", purpose: "Live non-iframe fullscreen browser" },
    ],
  },
  {
    title: "WingOS YouTube Branch",
    icon: MonitorPlay,
    items: [
      { key: "youtubeData", name: "YouTube Data API v3", env: "YOUTUBE_DATA_API_KEY", purpose: "Video search, metadata, duration & stats" },
      { key: "youtubeDownload", name: "YouTube Download API Key", env: "YOUTUBE_DOWNLOAD_API_KEY (+ YOUTUBE_DOWNLOAD_API_URL)", purpose: "Server-side download links adapter" },
    ],
  },
];

export default function IntegrationsPage() {
  const [cfg, setCfg] = useState(null);
  const [user, setUser] = useState(null);

  useEffect(() => {
    api("config").then(setCfg).catch(() => {});
    api("session").then((s) => setUser(s.user)).catch(() => {});
  }, []);

  return (
    <main className="hubPage">
      <TopNav active="integrations" user={user} />
      <div className="hubContainer">
        <div className="hubHead row spread gap">
          <div>
            <div className="label">System Configuration</div>
            <h1>
              Active <em>Integrations</em>
            </h1>
            <p className="dim">
              Only the APIs WingOS actually uses — zero Gemini, zero extra bloat. Secrets stay
              strictly server-side.
            </p>
          </div>
          {cfg && (
            <div className="surface pad" style={{ minWidth: 240 }}>
              <div className="mono dim">Database mode</div>
              <strong style={{ fontSize: 18, display: "block", marginTop: 4 }}>
                {cfg.dbMode === "sqlite"
                  ? "Local SQLite (.wingos)"
                  : cfg.dbMode === "postgres"
                    ? "PostgreSQL"
                    : cfg.dbMode === "mongodb"
                      ? "MongoDB"
                      : "Unconfigured"}
              </strong>
              <span className="mono dim" style={{ fontSize: 11 }}>
                Auth origin: {cfg.origin}
              </span>
            </div>
          )}
        </div>

        {cfg && !cfg.ready && (
          <div className="alert">
            <strong>Action required for authentication:</strong>{" "}
            {(cfg.missingAuth || []).join(" · ")}
          </div>
        )}

        <div className="intGroups">
          {GROUPS.map(({ title, icon: Icon, items }) => (
            <section key={title} className="surface pad flow">
              <h2 className="row gap">
                <Icon size={18} className="orange" /> {title}
              </h2>
              <div className="intGrid">
                {items.map((item) => {
                  const ok = Boolean(cfg?.providers?.[item.key]);
                  return (
                    <article key={item.key} className="intCard">
                      <div className="row spread gap">
                        <strong>{item.name}</strong>
                        <span className={"statusPill " + (ok ? "ok" : "warn")}>
                          {ok ? (
                            <>
                              <CheckCircle2 size={12} /> Connected
                            </>
                          ) : (
                            <>
                              <AlertCircle size={12} /> Missing
                            </>
                          )}
                        </span>
                      </div>
                      <p className="dim">{item.purpose}</p>
                      <code className="intEnv">{item.env}</code>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
