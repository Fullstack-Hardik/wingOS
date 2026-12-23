"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Maximize2,
  Minimize2,
  Monitor,
  Smartphone,
  Plus,
  X,
  Search,
  ExternalLink,
  Terminal,
  Box,
  MonitorPlay,
  Globe,
  Power,
  Camera,
  Loader2,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { api } from "../lib/api.mjs";
import { browserTarget } from "../lib/inspect.mjs";

const BOOKMARKS = [
  ["Google", "https://www.google.com"],
  ["GitHub", "https://github.com"],
  ["YouTube", "https://www.youtube.com"],
  ["MDN Docs", "https://developer.mozilla.org"],
  ["Localhost :3000", "http://localhost:3000"],
  ["Localhost :5173", "http://localhost:5173"],
];

function GoogleCseWidget({ cx }) {
  useEffect(() => {
    if (!cx) return;
    const id = "wingos-google-cse";
    if (!document.getElementById(id)) {
      const script = document.createElement("script");
      script.id = id;
      script.async = true;
      script.src = `https://cse.google.com/cse.js?cx=${encodeURIComponent(cx)}`;
      document.head.appendChild(script);
    }
  }, [cx]);

  return (
    <div className="fsCseWrap">
      <div className="gcse-search" />
    </div>
  );
}

