"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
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
  Sparkles,
  Newspaper,
  History,
  Send,
  Play,
  Download,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { Button } from "./ui/button";
import { api } from "../lib/api.mjs";
import { browserTarget } from "../lib/inspect.mjs";
import { Backdrop } from "./Brand";
import { Spotlight } from "./Spotlight";

const HISTORY_KEY = "wingos_personal_history_v1";

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function computeTopInterests(items) {
  const counts = {};
  for (const item of items) {
    const words = String(item.label || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          ![
            "the",
            "and",
            "for",
            "with",
            "http",
            "https",
            "www",
            "com",
          ].includes(w),
      );
    for (const w of words.slice(0, 4)) {
      counts[w] = (counts[w] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([topic, count]) => ({ topic, count }));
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
  const [auth, setAuth] = useState({
    checked: false,
    active: false,
    user: null,
  });
  const [session, setSession] = useState(null);
  const [frameSrc, setFrameSrc] = useState("");
  const [omnibox, setOmnibox] = useState(initialUrl || "");
  const [mobile, setMobile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [typeText, setTypeText] = useState("");

  // Unified YouTube + News + History state
  const [ytResults, setYtResults] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);
  const [dlError, setDlError] = useState("");
  const [downloads, setDownloads] = useState(null);
  const [newsArticles, setNewsArticles] = useState([]);
  const [history, setHistory] = useState([]);
  const [activeQuery, setActiveQuery] = useState("");

  // AI Bot state
  const [aiMessages, setAiMessages] = useState([]);
  const [aiInput, setAiInput] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const topInterests = useMemo(() => computeTopInterests(history), [history]);

  useEffect(() => {
    setHistory(loadHistory());
    const onFsChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const recordHistory = useCallback((kind, label, meta = "") => {
    const entry = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      kind,
      label: String(label || "").slice(0, 140),
      meta: String(meta || "").slice(0, 240),
      time: Date.now(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 80);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    Promise.all([
      api("config").catch(() => null),
      api("session").catch(() => ({ active: false, user: null })),
    ]).then(([cfg, sess]) => {
      setEngine(cfg?.browserEngine || { available: false });
      if (cfg?.googleSearchEngineId) setCseId(cfg.googleSearchEngineId);
      setAuth({ checked: true, active: sess.active, user: sess.user });
      if (sess.active) {
        const interests = computeTopInterests(loadHistory());
        const feedTopic = interests[0]?.topic || "technology";
        api(`news?q=${encodeURIComponent(feedTopic)}&limit=6`)
          .then((d) => setNewsArticles(d.articles || []))
          .catch(() => {});
        api(`youtube/search?q=${encodeURIComponent(feedTopic)}`)
          .then((d) => setYtResults((d.videos || []).slice(0, 8)))
          .catch(() => {});
      }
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
        setOmnibox((cur) =>
          document.activeElement?.name === "omnibox" ? cur : decoded,
        );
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
        fetch(
          `/api/browser/session?sessionId=${encodeURIComponent(activeSessionRef.current)}`,
          {
            method: "DELETE",
          },
        ).catch(() => {});
      }
    };
  }, [stopPolling]);

  async function launchSession(targetUrl) {
    if (!auth.active) {
      location.assign("/login?next=/browser");
      return;
    }
    setError("");
    setActiveVideo(null);
    setBusy("Launching live Chromium…");
    try {
      const vw = mobile
        ? 390
        : Math.min(1600, Math.max(1024, window.innerWidth));
      const vh = mobile
        ? 844
        : Math.min(980, Math.max(640, window.innerHeight - 92));
      const meta = await api("browser/session", {
        url: targetUrl || "https://www.google.com",
        width: vw,
        height: vh,
      });
      activeSessionRef.current = meta.sessionId;
      setSession(meta);
      setOmnibox(meta.url || targetUrl);
      recordHistory("browse", meta.url || targetUrl, targetUrl);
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
      await api(
        `browser/session?sessionId=${encodeURIComponent(sid)}`,
        null,
        "DELETE",
      ).catch(() => {});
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
    recordHistory("browse", url, url);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function runUnifiedSearch(query) {
    const q = query.trim();
    if (!q) return;
    setActiveQuery(q);
    recordHistory("search", q);
    if (!auth.active) {
      openStandaloneWindow(
        `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(q)}`,
      );
      return;
    }
    setBusy("Searching YouTube & News…");
    try {
      const [yt, nw] = await Promise.all([
        api(`youtube/search?q=${encodeURIComponent(q)}`).catch(() => ({
          videos: [],
        })),
        api(`news?q=${encodeURIComponent(q)}&limit=6`).catch(() => ({
          articles: [],
        })),
      ]);
      setYtResults((yt.videos || []).slice(0, 8));
      setNewsArticles(nw.articles || []);
    } finally {
      setBusy("");
    }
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

    if (parsed.kind === "url") {
      if (session) return act({ type: "navigate", url: parsed.value });
      if (engine?.available && auth.active) return launchSession(parsed.value);
      openStandaloneWindow(parsed.value);
      return;
    }

    if (session) {
      return act({
        type: "navigate",
        url: `https://cse.google.com/cse?cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(parsed.value)}`,
      });
    }
    await runUnifiedSearch(parsed.value);
  }

  async function requestDownload(videoId) {
    setDlError("");
    setDownloads(null);
    if (!auth.active) {
      setDlError("Sign in to fetch downloads.");
      return;
    }
    try {
      const data = await api("youtube/download", { id: videoId });
      setDownloads(data);
    } catch (e) {
      setDlError(e.message);
    }
  }

  async function askAiBot(e) {
    e.preventDefault();
    const q = aiInput.trim();
    if (!q || aiBusy) return;
    if (!auth.active) {
      location.assign("/login?next=/browser");
      return;
    }
    setAiBusy(true);
    setAiInput("");
    recordHistory("ai", q);
    const interestNote = topInterests.length
      ? ` User interests: ${topInterests.map((i) => i.topic).join(", ")}.`
      : "";
    try {
      const data = await api("explain", {
        question: q + interestNote,
        includeNews: true,
        newsQuery: activeQuery || topInterests[0]?.topic || "technology",
        summary: {
          requests: history.length,
          failed: 0,
          slow: 0,
          errors: 0,
          routes: 0,
          notes: 0,
          statuses: [],
        },
      });
      setAiMessages((prev) => [
        ...prev,
        { q, a: data.answer, newsUsed: data.newsUsed },
      ]);
    } catch (err) {
      setAiMessages((prev) => [...prev, { q, a: err.message, error: true }]);
    } finally {
      setAiBusy(false);
    }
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

  function clearHistory() {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {}
  }

  return (
    <div className="fsBrowserShell" ref={rootRef}>
      {/* Top tab & tool bar */}
      <div className="fsTopBar">
        <a href="/workspace" className="fsBranchBtn" title="Back to Projects">
          <Box size={14} /> Studio
        </a>
        <a href="/youtube" className="fsBranchBtn" title="Full YouTube Hub">
          <MonitorPlay size={14} /> YouTube
        </a>
        <div className="fsTabs">
          {session?.tabs?.map((t) => (
            <div key={t.id} className={"fsTab " + (t.active ? "active" : "")}>
              <button
                className="fsTabTitle"
                onClick={() => act({ type: "switchTab", tabId: t.id })}
              >
                <Globe size={12} />
                <span>{t.title || t.url || "Tab"}</span>
              </button>
              {session.tabs.length > 1 && (
                <button
                  className="fsTabClose"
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
        <button
          type="button"
          className={"fsBranchBtn " + (aiOpen ? "active" : "")}
          onClick={() => setAiOpen((v) => !v)}
        >
          <Sparkles size={14} className="orange" /> AI Bot
        </button>
      </div>

      {/* Omnibox */}
      <form className="fsToolbar" onSubmit={handleOmniboxSubmit}>
        <button
          type="button"
          className="fsIconBtn"
          disabled={!session}
          onClick={() => act({ type: "back" })}
        >
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          className="fsIconBtn"
          disabled={!session}
          onClick={() => act({ type: "forward" })}
        >
          <ArrowRight size={16} />
        </button>
        <button
          type="button"
          className="fsIconBtn"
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
            placeholder="Search web, YouTube & news — or enter any URL…"
            aria-label="Unified search bar"
          />
          <button type="submit" className="fsGoBtn">
            {busy ? <Loader2 size={14} className="spin" /> : "Search"}
          </button>
        </div>
        <button
          type="button"
          className="fsIconBtn"
          onClick={() => setMobile((m) => !m)}
          title="Toggle viewport"
        >
          {mobile ? <Monitor size={16} /> : <Smartphone size={16} />}
        </button>
        {session && (
          <>
            <button
              type="button"
              className="fsIconBtn"
              onClick={() => {
                if (!frameSrc) return;
                const a = document.createElement("a");
                a.href = frameSrc;
                a.download = "wingos-capture.jpg";
                a.click();
              }}
            >
              <Camera size={16} />
            </button>
            <button
              type="button"
              className={"fsIconBtn " + (drawerOpen ? "active" : "")}
              onClick={() => setDrawerOpen((v) => !v)}
            >
              <Terminal size={16} />
            </button>
            <button type="button" className="fsIconBtn" onClick={stopSession}>
              <Power size={16} />
            </button>
          </>
        )}
        <button type="button" className="fsIconBtn" onClick={toggleFullscreen}>
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </form>

      {error && <div className="fsErrorBar">{error}</div>}

      <div className="fsStage">
        {session ? (
          <div className={"fsCanvasWrap " + (mobile ? "mobile" : "")}>
            {frameSrc ? (
              <img
                ref={frameImgRef}
                src={frameSrc}
                alt="Live browser"
                className="fsFrameImg"
                draggable={false}
                onClick={(e) => handleCanvasClick(e, false)}
                onDoubleClick={(e) => handleCanvasClick(e, true)}
                onWheel={(e) => {
                  e.preventDefault();
                  act({ type: "scroll", deltaX: e.deltaX, deltaY: e.deltaY });
                }}
              />
            ) : (
              <div className="fsLoading">
                <Loader2 size={28} className="spin orange" />
                <p>Loading live browser…</p>
              </div>
            )}
            <form
              className="fsKeyBar"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!typeText) return;
                const txt = typeText;
                setTypeText("");
                await act({ type: "type", text: txt });
              }}
            >
              <input
                value={typeText}
                onChange={(e) => setTypeText(e.target.value)}
                placeholder="Type into focused field…"
              />
              <button type="submit" className="btn small">
                Type
              </button>
              {["Enter", "Backspace", "Tab", "Escape"].map((k) => (
                <button
                  key={k}
                  type="button"
                  className="btn small secondary"
                  onClick={() => act({ type: "key", key: k })}
                >
                  {k}
                </button>
              ))}
            </form>
          </div>
        ) : (
          <div className="fsUnifiedHome">
            <Backdrop />
            <div className="fsUnifiedInner">
              <div className="fsUnifiedHero">
                <div className="label">
                  <Sparkles size={14} /> Wing Browser
                </div>
                <h1>
                  Search the <em>web.</em>
                </h1>
                <p className="dim">
                  Search history stays on this device. Avoid entering secrets.
                </p>
                <form className="wingSearch" onSubmit={handleOmniboxSubmit}>
                  <Search size={18} />
                  <input
                    aria-label="Search or enter URL"
                    value={omnibox}
                    onChange={(e) => setOmnibox(e.target.value)}
                    placeholder="Search or enter a website"
                  />
                  <Button type="submit">Go</Button>
                </form>
                <div className="quickSites">
                  {Object.entries({
                    GitHub: "github.com",
                    MDN: "developer.mozilla.org",
                    "Stack Overflow": "stackoverflow.com",
                    npm: "www.npmjs.com",
                  }).map(([name, site]) => (
                    <Button
                      type="button"
                      variant="outline"
                      key={name}
                      onClick={() => openStandaloneWindow("https://" + site)}
                    >
                      <Globe size={15} />
                      {name}
                    </Button>
                  ))}
                </div>
                {!engine?.available && (
                  <p className="hint">Sites open in a new browser tab.</p>
                )}
                {activeQuery && (
                  <a
                    className="textLink"
                    target="_blank"
                    rel="noreferrer"
                    href={
                      "https://www.google.com/search?q=" +
                      encodeURIComponent(activeQuery)
                    }
                  >
                    Web results for {activeQuery} ↗
                  </a>
                )}
                {topInterests.length > 0 && (
                  <div className="interestChips">
                    <span className="mono dim">
                      <TrendingUp
                        size={12}
                        style={{ display: "inline", marginRight: 4 }}
                      />
                      Your interests:
                    </span>
                    {topInterests.map((item) => (
                      <button
                        key={item.topic}
                        className="pillBtn active"
                        onClick={() => {
                          setOmnibox(item.topic);
                          runUnifiedSearch(item.topic);
                        }}
                      >
                        {item.topic}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline YouTube Video Player when user picks a suggestion */}
              {activeVideo && (
                <div className="surface ytTheater" style={{ marginBottom: 22 }}>
                  <div className="ytPlayerWrap">
                    <iframe
                      className="player"
                      title={activeVideo.title}
                      src={`https://www.youtube-nocookie.com/embed/${activeVideo.id}?rel=0&modestbranding=1`}
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  </div>
                  <div className="pad row spread stack gap">
                    <div>
                      <strong>{activeVideo.title}</strong>
                      <p className="mono dim">{activeVideo.channel}</p>
                    </div>
                    <div className="row gap">
                      <button
                        className="btn small"
                        onClick={() => requestDownload(activeVideo.id)}
                      >
                        <Download size={14} /> Download
                      </button>
                      <button
                        className="btn small secondary"
                        onClick={() => {
                          setActiveVideo(null);
                          setDownloads(null);
                          setDlError("");
                        }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  {dlError && (
                    <div className="alert" style={{ margin: "0 20px 16px" }}>
                      {dlError}
                    </div>
                  )}
                  {downloads?.formats?.length > 0 && (
                    <div
                      className="ytFormatList"
                      style={{ padding: "0 20px 20px" }}
                    >
                      {downloads.formats.map((f, i) => (
                        <a
                          key={i}
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="ytFormatItem"
                        >
                          <strong>{f.quality}</strong>
                          <span className="mono dim">{f.mimeType}</span>
                          <Download size={13} className="orange" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="fsUnifiedGrid">
                {/* YouTube Suggestions */}
                <section className="surface pad flow">
                  <div className="row spread">
                    <h2 className="row gap">
                      <MonitorPlay size={18} className="orange" /> YouTube
                      Suggestions
                    </h2>
                    <a href="/youtube" className="textLink">
                      Full hub <ExternalLink size={13} />
                    </a>
                  </div>
                  {ytResults.length ? (
                    <div className="ytMiniGrid">
                      {ytResults.map((v) => (
                        <button
                          key={v.id}
                          className="ytMiniCard"
                          onClick={() => {
                            setActiveVideo(v);
                            setDownloads(null);
                            setDlError("");
                            recordHistory("youtube", v.title, v.id);
                          }}
                        >
                          <Spotlight size={200} />
                          <img src={v.thumbnail} alt="" />
                          <div>
                            <strong>{v.title}</strong>
                            <small className="mono dim">
                              {v.channel} {v.duration ? `· ${v.duration}` : ""}
                            </small>
                          </div>
                          <Play size={16} className="orange ytMiniPlay" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="hint">
                      {auth.active
                        ? "Search any topic above to see personalized YouTube video suggestions."
                        : "Sign in to load personalized YouTube suggestions and news."}
                    </p>
                  )}
                </section>

                {/* Live News & Personal History */}
                <div className="flow">
                  <section className="surface pad flow">
                    <h2 className="row gap">
                      <Newspaper size={18} className="orange" /> Related news
                    </h2>
                    {newsArticles.length ? (
                      <div className="newsMiniList">
                        {newsArticles.slice(0, 5).map((a, idx) => (
                          <a
                            key={idx}
                            href={a.link}
                            target="_blank"
                            rel="noreferrer"
                            className="newsMiniItem"
                            onClick={() =>
                              recordHistory("news", a.title, a.link)
                            }
                          >
                            <strong>{a.title}</strong>
                            <span className="mono dim">{a.source}</span>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="hint">
                        Live news tailored to your searches appears here.
                      </p>
                    )}
                  </section>

                  <section className="surface pad flow">
                    <div className="row spread">
                      <h2 className="row gap">
                        <History size={18} className="orange" /> Your History
                      </h2>
                      {history.length > 0 && (
                        <button
                          className="icon"
                          aria-label="Clear history"
                          onClick={clearHistory}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    {history.length ? (
                      <div className="histList">
                        {history.slice(0, 8).map((h) => (
                          <div key={h.id} className="histRow mono">
                            <span className="orange">{h.kind}</span>
                            <span>{h.label}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="hint">
                        Your searches and watched videos train your suggestions
                        locally.
                      </p>
                    )}
                  </section>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AI Bot Side Drawer */}
        {aiOpen && (
          <aside className="fsDrawer">
            <div className="row spread">
              <strong className="row gap">
                <Sparkles size={15} className="orange" /> Wing AI Bot
              </strong>
              <button className="icon" onClick={() => setAiOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="aiChatList">
              {aiMessages.length ? (
                aiMessages.map((m, i) => (
                  <div key={i} className="aiBubble">
                    <div className="aiQ">{m.q}</div>
                    <div className={"aiA " + (m.error ? "orange" : "")}>
                      {m.a}
                    </div>
                  </div>
                ))
              ) : (
                <p className="hint">
                  Chat with Wing AI about anything you search, news, or videos.
                  Your top interests are used to personalize answers.
                </p>
              )}
            </div>
            <form className="aiChatForm" onSubmit={askAiBot}>
              <input
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Ask Wing AI anything…"
                disabled={aiBusy}
              />
              <button
                className="btn small"
                disabled={aiBusy || !aiInput.trim()}
              >
                {aiBusy ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Send size={14} />
                )}
              </button>
            </form>
          </aside>
        )}

        {drawerOpen && session && (
          <aside className="fsDrawer">
            <div className="row spread">
              <strong>Live Logs</strong>
              <button
                className="textLink"
                onClick={() => act({ type: "clearLogs" })}
              >
                Clear
              </button>
            </div>
            <div className="fsDrawerSection">
              <div className="label">
                Console ({session.console?.length || 0})
              </div>
              {session.console
                ?.slice(-20)
                .reverse()
                .map((c, i) => (
                  <div key={i} className="fsLogRow mono">
                    <span className="orange">{c.kind}</span> {c.message}
                  </div>
                ))}
            </div>
            <div className="fsDrawerSection">
              <div className="label">
                Network ({session.network?.length || 0})
              </div>
              {session.network
                ?.slice(-25)
                .reverse()
                .map((n, i) => (
                  <div key={i} className="fsLogRow mono">
                    <span className={n.status >= 400 ? "orange" : ""}>
                      {n.status}
                    </span>{" "}
                    {n.method} {n.url}
                  </div>
                ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
