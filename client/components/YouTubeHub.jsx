"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  ThumbsUp,
  Share2,
  Search,
  Play,
  Download,
  ExternalLink,
  ListPlus,
  Trash2,
  Maximize2,
  Clock,
  Eye,
  Loader2,
  AlertCircle,
  Compass,
} from "lucide-react";
import { TopNav } from "./TopNav";
import { api } from "../lib/api.mjs";
import { videoID } from "../lib/inspect.mjs";

const starterVideos = [
  [
    "PkZNo7MFNFg",
    "Learn JavaScript - Full Course for Beginners",
    "freeCodeCamp.org",
  ],
  ["G3e-cpL7ofc", "HTML & CSS Full Course - Beginner to Pro", "SuperSimpleDev"],
  [
    "rfscVS0vtbw",
    "Learn Python - Full Course for Beginners",
    "freeCodeCamp.org",
  ],
  [
    "RGOj5yH7evk",
    "Git and GitHub for Beginners - Crash Course",
    "freeCodeCamp.org",
  ],
].map(([id, title, channel]) => ({ id, title, channel }));
function formatViews(n) {
  if (!n) return "—";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M views";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K views";
  return n + " views";
}

export default function YouTubeHub() {
  const [config, setConfig] = useState(null);
  const [auth, setAuth] = useState({
    checked: false,
    active: false,
    user: null,
  });
  const [query, setQuery] = useState("");
  const [directUrl, setDirectUrl] = useState("");
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(null);
  const [queue, setQueue] = useState([]);
  const [downloads, setDownloads] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [dlError, setDlError] = useState("");

  const [likes, setLikes] = useState([]),
    [topic, setTopic] = useState("For you"),
    [notice, setNotice] = useState("");
  const request = useRef(0);
  const library = auth.user?.id ? "wing.video." + auth.user.id : auth.checked ? "wing.video.guest" : null;
  useEffect(() => {
    Promise.all([
      api("config").catch(() => null),
      api("session").catch(() => ({ active: false, user: null })),
    ]).then(([cfg, sess]) => {
      setConfig(cfg);
      setAuth({ checked: true, active: sess.active, user: sess.user });
    });
  }, []);

  useEffect(() => {
    if (!library) return;
    try {
      const saved = JSON.parse(localStorage.getItem(library) || "{}");
      setQueue(saved.queue || []);
      setLikes(saved.likes || []);
    } catch {}
    if(auth.active) search("Web development coding tutorial", "For you");
    else {setTopic("Coding essentials");setResults(starterVideos)}
  }, [library]);
  useEffect(() => {
    if (library)
      try {
        localStorage.setItem(
          library,
          JSON.stringify({
            queue: queue.slice(0, 40),
            likes: likes.slice(0, 100),
          }),
        );
      } catch {}
  }, [queue, likes, library]);
  async function share() {
    const url = "https://youtu.be/" + active.id;
    try {
      if (navigator.share) await navigator.share({ title: active.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Link copied");
      }
    } catch (e) {
      if (e.name !== "AbortError") setNotice(url);
    }
  }
  async function selectVideo(videoOrId) {
    setError("");
    setDlError("");
    setDownloads(null);
    const id = typeof videoOrId === "string" ? videoOrId : videoOrId.id;
    const base =
      typeof videoOrId === "string"
        ? {
            id,
            title: `Video (${id})`,
            channel: "",
            description: "",
            views: 0,
            duration: "",
          }
        : videoOrId;
    setActive(base);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (auth.active && config?.providers?.youtubeData) {
      try {
        const data = await api(`youtube/video?id=${encodeURIComponent(id)}`);
        if (data.video) setActive((old) => (old?.id === id ? data.video : old));
      } catch {}
    }
  }

  async function handleSearch(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setError("");
    search(query.trim(), "Search results");
  }
  async function search(q, label) {
    if(!auth.active){setError("Sign in to search for more videos.");return}
    const id = ++request.current;
    setTopic(label);
    setError("");
    setBusy("search");
    try {
      const data = await api("youtube/search?q=" + encodeURIComponent(q));
      if (id !== request.current) return;
      if (!data.videos?.length && label === "For you") throw Error();
      setResults(data.videos || []);
      if (!data.videos?.length) setError("No videos found.");
    } catch {
      if (id === request.current && label === "For you") {
        setTopic("Coding essentials");
        setResults(starterVideos);
      } else if (id === request.current) {
        setResults([]);
        setError("Videos are unavailable right now. Try a direct link.");
      }
    } finally {
      if (id === request.current) setBusy("");
    }
  }

  async function handleDirectPlay(e) {
    e.preventDefault();
    const id = videoID(directUrl);
    if (!id) {
      setError("Enter a valid YouTube URL or 11-character video ID.");
      return;
    }
    await selectVideo(id);
  }

  async function fetchDownloads() {
    if (!active?.id) return;
    setDlError("");
    setDownloads(null);
    if (!auth.active) {
      setDlError("Sign in to request download formats.");
      return;
    }
    setBusy("download");
    try {
      const data = await api("youtube/download", { id: active.id });
      setDownloads(data);
    } catch (err) {
      setDlError(err.message);
    } finally {
      setBusy("");
    }
  }

  function addToQueue(v) {
    setQueue((prev) => (prev.some((x) => x.id === v.id) ? prev : [...prev, v]));
  }

  const ytDlReady = Boolean(config?.providers?.youtubeDownloadReady);

  return (
    <main className="hubPage">
      <TopNav active="youtube" user={auth.user} />

      <div className="hubContainer">
        <div className="hubHead row spread gap">
          <div>
            <div className="label">Developer library</div>
            <h1>
              YouTube <em>Library</em>
            </h1>
            <p className="dim">
              Paste a video link to start watching or search for a tutorial.
              Select another video to build your queue.
            </p>
          </div>
        </div>
        <div className="ytControls surface pad">
          <form className="ytForm" onSubmit={handleSearch}>
            <Search size={16} className="dim" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search YouTube videos…"
              aria-label="Search YouTube"
            />
            <button className="btn small" disabled={busy === "search"}>
              {busy === "search" ? (
                <Loader2 size={14} className="spin" />
              ) : (
                "Search"
              )}
            </button>
          </form>
          <form className="ytForm" onSubmit={handleDirectPlay}>
            <Play size={15} className="orange" />
            <input
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="Or paste YouTube link / 11-char ID…"
              aria-label="Direct YouTube URL"
            />
            <button className="btn small secondary">Load</button>
          </form>
        </div>

        <div className="quickSites">
          {Object.entries({
            "For you": "Web development coding tutorial",
            React: "React TypeScript tutorial",
            Backend: "Node.js API tutorial",
            Python: "Python programming tutorial",
            Git: "Git and GitHub tutorial",
          }).map(([name, q]) => (
            <button
              key={name}
              className={"btn small " + (topic === name ? "" : "secondary")}
              onClick={() => search(q, name)}
            >
              {name}
            </button>
          ))}
          <button
            className="btn small secondary"
            onClick={() => {
              request.current++;
              setBusy("");
              setError("");
              setTopic("Liked");
            }}
          >
            Liked ({likes.length})
          </button>
        </div>
        {error && (
          <div className="alert" role="alert">
            <AlertCircle
              size={15}
              style={{ display: "inline", marginRight: 6 }}
            />
            {error} {!auth.active&&<a href="/login?next=/youtube">Sign in</a>}
          </div>
        )}

        <div className="ytGrid">
          <section className="ytMain">
            {active ? (
              <div className="surface ytTheater">
                <div className="ytPlayerWrap">
                  <iframe
                    className="player"
                    title={active.title || "YouTube player"}
                    src={`https://www.youtube-nocookie.com/embed/${active.id}?rel=0&modestbranding=1`}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
                <div className="pad flow">
                  <div className="row spread gap stack">
                    <div>
                      <h2>{active.title}</h2>
                      <p className="mono dim">
                        {active.channel ? `${active.channel} · ` : ""}
                        {active.duration ? `${active.duration} · ` : ""}
                        {active.views
                          ? formatViews(active.views)
                          : `ID: ${active.id}`}
                      </p>
                    </div>
                    <div className="row gap wrap">
                      <button
                        className="btn small secondary"
                        aria-pressed={likes.some((v) => v.id === active.id)}
                        onClick={() => {
                          const liked = likes.some((v) => v.id === active.id);
                          setLikes(
                            liked
                              ? likes.filter((v) => v.id !== active.id)
                              : [active, ...likes].slice(0, 100),
                          );
                          setNotice(
                            liked
                              ? "Removed from likes"
                              : "Liked in WingOS on this device",
                          );
                        }}
                      >
                        <ThumbsUp size={15} />{" "}
                        {likes.some((v) => v.id === active.id)
                          ? "Liked"
                          : "Like"}
                      </button>
                      <button className="btn small secondary" onClick={share}>
                        <Share2 size={15} /> Share
                      </button>
                      <button
                        className="btn small secondary"
                        onClick={() => addToQueue(active)}
                      >
                        <ListPlus size={14} /> Queue
                      </button>
                      {ytDlReady && (
                        <button
                          className="btn small"
                          disabled={busy === "download"}
                          onClick={fetchDownloads}
                        >
                          {busy === "download" ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <Download size={14} />
                          )}
                          Get Download Links
                        </button>
                      )}
                      <small role="status">{notice}</small>
                    </div>
                  </div>
                  {active.description && (
                    <p className="ytDesc">{active.description}</p>
                  )}

                  {dlError && (
                    <div className="alert" role="alert">
                      {dlError}
                    </div>
                  )}

                  {downloads && (
                    <div className="surface pad ytDownloads">
                      <h3>Available Download Formats</h3>
                      {downloads.formats?.length ? (
                        <div className="ytFormatList">
                          {downloads.formats.map((f, i) => (
                            <a
                              key={i}
                              href={f.url}
                              target="_blank"
                              rel="noreferrer"
                              className="ytFormatItem"
                            >
                              <strong>{f.quality}</strong>
                              <span className="mono dim">
                                {f.mimeType}{" "}
                                {f.hasAudio ? "· Audio" : "· Video only"}
                              </span>
                              <Download size={14} className="orange" />
                            </a>
                          ))}
                        </div>
                      ) : (
                        <p className="hint">
                          No downloadable formats returned.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="row gap stack">
                    <a
                      className="textLink"
                      href={`https://www.youtube.com/watch?v=${active.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open on YouTube <ExternalLink size={14} />
                    </a>
                    <a
                      className="textLink"
                      href="https://studio.youtube.com/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      YouTube Studio <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
              </div>
            ) : null}
            {busy === "search" ? (
              <p role="status">Finding videos…</p>
            ) : (
              <section className="flow" style={{ marginTop: 24 }}>
                <h3>{topic}</h3>
                {topic === "Liked" && !likes.length && (
                  <p>Like a video to save it on this device.</p>
                )}
                <div className="ytResultGrid">
                  {(topic === "Liked" ? likes : results).map((v) => (
                    <article key={v.id} className="surface ytCard">
                      <button
                        className="ytThumbBtn"
                        onClick={() => selectVideo(v)}
                      >
                        <img
                          src={
                            v.thumbnail ||
                            "https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg"
                          }
                          alt=""
                          className="ytThumb"
                        />
                        {v.duration && (
                          <span className="ytDuration">{v.duration}</span>
                        )}
                      </button>
                      <div className="ytCardBody">
                        <h4>
                          <button
                            className="plain"
                            onClick={() => selectVideo(v)}
                          >
                            {v.title}
                          </button>
                        </h4>
                        <p className="mono dim">{v.channel}</p>
                        <div className="row spread" style={{ marginTop: 10 }}>
                          <span className="mono dim" style={{ fontSize: 11 }}>
                            <Eye
                              size={11}
                              style={{ display: "inline", marginRight: 4 }}
                            />
                            {formatViews(v.views)}
                          </span>
                          <button
                            className="icon"
                            title="Add to queue"
                            aria-label="Add to queue"
                            onClick={() => addToQueue(v)}
                          >
                            <ListPlus size={15} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </section>

          <aside className="surface pad ytQueue">
            <div className="row spread">
              <h3>Queue ({queue.length})</h3>
              {queue.length > 0 && (
                <button className="textLink" onClick={() => setQueue([])}>
                  Clear
                </button>
              )}
            </div>
            {queue.length ? (
              <div className="ytQueueList">
                {queue.map((item) => (
                  <div
                    key={item.id}
                    className={
                      "ytQueueItem " + (active?.id === item.id ? "active" : "")
                    }
                  >
                    <button
                      className="ytQueueSelect"
                      onClick={() => selectVideo(item)}
                    >
                      <Play size={13} className="orange" />
                      <span>
                        <strong>{item.title}</strong>
                        <small className="mono dim">
                          {item.channel || item.id}
                          {item.duration ? ` · ${item.duration}` : ""}
                        </small>
                      </span>
                    </button>
                    <button
                      className="icon"
                      aria-label="Remove from queue"
                      onClick={() =>
                        setQueue((prev) => prev.filter((x) => x.id !== item.id))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint">
                <Clock
                  size={13}
                  style={{ display: "inline", marginRight: 5 }}
                />
                Queued videos stay saved in this browser.
              </p>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