export default function FullscreenBrowser({ initialUrl = "" }) {
  const rootRef = useRef(null);
  const frameImgRef = useRef(null);
  const pollRef = useRef(null);
  const activeSessionRef = useRef("");

  const [engine, setEngine] = useState(null);
  const [cseId, setCseId] = useState(
    process.env.NEXT_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || "73a4d030d06bf404f",
  );
  const [auth, setAuth] = useState({ checked: false, active: false, user: null });
  const [session, setSession] = useState(null);
  const [frameSrc, setFrameSrc] = useState("");
  const [omnibox, setOmnibox] = useState(initialUrl || "https://example.com");
  const [mobile, setMobile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [typeText, setTypeText] = useState("");

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    Promise.all([
      api("config").catch(() => null),
      api("session").catch(() => ({ active: false, user: null })),
    ]).then(([cfg, sess]) => {
      setEngine(cfg?.browserEngine || { available: false, label: "Engine unavailable" });
      if (cfg?.googleSearchEngineId) setCseId(cfg.googleSearchEngineId);
      setAuth({ checked: true, active: sess.active, user: sess.user });
    });
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const refreshFrame = useCallback(async (sid) => {
    if (!sid) return;
    try {
      const res = await fetch(
        `/api/browser/frame?sessionId=${encodeURIComponent(sid)}&t=${Date.now()}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setFrameSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      const headerUrl = res.headers.get("X-Wing-Url");
      if (headerUrl) {
        const decoded = decodeURIComponent(headerUrl);
        setOmnibox((cur) => (document.activeElement?.name === "omnibox" ? cur : decoded));
      }
    } catch {}
  }, []);

  const startPolling = useCallback(
    (sid) => {
      stopPolling();
      refreshFrame(sid);
      pollRef.current = setInterval(() => refreshFrame(sid), 1100);
    },
    [refreshFrame, stopPolling],
  );

  useEffect(() => {
    return () => {
      stopPolling();
      if (activeSessionRef.current) {
        fetch(`/api/browser/session?sessionId=${encodeURIComponent(activeSessionRef.current)}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    };
  }, [stopPolling]);

  async function launchSession(targetUrl) {
    if (!auth.active) {
      location.assign("/login?next=/browser");
      return;
    }
    setError("");
    setBusy("Launching fullscreen Chromium…");
    try {
      const vw = mobile ? 390 : Math.min(1600, Math.max(1024, window.innerWidth));
      const vh = mobile ? 844 : Math.min(980, Math.max(640, window.innerHeight - 92));
      const meta = await api("browser/session", {
        url: targetUrl || "https://example.com",
        width: vw,
        height: vh,
      });
      activeSessionRef.current = meta.sessionId;
      setSession(meta);
      setOmnibox(meta.url || targetUrl);
      startPolling(meta.sessionId);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function stopSession() {
    stopPolling();
    const sid = activeSessionRef.current;
    activeSessionRef.current = "";
    setSession(null);
    setFrameSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    if (sid) {
      await api(`browser/session?sessionId=${encodeURIComponent(sid)}`, null, "DELETE").catch(
        () => {},
      );
    }
  }

  async function act(action) {
    if (!session?.sessionId) return;
    setError("");
    try {
      const meta = await api("browser/action", {
        sessionId: session.sessionId,
        action,
      });
      setSession(meta);
      if (["navigate", "newTab", "switchTab"].includes(action.type)) {
        setOmnibox(meta.url || omnibox);
      }
      await refreshFrame(session.sessionId);
    } catch (e) {
      setError(e.message);
    }
  }

  function openStandaloneWindow(url) {
    const w = window.screen.availWidth || 1440;
    const h = window.screen.availHeight || 900;
    window.open(
      url,
      "_blank",
      `noopener,noreferrer,popup=yes,width=${w},height=${h},left=0,top=0`,
    );
  }

  async function handleOmniboxSubmit(e) {
    e.preventDefault();
    setError("");
    let parsed;
    try {
      parsed = browserTarget(omnibox);
    } catch (err) {
      setError(err.message);
      return;
    }
    if (parsed.kind === "empty") return;

    const targetUrl =
      parsed.kind === "url"
        ? parsed.value
        : `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(parsed.value)}`;

    setOmnibox(targetUrl);
    if (session) return act({ type: "navigate", url: targetUrl });
    if (engine?.available && auth.active) return launchSession(targetUrl);
    openStandaloneWindow(targetUrl);
  }

  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await rootRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  }

  function handleCanvasClick(e, isDouble = false) {
    if (!session || !frameImgRef.current) return;
    const rect = frameImgRef.current.getBoundingClientRect();
    const scaleX = session.viewport.width / rect.width;
    const scaleY = session.viewport.height / rect.height;
    const x = Math.round((e.clientX - rect.left) * scaleX);
    const y = Math.round((e.clientY - rect.top) * scaleY);
    act({ type: isDouble ? "dblclick" : "click", x, y });
  }

  function handleWheel(e) {
    if (!session) return;
    e.preventDefault();
    act({ type: "scroll", deltaX: e.deltaX, deltaY: e.deltaY });
  }

  async function handleTypeSubmit(e) {
    e.preventDefault();
    if (!typeText || !session) return;
    const txt = typeText;
    setTypeText("");
    await act({ type: "type", text: txt });
  }

  async function toggleViewport() {
    const next = !mobile;
    setMobile(next);
    if (session) {
      await act({
        type: "resize",
        width: next ? 390 : Math.min(1600, Math.max(1024, window.innerWidth)),
        height: next ? 844 : Math.min(980, Math.max(640, window.innerHeight - 92)),
      });
    }
  }

  function downloadScreenshot() {
    if (!frameSrc) return;
    const a = document.createElement("a");
    a.href = frameSrc;
    a.download = "wingos-browser-capture.jpg";
    a.click();
  }

  useEffect(() => {
    if (initialUrl && auth.checked && auth.active && engine?.available && !session) {
      try {
        const parsed = browserTarget(initialUrl);
        if (parsed.kind === "url") launchSession(parsed.value);
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.checked, engine?.available]);

  return (
    <div className="fsBrowserShell" ref={rootRef}>
      {/* Compact tab & branch bar */}
      <div className="fsTopBar">
        <a href="/workspace" className="fsBranchBtn" title="Switch to Debug Studio">
          <Box size={14} /> Studio
        </a>
        <a href="/youtube" className="fsBranchBtn" title="Switch to YouTube Hub">
          <MonitorPlay size={14} /> YouTube
        </a>
        <div className="fsTabs">
          {session?.tabs?.map((t) => (
            <div key={t.id} className={"fsTab " + (t.active ? "active" : "")}>
              <button
                className="fsTabTitle"
                onClick={() => act({ type: "switchTab", tabId: t.id })}
                title={t.url}
              >
                <Globe size={12} />
                <span>{t.title || t.url || "New Tab"}</span>
              </button>
              {session.tabs.length > 1 && (
                <button
                  className="fsTabClose"
                  aria-label="Close tab"
                  onClick={() => act({ type: "closeTab", tabId: t.id })}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
          {session && (
            <button
              className="fsIconBtn"
              aria-label="New tab"
              onClick={() =>
                act({
                  type: "newTab",
                  url: `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}`,
                })
              }
            >
              <Plus size={14} />
            </button>
          )}
        </div>
        <span className={"fsStatusPill " + (engine?.available ? "ok" : "warn")}>
          {engine?.available ? <ShieldCheck size={12} /> : <AlertCircle size={12} />}
          {session ? "Live Chromium" : engine?.label || "Checking…"}
        </span>
      </div>

      {/* Omnibox toolbar */}
      <form className="fsToolbar" onSubmit={handleOmniboxSubmit}>
        <button
          type="button"
          className="fsIconBtn"
          aria-label="Back"
          disabled={!session}
          onClick={() => act({ type: "back" })}
        >
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          className="fsIconBtn"
          aria-label="Forward"
          disabled={!session}
          onClick={() => act({ type: "forward" })}
        >
          <ArrowRight size={16} />
        </button>
        <button
          type="button"
          className="fsIconBtn"
          aria-label="Reload"
          disabled={!session}
          onClick={() => act({ type: "reload" })}
        >
          <RotateCw size={15} />
        </button>
        <div className="fsOmnibox">
          <Search size={14} className="dim" />
          <input
            name="omnibox"
            value={omnibox}
            onChange={(e) => setOmnibox(e.target.value)}
            placeholder="Enter URL (https://..., localhost:5173) or search WingOS Chrome…"
            aria-label="Browser address bar"
          />
          <button type="submit" className="fsGoBtn">
            {busy ? <Loader2 size={14} className="spin" /> : "Go"}
          </button>
        </div>
        <button
          type="button"
          className="fsIconBtn"
          aria-label="Toggle mobile viewport"
          onClick={toggleViewport}
        >
          {mobile ? <Monitor size={16} /> : <Smartphone size={16} />}
        </button>
        {session && (
          <>
            <button
              type="button"
              className="fsIconBtn"
              aria-label="Save screenshot"
              onClick={downloadScreenshot}
            >
              <Camera size={16} />
            </button>
            <button
              type="button"
              className={"fsIconBtn " + (drawerOpen ? "active" : "")}
              aria-label="Toggle live logs"
              onClick={() => setDrawerOpen((v) => !v)}
            >
              <Terminal size={16} />
            </button>
            <button
              type="button"
              className="fsIconBtn"
              aria-label="End browser session"
              onClick={stopSession}
            >
              <Power size={16} />
            </button>
          </>
        )}
        <button
          type="button"
          className="fsIconBtn"
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={toggleFullscreen}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <button
          type="button"
          className="fsIconBtn"
          aria-label="Open standalone fullscreen window"
          onClick={() => {
            try {
              const p = browserTarget(omnibox);
              openStandaloneWindow(
                p.kind === "url"
                  ? p.value
                  : `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(p.value || "")}`,
              );
            } catch {}
          }}
        >
          <ExternalLink size={16} />
        </button>
      </form>

      {error && (
        <div className="fsErrorBar" role="alert">
          {error}
        </div>
      )}

      {/* Main full-viewport stage (NO iframe for browsing websites!) */}
      <div className="fsStage">
        {session ? (
          <div className={"fsCanvasWrap " + (mobile ? "mobile" : "")}>
            {frameSrc ? (
              <img
                ref={frameImgRef}
                src={frameSrc}
                alt="Live fullscreen Chromium viewport"
                className="fsFrameImg"
                draggable={false}
                onClick={(e) => handleCanvasClick(e, false)}
                onDoubleClick={(e) => handleCanvasClick(e, true)}
                onWheel={handleWheel}
              />
            ) : (
              <div className="fsLoading">
                <Loader2 size={28} className="spin orange" />
                <p>Rendering live page in Chromium…</p>
              </div>
            )}
            <form className="fsKeyBar" onSubmit={handleTypeSubmit}>
              <input
                value={typeText}
                onChange={(e) => setTypeText(e.target.value)}
                placeholder="Type text into focused field and press Type…"
                aria-label="Send keyboard text to browser"
              />
              <button type="submit" className="btn small">
                Type
              </button>
              {["Enter", "Backspace", "Tab", "Escape", "ArrowDown"].map((k) => (
                <button
                  key={k}
                  type="button"
                  className="btn small secondary"
                  onClick={() => act({ type: "key", key: k })}
                >
                  {k === "ArrowDown" ? "↓" : k}
                </button>
              ))}
            </form>
          </div>
        ) : (
          <div className="fsNewTab">
            <div className="fsHero">
              <div className="label">
                <Globe size={14} /> WingOS Chrome · Fullscreen · No iframe
              </div>
              <h1>
                Search &amp; browse <em>fullscreen.</em>
              </h1>
              <p>
                Search with your custom Google Programmable Search Engine below, or launch any URL
                in a real fullscreen Chromium session (never inside an iframe).
              </p>

              {/* User's embedded Google Programmable Search Engine */}
              <GoogleCseWidget cx={cseId} />

              <div className="row ctas">
                {!auth.checked ? (
                  <span className="hint">Checking session…</span>
                ) : !auth.active ? (
                  <a href="/login?next=/browser" className="btn">
                    Sign in to launch live Chromium <ArrowRight size={16} />
                  </a>
                ) : engine?.available ? (
                  <button
                    className="btn"
                    disabled={!!busy}
                    onClick={() => {
                      let url = `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}`;
                      try {
                        const p = browserTarget(omnibox);
                        if (p.kind === "url") url = p.value;
                      } catch {}
                      launchSession(url);
                    }}
                  >
                    {busy ? <Loader2 size={16} className="spin" /> : <Maximize2 size={16} />}
                    {busy || "Start Live Fullscreen Browser"}
                  </button>
                ) : (
                  <button
                    className="btn"
                    onClick={() => openStandaloneWindow(`https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}`)}
                  >
                    Open Fullscreen Standalone Window <ExternalLink size={16} />
                  </button>
                )}
                <a href="/youtube" className="btn secondary">
                  <MonitorPlay size={16} /> Open YouTube Hub
                </a>
              </div>

              {!engine?.available && (
                <div className="fsSetupNote">
                  <strong>Cloud Chromium setup:</strong> Set <code>BROWSER_WS_ENDPOINT</code> on
                  Render for live streamed Chromium. Locally Chrome works automatically via
                  Playwright.
                </div>
              )}

              <div className="fsBookmarks">
                {BOOKMARKS.map(([name, url]) => (
                  <button
                    key={url}
                    className="fsBookmark"
                    onClick={() => {
                      setOmnibox(url);
                      if (engine?.available && auth.active) launchSession(url);
                      else openStandaloneWindow(url);
                    }}
                  >
                    <Globe size={16} className="orange" />
                    <strong>{name}</strong>
                    <span className="mono dim">{url.replace(/^https?:\/\//, "")}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {drawerOpen && session && (
          <aside className="fsDrawer">
            <div className="row spread">
              <strong>Live Browser Logs</strong>
              <button className="textLink" onClick={() => act({ type: "clearLogs" })}>
                Clear
              </button>
            </div>
            <div className="fsDrawerSection">
              <div className="label">Console ({session.console?.length || 0})</div>
              {session.console?.length ? (
                session.console
                  .slice()
                  .reverse()
                  .map((c, i) => (
                    <div key={i} className="fsLogRow mono">
                      <span className="orange">{c.kind}</span> {c.message}
                    </div>
                  ))
              ) : (
                <p className="hint">No warnings or errors captured yet.</p>
              )}
            </div>
            <div className="fsDrawerSection">
              <div className="label">Network ({session.network?.length || 0})</div>
              {session.network?.length ? (
                session.network
                  .slice()
                  .reverse()
                  .map((n, i) => (
                    <div key={i} className="fsLogRow mono">
                      <span className={n.status >= 400 ? "orange" : ""}>{n.status}</span>{" "}
                      {n.method} {n.url}
                    </div>
                  ))
              ) : (
                <p className="hint">No responses captured yet.</p>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
