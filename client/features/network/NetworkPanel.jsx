"use client";
import { useMemo, useState } from "react";
import {
  Search,
  Ban,
  Download,
  Upload,
  X,
  ArrowUpDown,
  FileCode2,
  FileText,
  Palette,
  Image as ImageIcon,
  Globe,
  Type,
  Film,
  Radio,
  Cpu,
  Circle,
  RefreshCw,
} from "lucide-react";

const NET_FILTERS = [
  { id: "All", label: "All" },
  { id: "Fetch/XHR", label: "Fetch/XHR" },
  { id: "Document", label: "Doc" },
  { id: "CSS", label: "CSS" },
  { id: "JavaScript", label: "JS" },
  { id: "Fonts", label: "Font" },
  { id: "Images", label: "Img" },
  { id: "Media", label: "Media" },
  { id: "Manifest", label: "Manifest" },
  { id: "WebSocket", label: "Socket" },
  { id: "Wasm", label: "Wasm" },
  { id: "Other", label: "Other" },
];

function mapType(r) {
  const rt = String(r.resourceType || "").toLowerCase();
  const mime = String(r.mimeType || "").toLowerCase();
  const url = String(r.url || "").toLowerCase();
  if (rt === "fetch/xhr" || rt === "xhr" || rt === "fetch") return "Fetch/XHR";
  if (rt === "document") return "Document";
  if (rt === "css" || rt === "stylesheet" || mime.includes("css") || /\.css(\?|$)/.test(url)) return "CSS";
  if (rt === "javascript" || rt === "js" || rt === "script" || mime.includes("javascript") || /\.(m?js|cjs)(\?|$)/.test(url)) return "JavaScript";
  if (rt === "fonts" || rt === "font" || mime.includes("font") || /\.(woff2?|ttf|otf|eot)(\?|$)/.test(url)) return "Fonts";
  if (rt === "images" || rt === "image" || mime.includes("image/") || /\.(png|jpe?g|webp|gif|svg|ico|avif)(\?|$)/.test(url)) return "Images";
  if (rt === "media" || mime.includes("video/") || mime.includes("audio/")) return "Media";
  if (rt === "manifest" || mime.includes("manifest") || /manifest\.json(\?|$)/.test(url)) return "Manifest";
  if (rt === "websocket" || url.startsWith("ws://") || url.startsWith("wss://")) return "WebSocket";
  if (rt === "wasm" || mime.includes("wasm") || /\.wasm(\?|$)/.test(url)) return "Wasm";
  return "Other";
}

function TypeIcon({ type }) {
  switch (type) {
    case "CSS": return <Palette size={12} style={{ color: "#a78bfa", flexShrink: 0 }} />;
    case "JavaScript": return <FileCode2 size={12} style={{ color: "#fbbf24", flexShrink: 0 }} />;
    case "Document": return <FileText size={12} style={{ color: "#60a5fa", flexShrink: 0 }} />;
    case "Images": return <ImageIcon size={12} style={{ color: "#34d399", flexShrink: 0 }} />;
    case "Fonts": return <Type size={12} style={{ color: "#f472b6", flexShrink: 0 }} />;
    case "Media": return <Film size={12} style={{ color: "#fb923c", flexShrink: 0 }} />;
    case "WebSocket": return <Radio size={12} style={{ color: "#38bdf8", flexShrink: 0 }} />;
    case "Wasm": return <Cpu size={12} style={{ color: "#818cf8", flexShrink: 0 }} />;
    case "Fetch/XHR": return <Globe size={12} style={{ color: "#94a3b8", flexShrink: 0 }} />;
    default: return <Circle size={10} style={{ color: "#71717a", flexShrink: 0 }} />;
  }
}

