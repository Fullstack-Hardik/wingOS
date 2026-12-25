"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Trash2,
  Copy,
  Check,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Info,
  AlertTriangle,
  AlertCircle,
  Terminal,
} from "lucide-react";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "error", label: "Errors" },
  { id: "warn", label: "Warnings" },
  { id: "info", label: "Info" },
  { id: "verbose", label: "Verbose" },
];

function normalizeLevel(ev) {
  if (ev.level && ["error", "warn", "info", "verbose"].includes(ev.level)) return ev.level;
  const k = String(ev.kind || "").toLowerCase();
  if (["error", "exception", "rejection", "assert"].includes(k)) return "error";
  if (k === "warn" || k === "warning") return "warn";
  if (["debug", "trace", "dir", "verbose"].includes(k)) return "verbose";
  return "info";
}

export default function ConsolePanel({
  events = [],
  onClear,
  onCapture,
  onAddManual,
  busy = false,
  canCapture = false,
}) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [preserveLogs, setPreserveLogs] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedIdx, setExpandedIdx] = useState({});
  const [copiedIdx, setCopiedIdx] = useState(null);
  const listRef = useRef(null);

  const normalized = useMemo(
    () =>
      events.map((ev, idx) => ({
        ...ev,
        _idx: idx,
        _level: normalizeLevel(ev),
        _time: ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : "",
      })),
    [events],
  );

  const counts = useMemo(() => {
    const c = { all: normalized.length, error: 0, warn: 0, info: 0, verbose: 0 };
    for (const ev of normalized) c[ev._level]++;
    return c;
  }, [normalized]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalized.filter((ev) => {
      if (filter !== "all" && ev._level !== filter) return false;
      if (!q) return true;
      return (
        String(ev.message || "").toLowerCase().includes(q) ||
        String(ev.url || "").toLowerCase().includes(q) ||
        String(ev.stack || "").toLowerCase().includes(q) ||
        String(ev.source || "").toLowerCase().includes(q)
      );
    });
  }, [normalized, filter, search]);

  useEffect(() => {
    if (autoScroll && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [filtered.length, autoScroll]);

  async function copyMsg(ev, key) {
    const txt = [
      `[${ev._level.toUpperCase()}] ${ev._time ? ev._time + " " : ""}${ev.message}`,
      ev.url ? `Source: ${ev.url}${ev.line ? `:${ev.line}:${ev.column || 1}` : ""}` : "",
      ev.stack || "",
    ]
      .filter(Boolean)
      .join("\n");
    await navigator.clipboard.writeText(txt).catch(() => {});
    setCopiedIdx(key);
    setTimeout(() => setCopiedIdx(null), 1400);
  }

  return (
    <div className="flow">
      {/* DevTools Console Toolbar */}
      <div className="surface pad devtoolsBar">
        <div className="row gap wrap" style={{ flex: 1 }}>
          <button type="button" className="icon" onClick={onClear} title="Clear console" aria-label="Clear console">
            <Trash2 size={14} />
          </button>
          <div className="searchBox compact">
            <Search size={13} className="dim" />
            <input
              placeholder="Filter console messages, files, stacks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search console messages"
            />
          </div>
          <div className="row gap wrap">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={"pillBtn " + (filter === f.id ? "active" : "")}
                onClick={() => setFilter(f.id)}
              >
                {f.label} <span className="pillCount">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="row gap wrap">
          <label className="miniCheck">
            <input
              type="checkbox"
              checked={preserveLogs}
              onChange={(e) => setPreserveLogs(e.target.checked)}
            />
            Preserve logs
          </label>
          <label className="miniCheck">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            Auto-scroll
          </label>
          {canCapture && (
            <button
              type="button"
              className="btn small"
              disabled={busy}
              onClick={() => onCapture?.({ preserve: preserveLogs })}
            >
              <RefreshCw size={13} /> Capture Console
            </button>
          )}
        </div>
      </div>

      {/* Console Log Stream */}
      <div className="surface consoleStream" ref={listRef} role="log" aria-live="polite">
        {filtered.length === 0 ? (
          <div className="chartEmpty" style={{ margin: 12 }}>
            {normalized.length === 0
              ? "No console messages captured yet. Click Capture Console to inspect live browser logs, warnings, exceptions, unhandled rejections, and failed network requests."
              : "No messages match the current filter/search."}
          </div>
        ) : (
          filtered.map((ev) => {
            const isExp = Boolean(expandedIdx[ev._idx]);
            const hasExtra = Boolean(ev.stack || ev.argsPreview?.length > 1 || (ev.argsPreview?.[0] && ev.argsPreview[0] !== ev.message));
            const Icon =
              ev._level === "error"
                ? AlertCircle
                : ev._level === "warn"
                  ? AlertTriangle
                  : ev._level === "verbose"
                    ? Terminal
                    : Info;
            return (
              <div key={ev._idx} className={"consoleRow level-" + ev._level}>
                <div className="consoleRowHead">
                  <button
                    type="button"
                    className="consoleToggle"
                    onClick={() =>
                      hasExtra && setExpandedIdx((p) => ({ ...p, [ev._idx]: !p[ev._idx] }))
                    }
                    aria-expanded={hasExtra ? isExp : undefined}
                    aria-label={hasExtra ? "Toggle stack trace and object details" : "Console entry"}
                  >
                    {hasExtra ? (
                      isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />
                    ) : (
                      <span style={{ width: 13 }} />
                    )}
                    <Icon size={13} className="consoleIcon" />
                  </button>
                  <div className="consoleMsg mono">{ev.message}</div>
                  <div className="consoleMeta mono">
                    {ev.source && <span className="pillBadge" style={{ fontSize: 10 }}>{ev.source}</span>}
                    {ev.url && (
                      <span className="dim consoleLoc" title={ev.url}>
                        {ev.url.replace(/^https?:\/\/[^/]+/, "") || "/"}
                        {ev.line ? `:${ev.line}:${ev.column || 1}` : ""}
                      </span>
                    )}
                    {ev._time && <span className="dim">{ev._time}</span>}
                    <button
                      type="button"
                      className="icon"
                      style={{ padding: 3 }}
                      title="Copy message"
                      onClick={() => copyMsg(ev, ev._idx)}
                    >
                      {copiedIdx === ev._idx ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
                {isExp && hasExtra && (
                  <div className="consoleDetails mono">
                    {ev.argsPreview?.length > 0 && (
                      <div style={{ marginBottom: ev.stack ? 6 : 0 }}>
                        <span className="dim">Arguments / Objects:</span>
                        <pre className="response" style={{ marginTop: 4, fontSize: 11 }}>
                          {ev.argsPreview.join("\n")}
                        </pre>
                      </div>
                    )}
                    {ev.stack && (
                      <div>
                        <span className="dim">Stack trace:</span>
                        <pre className="response" style={{ marginTop: 4, fontSize: 11 }}>
                          {ev.stack}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Paste external stack trace */}
      <form
        className="surface pad flow"
        onSubmit={(e) => {
          e.preventDefault();
          const txt = String(new FormData(e.currentTarget).get("logs") || "");
          if (txt.trim()) onAddManual?.(txt);
          e.currentTarget.reset();
        }}
      >
        <div className="row spread wrap gap">
          <span className="label">Paste External Stack Trace or Browser Output</span>
          <button type="submit" className="btn small secondary">Add to Console</button>
        </div>
        <textarea name="logs" rows={2} placeholder="Paste console errors or stack traces to analyze alongside captured events…" />
      </form>

      {/* Honest Local Runner Documentation (replaces confusing inline localhost iframe prompt) */}
      <details className="surface pad">
        <summary className="mono" style={{ fontSize: 12, cursor: "pointer" }}>
          Testing localhost websites? Read Local Runner documentation
        </summary>
        <div className="flow" style={{ marginTop: 10, fontSize: 12.5 }}>
          <p className="hint" style={{ margin: 0 }}>
            <strong>Why hosted WingOS cannot reach your localhost:</strong> A cloud server&apos;s <code>localhost</code> points to the server itself, not your computer. WingOS never claims access to your existing Chrome tabs, local terminals, or DevTools sessions.
          </p>
          <p className="hint" style={{ margin: 0 }}>
            <strong>How to inspect a local app safely:</strong> Run WingOS locally (<code>npm run start</code> in this repo) so the Playwright/CDP worker runs on your own machine, or expose your dev server via an authorized HTTPS tunnel. Once running locally, WingOS captures Console, Network, Performance, SEO, and Accessibility directly — no browser script injection required.
          </p>
          <p className="hint" style={{ margin: 0 }}>
            <strong>Optional telemetry:</strong> For ongoing runtime error tracking inside your own deployed app, use the authenticated Monitoring SDK inside <em>Settings &rarr; Project Connection</em>.
          </p>
        </div>
      </details>
    </div>
  );
}
