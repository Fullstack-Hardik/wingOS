"use client";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  RotateCw,
  Monitor,
  Smartphone,
  Globe,
  Play,
} from "lucide-react";
import { target, videoID } from "./inspect.mjs";
export function Browser({ project, frame, linked, reset, demo }) {
  const [history, setHistory] = useState([project.url]),
    [idx, setIdx] = useState(0),
    [input, setInput] = useState(project.url),
    [mobile, resize] = useState(false),
    [refresh, tick] = useState(0),
    [error, setError] = useState("");
  function navigate(e) {
    e.preventDefault();
    try {
      const url = target(new URL(input, project.url).href);
      if (new URL(url).origin !== new URL(project.url).origin)
        throw Error("Open a separate project for a new domain or port.");
      setHistory([...history.slice(0, idx + 1), url]);
      setIdx(idx + 1);
      setInput(url);
      setError("");
      reset();
    } catch (e) {
      setError(e.message);
    }
  }
  function go(i) {
    setIdx(i);
    setInput(history[i]);
    reset();
    setError("");
  }
  return (
    <div className="browserPanel surface">
      <form className="browserBar row" onSubmit={navigate}>
        <button
          type="button"
          aria-label="Back"
          className="icon"
          disabled={!idx}
          onClick={() => go(idx - 1)}
        >
          <ArrowLeft />
        </button>
        <button
          type="button"
          aria-label="Forward"
          className="icon"
          disabled={idx >= history.length - 1}
          onClick={() => go(idx + 1)}
        >
          <ArrowRight />
        </button>
        <button
          type="button"
          aria-label="Reload"
          className="icon"
          onClick={() => {
            tick((x) => x + 1);
            reset();
          }}
        >
          <RotateCw />
        </button>
        <input
          value={input}
          aria-label="Preview address"
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="icon" aria-label="Go">
          <ArrowRight />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Toggle mobile preview"
          onClick={() => resize(!mobile)}
        >
          {mobile ? <Monitor /> : <Smartphone />}
        </button>
        {!demo && (
          <a
            className="icon"
            href={history[idx]}
            target="_blank"
            rel="noreferrer"
            aria-label="Open in new tab"
          >
            <ExternalLink />
          </a>
        )}
      </form>
      {error && <div className="alert">{error}</div>}
      <div className="viewport">
        {demo ? (
          <div className={"demoPage " + (mobile ? "phone" : "")}>
            <Globe size={50} />
            <h2>Atlas Store</h2>
            <p>Sample checkout page</p>
            <b>{history[idx]}</b>
            <p>Order failed · HTTP 500</p>
          </div>
        ) : (
          <iframe
            className={mobile ? "phone" : ""}
            key={refresh + "-" + idx}
            title="Project preview"
            src={history[idx]}
            ref={frame}
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-forms"
          />
        )}
      </div>
      <p className="hint">
        {demo
          ? "Preview simulation. No site is contacted."
          : linked
            ? "Live bridge connected. See Network and Console."
            : "Preview depends on site permissions. If blank, open in a new tab and import a HAR. The address bar tracks WingOS navigation only."}
      </p>
    </div>
  );
}
export function Video({ demo }) {
  const [id, set] = useState(""),
    [msg, warn] = useState("");
  return (
    <div className="surface pad flow">
      <h2>Watch a walkthrough</h2>
      <p>Paste a YouTube video link or ID. Playing a video contacts YouTube.</p>
      <form
        className="row gap stack"
        onSubmit={(e) => {
          e.preventDefault();
          const id = videoID(new FormData(e.currentTarget).get("video"));
          set(id);
          warn(id ? "" : "Enter a valid YouTube link or 11-character ID.");
        }}
      >
        <input
          name="video"
          aria-label="YouTube link"
          placeholder="https://youtu.be/…"
          required
        />
        <button className="btn small" disabled={demo}>
          <Play size={14} />
          Play
        </button>
      </form>
      {demo && (
        <p className="hint">Playback is available in signed-in projects.</p>
      )}
      {msg && <div className="alert">{msg}</div>}
      {id && (
        <>
          <iframe
            className="player"
            title="YouTube video"
            src={"https://www.youtube-nocookie.com/embed/" + id}
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <a
            className="textLink"
            href={"https://www.youtube.com/watch?v=" + id}
            target="_blank"
            rel="noreferrer"
          >
            Watch on YouTube <ExternalLink size={14} />
          </a>
        </>
      )}
      <hr />
      <h3>Download your uploads</h3>
      <p>
        In YouTube Studio, open Content, choose the menu beside your own video
        and select Download.
      </p>
      <a
        className="btn small secondary"
        target="_blank"
        rel="noreferrer"
        href="https://studio.youtube.com/"
      >
        Open YouTube Studio <ExternalLink size={14} />
      </a>
    </div>
  );
}