function fmtSize(n) {
  if (n == null || n <= 0) return "0.0 kB";
  if (n < 1024) return `${(n / 1024).toFixed(1)} kB`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtMs(ms) {
  if (ms == null) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

function exportHar(requests = [], projectName = "wingos") {
  const har = {
    log: {
      version: "1.2",
      creator: { name: "WingOS DevTools", version: "2.0" },
      entries: requests.map((r) => ({
        startedDateTime: new Date().toISOString(),
        time: r.durationMs ?? 0,
        request: {
          method: r.method || "GET",
          url: r.url || "",
          httpVersion: r.protocol || "HTTP/1.1",
          headers: Object.entries(r.requestHeaders || {}).map(([name, value]) => ({ name, value: String(value) })),
          queryString: r.queryParams || [],
          cookies: [],
          headersSize: -1,
          bodySize: r.postData ? r.postData.length : 0,
        },
        response: {
          status: r.status || 0,
          statusText: r.failed ? r.failureReason || "Failed" : "",
          httpVersion: r.protocol || "HTTP/1.1",
          headers: Object.entries(r.responseHeaders || {}).map(([name, value]) => ({ name, value: String(value) })),
          cookies: [],
          content: {
            size: r.resourceSize || r.transferSize || 0,
            mimeType: r.mimeType || "application/octet-stream",
            text: r.responsePreview || "",
          },
          redirectURL: "",
          headersSize: -1,
          bodySize: r.transferSize || 0,
        },
        cache: {},
        timings: {
          blocked: r.timings?.queueingMs ?? -1,
          dns: r.timings?.dnsMs ?? -1,
          connect: r.timings?.connectMs ?? -1,
          ssl: r.timings?.sslMs ?? -1,
          send: r.timings?.sendMs ?? -1,
          wait: r.timings?.ttfbMs ?? -1,
          receive: r.timings?.downloadMs ?? -1,
        },
      })),
    },
  };
  const blob = new Blob([JSON.stringify(har, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-network.har`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function NetworkPanel({
  requests = [],
  perf = null,
  projectName = "wingos",
  onCapture,
  onClear,
  onImportHar,
  busy = false,
  canCapture = false,
  keepLog = false,
  onKeepLogChange = null,
  disableCache = false,
  onDisableCacheChange = null,
  throttle = "none",
  onThrottleChange = null,
}) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [invert, setInvert] = useState(false);
  const [sortBy, setSortBy] = useState("startOffsetMs");
  const [sortDir, setSortDir] = useState("asc");
  const [selected, setSelected] = useState(null);
  const [drawerTab, setDrawerTab] = useState("headers");

  const typed = useMemo(
    () => requests.map((r) => ({ ...r, _cat: mapType(r) })),
    [requests],
  );

  const counts = useMemo(() => {
    const c = { All: typed.length };
    for (const f of NET_FILTERS.slice(1)) c[f.id] = 0;
    for (const r of typed) c[r._cat] = (c[r._cat] || 0) + 1;
    return c;
  }, [typed]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = typed.filter((r) => {
      if (filter !== "All" && r._cat !== filter) return false;
      if (!q) return true;
      const hit =
        String(r.url || "").toLowerCase().includes(q) ||
        String(r.name || "").toLowerCase().includes(q) ||
        String(r.method || "").toLowerCase().includes(q) ||
        String(r.status || "").includes(q) ||
        String(r.mimeType || "").toLowerCase().includes(q);
      return invert ? !hit : hit;
    });
    const mult = sortDir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const av = a[sortBy] ?? 0;
      const bv = b[sortBy] ?? 0;
      if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * mult;
      return (Number(av) - Number(bv)) * mult;
    });
  }, [typed, filter, search, invert, sortBy, sortDir]);

  const stats = useMemo(() => {
    const filtTransfer = rows.reduce((s, r) => s + (r.fromCache ? 0 : r.transferSize || 0), 0);
    const allTransfer = typed.reduce((s, r) => s + (r.fromCache ? 0 : r.transferSize || 0), 0);
    const filtRes = rows.reduce((s, r) => s + (r.resourceSize || r.transferSize || 0), 0);
    const allRes = typed.reduce((s, r) => s + (r.resourceSize || r.transferSize || 0), 0);
    let maxEnd = 0;
    for (const r of typed) {
      const end = (r.startOffsetMs || 0) + (r.durationMs || 0);
      if (end > maxEnd) maxEnd = end;
    }
    const finishMs = Math.max(maxEnd, perf?.loadEventMs || 0);
    return { filtTransfer, allTransfer, filtRes, allRes, finishMs };
  }, [rows, typed, perf]);

  const timelineMax = Math.max(
    500,
    stats.finishMs,
    perf?.domContentLoadedMs || 0,
    perf?.loadEventMs || 0,
  );
  const ticks = useMemo(() => {
    const step = timelineMax <= 1000 ? 250 : timelineMax <= 3000 ? 500 : timelineMax <= 8000 ? 1000 : 2000;
    const out = [];
    for (let t = step; t < timelineMax; t += step) out.push(t);
    return out;
  }, [timelineMax]);

  function toggleSort(col) {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("asc");
    }
  }

  return (
    <div className="cdNet">
      {/* Row 1: Chrome DevTools Network Controls */}
      <div className="cdNetBar">
        <button
          type="button"
          className="cdIconBtn"
          onClick={onCapture}
          disabled={!canCapture || busy}
          title={busy ? "Capturing…" : "Reload and record network"}
          aria-label="Reload and record network"
        >
          {busy ? <RefreshCw size={13} className="spin" /> : <span className="cdRecDot" />}
        </button>
        <button
          type="button"
          className="cdIconBtn"
          onClick={onClear}
          title="Clear network log"
          aria-label="Clear network log"
        >
          <Ban size={13} />
        </button>
        <span className="cdSep" />
        <label className="cdCheck">
          <input
            type="checkbox"
            checked={keepLog}
            onChange={(e) => onKeepLogChange?.(e.target.checked)}
          />
          Keep log
        </label>
        <label className="cdCheck">
          <input
            type="checkbox"
            checked={disableCache}
            onChange={(e) => onDisableCacheChange?.(e.target.checked)}
          />
          Disable cache
        </label>
        <select
          className="cdSelect"
          value={throttle}
          onChange={(e) => onThrottleChange?.(e.target.value)}
          aria-label="Network throttling"
        >
          <option value="none">No throttling</option>
          <option value="fast4g">Fast 4G</option>
          <option value="slow4g">Slow 4G</option>
        </select>
        <div className="push row gap" style={{ gap: 4 }}>
          <button type="button" className="cdIconBtn" onClick={onImportHar} title="Import HAR file" aria-label="Import HAR">
            <Upload size={13} />
          </button>
          <button
            type="button"
            className="cdIconBtn"
            disabled={!requests.length}
            onClick={() => exportHar(requests, projectName)}
            title="Export HAR file"
            aria-label="Export HAR"
          >
            <Download size={13} />
          </button>
        </div>
      </div>

      {/* Row 2: Filter Input, Invert & Resource Type Chips */}
      <div className="cdNetFilterBar">
        <div className="cdFilterInput">
          <Search size={12} className="dim" />
          <input
            placeholder="Filter"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter network requests"
          />
        </div>
        <label className="cdCheck">
          <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
          Invert
        </label>
        <span className="cdSep" />
        <div className="cdChipRow" role="tablist" aria-label="Resource types">
          {NET_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={"cdChip " + (filter === f.id ? "active" : "")}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
              {counts[f.id] > 0 && f.id !== "All" && <span className="cdChipCount">{counts[f.id]}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Overview Timeline Waterfall Strip */}
      {typed.length > 0 && (
        <div className="cdOverviewStrip" aria-label="Network timeline overview">
          {ticks.map((t) => (
            <div key={t} className="cdTick" style={{ left: `${(t / timelineMax) * 100}%` }}>
              <span>{t >= 1000 ? `${(t / 1000).toFixed(1)}s` : `${t} ms`}</span>
            </div>
          ))}
          {perf?.domContentLoadedMs > 0 && (
            <div
              className="cdMarker dcl"
              style={{ left: `${Math.min(99, (perf.domContentLoadedMs / timelineMax) * 100)}%` }}
              title={`DOMContentLoaded: ${fmtMs(perf.domContentLoadedMs)}`}
            />
          )}
          {perf?.loadEventMs > 0 && (
            <div
              className="cdMarker load"
              style={{ left: `${Math.min(99, (perf.loadEventMs / timelineMax) * 100)}%` }}
              title={`Load: ${fmtMs(perf.loadEventMs)}`}
            />
          )}
          <div className="cdOverviewBars">
            {rows.slice(0, 28).map((r, i) => {
              const left = ((r.startOffsetMs || 0) / timelineMax) * 100;
              const width = Math.max(0.8, ((r.durationMs || 10) / timelineMax) * 100);
              const color = r.failed || r.status >= 400 ? "#ef4444" : r._cat === "CSS" ? "#a78bfa" : r._cat === "JavaScript" ? "#fbbf24" : "#34d399";
              return (
                <div
                  key={r.id || i}
                  className="cdOverviewBar"
                  style={{ left: `${Math.min(99, left)}%`, width: `${Math.min(100 - Math.min(99, left), width)}%`, background: color }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Row 4: Dense DevTools Table + Side Inspector Drawer */}
      <div className={"cdNetMain " + (selected ? "has-drawer" : "")}>
        <div className="cdTableScroll">
          {busy && !rows.length ? (
            <div className="cdSkeletonList">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="cdSkeletonRow" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="flatEmpty" style={{ margin: 16 }}>
              {requests.length === 0
                ? "No network requests captured yet. Click the record button or Import HAR to inspect live traffic."
                : "No requests match the active filter."}
            </div>
          ) : (
            <table className="cdTable mono">
              <thead>
                <tr>
                  <th><button type="button" onClick={() => toggleSort("name")}>Name <ArrowUpDown size={10} /></button></th>
                  <th><button type="button" onClick={() => toggleSort("status")}>Status <ArrowUpDown size={10} /></button></th>
                  <th>Type</th>
                  <th>Initiator</th>
                  <th><button type="button" onClick={() => toggleSort("transferSize")}>Size <ArrowUpDown size={10} /></button></th>
                  <th><button type="button" onClick={() => toggleSort("durationMs")}>Time <ArrowUpDown size={10} /></button></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const isBad = r.failed || !r.status || r.status >= 400;
                  const isSel = selected?.id === r.id && selected?.url === r.url;
                  const shortName = r.name || String(r.url || "").split("/").filter(Boolean).pop() || "/";
                  return (
                    <tr
                      key={r.id || i}
                      className={(isSel ? "selected " : "") + (isBad ? "is-bad" : "")}
                      onClick={() => setSelected(r)}
                    >
                      <td className="cdNameCell" title={r.url}>
                        <span className="row gap" style={{ gap: 6, minWidth: 0 }}>
                          <TypeIcon type={r._cat} />
                          <span className="cdEllipsis">{shortName}</span>
                        </span>
                      </td>
                      <td className={isBad ? "cdBad" : r.status === 304 ? "dim" : ""}>
                        {r.failed ? "(failed)" : r.status || "—"}
                      </td>
                      <td className="dim">{r.mimeType ? r.mimeType.split("/").pop()?.split(";")[0] : r._cat.toLowerCase()}</td>
                      <td className="dim cdEllipsis" style={{ maxWidth: 160 }} title={r.initiator || ""}>
                        {(r.initiator || "—").replace(/^https?:\/\/[^/]+/, "")}
                      </td>
                      <td className="dim">{r.fromCache ? "(disk cache)" : fmtSize(r.transferSize)}</td>
                      <td>{fmtMs(r.durationMs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selected && (
          <aside className="cdDrawer" aria-label="Request inspector">
            <div className="cdDrawerHead">
              <div className="cdDrawerTabs">
                {["headers", "payload", "preview", "response", "timing"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={"cdDrawerTab " + (drawerTab === t ? "active" : "")}
                    onClick={() => setDrawerTab(t)}
                  >
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
              <button type="button" className="cdIconBtn" onClick={() => setSelected(null)} aria-label="Close">
                <X size={13} />
              </button>
            </div>
            <div className="cdDrawerBody mono">
              {drawerTab === "headers" && (
                <div className="flow" style={{ gap: 10 }}>
                  <div>
                    <div className="cdDrawerLabel">General</div>
                    <div className="kvList">
                      <div><dt>Request URL</dt><dd>{selected.url}</dd></div>
                      <div><dt>Method</dt><dd>{selected.method}</dd></div>
                      <div><dt>Status Code</dt><dd>{selected.failed ? selected.failureReason || "Failed" : selected.status}</dd></div>
                      <div><dt>Protocol</dt><dd>{selected.protocol || "—"}</dd></div>
                    </div>
                  </div>
                  <div>
                    <div className="cdDrawerLabel">Response Headers (Redacted)</div>
                    <pre className="response" style={{ fontSize: 10.5 }}>{JSON.stringify(selected.responseHeaders || {}, null, 2)}</pre>
                  </div>
                  <div>
                    <div className="cdDrawerLabel">Request Headers (Redacted)</div>
                    <pre className="response" style={{ fontSize: 10.5 }}>{JSON.stringify(selected.requestHeaders || {}, null, 2)}</pre>
                  </div>
                </div>
              )}
              {drawerTab === "payload" && (
                <div className="flow" style={{ gap: 10 }}>
                  <div>
                    <div className="cdDrawerLabel">Query Parameters</div>
                    <pre className="response" style={{ fontSize: 10.5 }}>{selected.queryParams?.length ? JSON.stringify(selected.queryParams, null, 2) : "None"}</pre>
                  </div>
                  <div>
                    <div className="cdDrawerLabel">Request Body</div>
                    <pre className="response" style={{ fontSize: 10.5 }}>{selected.postData || "No body"}</pre>
                  </div>
                </div>
              )}
              {drawerTab === "preview" && (
                <pre className="response" style={{ fontSize: 10.5 }}>
                  {selected.responsePreviewAvailable
                    ? (() => { try { return JSON.stringify(JSON.parse(selected.responsePreview), null, 2); } catch { return selected.responsePreview; } })()
                    : "Preview unavailable"}
                </pre>
              )}
              {drawerTab === "response" && (
                <pre className="response" style={{ fontSize: 10.5 }}>
                  {selected.responsePreviewAvailable ? selected.responsePreview : "Response body unavailable"}
                </pre>
              )}
              {drawerTab === "timing" && (
                <div className="kvList">
                  {[
                    ["Queueing", selected.timings?.queueingMs],
                    ["DNS Lookup", selected.timings?.dnsMs],
                    ["TCP Connect", selected.timings?.connectMs],
                    ["TLS / SSL", selected.timings?.sslMs],
                    ["Sending", selected.timings?.sendMs],
                    ["Waiting (TTFB)", selected.timings?.ttfbMs],
                    ["Downloading", selected.timings?.downloadMs],
                    ["Total", selected.durationMs],
                  ].map(([k, v]) => (
                    <div key={k}><dt>{k}</dt><dd>{typeof v === "number" ? `${v} ms` : "—"}</dd></div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Row 5: Chrome DevTools Bottom Status Bar */}
      <div className="cdStatusBar mono">
        <span>{rows.length} / {typed.length} requests</span>
        <span>{fmtSize(stats.filtTransfer)} / {fmtSize(stats.allTransfer)} transferred</span>
        <span>{fmtSize(stats.filtRes)} / {fmtSize(stats.allRes)} resources</span>
        {stats.finishMs > 0 && <span>Finish: {fmtMs(stats.finishMs)}</span>}
        {perf?.domContentLoadedMs > 0 && <span className="cdBlue">DOMContentLoaded: {fmtMs(perf.domContentLoadedMs)}</span>}
        {perf?.loadEventMs > 0 && <span className="cdRed">Load: {fmtMs(perf.loadEventMs)}</span>}
      </div>
    </div>
  );
}
