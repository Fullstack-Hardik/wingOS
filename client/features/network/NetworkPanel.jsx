"use client";
import { useMemo, useState } from "react";
import {
  Search,
  Trash2,
  Download,
  RefreshCw,
  Upload,
  X,
  ArrowUpDown,
} from "lucide-react";

const NET_FILTERS = [
  "All",
  "Fetch/XHR",
  "Document",
  "CSS",
  "JavaScript",
  "Fonts",
  "Images",
  "Media",
  "WebSocket",
  "Other",
];

function fmtBytes(n) {
  if (!n || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function exportHar(requests = [], projectName = "wingos") {
  const har = {
    log: {
      version: "1.2",
      creator: { name: "WingOS DevTools", version: "2.0" },
      entries: requests.filter(r => r.startedDateTime || r.observedAt).map((r) => ({
        startedDateTime: r.startedDateTime || (r.observedAt ? new Date(r.observedAt).toISOString() : undefined),
        time: r.durationMs ?? -1,
        request: {
          method: r.method || "GET",
          url: r.url || "",
          httpVersion: r.protocol || "",
          headers: Object.entries(r.requestHeaders || {}).map(([name, value]) => ({ name, value: String(value) })),
          queryString: r.queryParams || [],
          cookies: [],
          headersSize: -1,
          bodySize: r.postData ? r.postData.length : 0,
        },
        response: {
          status: r.status || 0,
          statusText: r.failed ? r.failureReason || "Failed" : "",
          httpVersion: r.protocol || "",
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
  projectName = "wingos",
  onCapture,
  onClear,
  onImportHar,
  busy = false,
  canCapture = false,
}) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("startOffsetMs");
  const [sortDir, setSortDir] = useState("asc");
  const [selected, setSelected] = useState(null);
  const [drawerTab, setDrawerTab] = useState("general");

  const counts = useMemo(() => {
    const c = { All: requests.length };
    for (const f of NET_FILTERS.slice(1)) c[f] = 0;
    for (const r of requests) {
      const t = NET_FILTERS.includes(r.resourceType) ? r.resourceType : "Other";
      c[t]++;
    }
    return c;
  }, [requests]);

  const timelineGroups = useMemo(() => {
    const max = {};
    for (const r of requests) if(r.timingGroup && Number.isFinite(r.startOffsetMs) && Number.isFinite(r.durationMs)) max[r.timingGroup]=Math.max(max[r.timingGroup]||1,r.startOffsetMs+r.durationMs);
    return max;
  }, [requests]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = requests.filter((r) => {
      const t = NET_FILTERS.includes(r.resourceType) ? r.resourceType : "Other";
      if (filter !== "All" && t !== filter) return false;
      if (!q) return true;
      return (
        String(r.url || "").toLowerCase().includes(q) ||
        String(r.name || "").toLowerCase().includes(q) ||
        String(r.method || "").toLowerCase().includes(q) ||
        String(r.status || "").includes(q)
      );
    });
    const mult = sortDir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const av = a[sortBy] ?? 0;
      const bv = b[sortBy] ?? 0;
      if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * mult;
      return (Number(av) - Number(bv)) * mult;
    });
  }, [requests, filter, search, sortBy, sortDir]);

  const totalTransferred = useMemo(
    () => requests.reduce((s, r) => s + (r.transferSize || 0), 0),
    [requests],
  );
  const failedCount = useMemo(
    () => requests.filter((r) => r.failed || !r.status || r.status >= 400).length,
    [requests],
  );

  function toggleSort(col) {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("desc");
    }
  }

  return (
    <div className="flow">
      {/* Toolbar */}
      <div className="surface pad devtoolsBar">
        <div className="row gap wrap" style={{ flex: 1 }}>
          <button type="button" className="icon" onClick={onClear} title="Clear requests" aria-label="Clear network requests">
            <Trash2 size={14} />
          </button>
          <div className="searchBox compact">
            <Search size={13} className="dim" />
            <input
              placeholder="Filter URL, name, status, method…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter network requests"
            />
          </div>
          <div className="row gap wrap">
            {NET_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className={"pillBtn " + (filter === f ? "active" : "")}
                onClick={() => setFilter(f)}
              >
                {f} <span className="pillCount">{counts[f] || 0}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="row gap wrap">
          <button type="button" className="btn small secondary" onClick={onImportHar}>
            <Upload size={13} /> Import HAR
          </button>
          <button
            type="button"
            className="btn small secondary"
            disabled={!requests.some(r=>r.startedDateTime||r.observedAt)}
            onClick={() => exportHar(requests, projectName)}
          >
            <Download size={13} /> Export HAR
          </button>
          {canCapture && (
            <button type="button" className="btn small" disabled={busy} onClick={onCapture}>
              <RefreshCw size={13} /> Optional browser capture
            </button>
          )}
        </div>
      </div>

      {/* Summary bar */}
      <div className="mono dim row spread wrap gap" style={{ fontSize: 11, paddingInline: 4 }}>
        <span>
          {rows.length} / {requests.length} observed records · {failedCount} failed · {requests.some(r=>Number.isFinite(r.transferSize))?fmtBytes(totalTransferred):"Transfer size not measured"} · Timelines relative to each capture
        </span>
        <span>
          <span style={{ color: "#94a3b8" }}>■ Queue</span>{" "}
          <span style={{ color: "#a78bfa" }}>■ DNS</span>{" "}
          <span style={{ color: "#fbbf24" }}>■ TCP</span>{" "}
          <span style={{ color: "#f472b6" }}>■ TLS</span>{" "}
          <span style={{ color: "#34d399" }}>■ TTFB</span>{" "}
          <span style={{ color: "#60a5fa" }}>■ Download</span>
        </span>
      </div>

      {/* Split DevTools Table + Drawer */}
      <div className={"netSplit " + (selected ? "has-drawer" : "")}>
        <div className="surface netTableWrap">
          {rows.length === 0 ? (
            <div className="chartEmpty" style={{ margin: 12 }}>
              {requests.length === 0
                ? "No requests yet. Run website analysis, send an API request, or import HAR. Browser capture is optional."
                : "No requests match your current filter."}
            </div>
          ) : (
            <table className="netTable mono">
              <thead>
                <tr>
                  <th>
                    <button type="button" onClick={() => toggleSort("name")}>
                      Name <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th>Method</th>
                  <th>
                    <button type="button" onClick={() => toggleSort("status")}>
                      Status <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th>Type</th>
                  <th>Initiator</th>
                  <th>
                    <button type="button" onClick={() => toggleSort("transferSize")}>
                      Transferred <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th>Size</th>
                  <th>
                    <button type="button" onClick={() => toggleSort("durationMs")}>
                      Time <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th style={{ minWidth: 160 }}>Waterfall</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const isBad = r.failed || !r.status || r.status >= 400;
                  const t = r.timings || {};
                  const timed = Boolean(r.timingGroup && Number.isFinite(r.startOffsetMs) && Number.isFinite(r.durationMs));
                  const maxTimelineMs = timelineGroups[r.timingGroup] || 1;
                  const startPct = timed ? r.startOffsetMs / maxTimelineMs * 100 : 0;
                  const durPct = timed ? Math.max(1, r.durationMs / maxTimelineMs * 100) : 0;
                  const totalParts = Math.max(1, (t.dnsMs || 0) + (t.connectMs || 0) + (t.sslMs || 0) + (t.ttfbMs || 0) + (t.downloadMs || 0));
                  const name = r.name || String(r.url || "").split("/").filter(Boolean).pop() || "/";
                  return (
                    <tr
                      key={r.id || i}
                      className={(selected?.id === r.id && selected?.url === r.url ? "selected " : "") + (isBad ? "is-bad" : "")}
                      onClick={() => {
                        setSelected(r);
                        setDrawerTab("general");
                      }}
                    >
                      <td className="netName" title={r.url+" · "+(r.evidenceSource||"Observed capture")}>
                        {name.slice(0, 34)}
                      </td>
                      <td>{r.method || "GET"}</td>
                      <td>
                        <span className={isBad ? "netStatus bad" : "netStatus ok"}>
                          {r.failed ? "ERR" : r.status || "0"}
                        </span>
                        {r.fromCache && <small className="dim"> (cache)</small>}
                      </td>
                      <td className="dim">{r.resourceType || "Other"}</td>
                      <td className="dim netInit" title={r.initiator || ""}>
                        {(r.initiator || "—").replace(/^https?:\/\/[^/]+/, "").slice(0, 24)}
                      </td>
                      <td>{r.fromCache ? "cache" : fmtBytes(r.transferSize)}</td>
                      <td className="dim">{fmtBytes(r.resourceSize)}</td>
                      <td>{r.durationMs == null ? "—" : `${r.durationMs} ms`}</td>
                      <td>
                        {timed ? <div className="wfTrack" title={r.evidenceSource+" · relative to this capture"}>
                          <div
                            className="wfBar"
                            style={{ left: `${Math.min(98, startPct)}%`, width: `${Math.min(100 - Math.min(98, startPct), durPct)}%` }}
                          >
                            {isBad ? (
                              <span style={{ width: "100%", background: "#ef4444" }} />
                            ) : (
                              <>
                                {(t.dnsMs || 0) > 0 && <span style={{ width: `${(t.dnsMs / totalParts) * 100}%`, background: "#a78bfa" }} />}
                                {(t.connectMs || 0) > 0 && <span style={{ width: `${(t.connectMs / totalParts) * 100}%`, background: "#fbbf24" }} />}
                                {(t.sslMs || 0) > 0 && <span style={{ width: `${(t.sslMs / totalParts) * 100}%`, background: "#f472b6" }} />}
                                {(t.ttfbMs || 0) > 0 && <span style={{ width: `${(t.ttfbMs / totalParts) * 100}%`, background: "#34d399" }} />}
                                <span style={{ flex: 1, background: "#60a5fa" }} />
                              </>
                            )}
                          </div>
                        </div> : <span className="dim" title="No measured start timestamp">Not timed</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Request Inspector Drawer */}
        {selected && (
          <aside className="surface pad netDrawer flow" aria-label="Request details drawer">
            <div className="row spread">
              <strong className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>
                {selected.method} {selected.name || selected.url}
              </strong>
              <button type="button" className="icon" onClick={() => setSelected(null)} aria-label="Close drawer">
                <X size={14} />
              </button>
            </div>

            <div className="row gap wrap">
              {[
                ["general", "General"],
                ["headers", "Headers"],
                ["payload", "Payload / Query"],
                ["preview", "Preview"],
                ["response", "Response"],
                ["cookies", "Cookies"],
                ["timing", "Timing"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={"pillBtn " + (drawerTab === id ? "active" : "")}
                  style={{ fontSize: 10 }}
                  onClick={() => setDrawerTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {drawerTab === "general" && (
              <dl className="kvList mono">
                <div><dt>URL</dt><dd>{selected.url}</dd></div>
                <div><dt>Method</dt><dd>{selected.method}</dd></div>
                <div><dt>Status</dt><dd>{selected.failed ? `Failed (${selected.failureReason || "Error"})` : selected.status || "Unavailable"}</dd></div>
                <div><dt>Resource Type</dt><dd>{selected.resourceType}</dd></div>
                <div><dt>MIME Type</dt><dd>{selected.mimeType || "Unavailable"}</dd></div>
                <div><dt>Initiator</dt><dd>{selected.initiator || "Unavailable"}</dd></div>
                <div><dt>From Cache</dt><dd>{selected.fromCache ? "Yes (Disk/Prefetch/SW)" : "No"}</dd></div>
                <div><dt>Transferred / Size</dt><dd>{fmtBytes(selected.transferSize)} / {fmtBytes(selected.resourceSize)}</dd></div>
                <div><dt>Duration</dt><dd>{selected.durationMs == null ? "Unavailable" : `${selected.durationMs} ms`}</dd></div>
              </dl>
            )}

            {drawerTab === "headers" && (
              <div className="flow">
                <div>
                  <span className="label">Request Headers (Redacted)</span>
                  <pre className="response" style={{ marginTop: 6, fontSize: 11 }}>
                    {JSON.stringify(selected.requestHeaders || {}, null, 2)}
                  </pre>
                </div>
                <div>
                  <span className="label">Response Headers (Redacted)</span>
                  <pre className="response" style={{ marginTop: 6, fontSize: 11 }}>
                    {JSON.stringify(selected.responseHeaders || {}, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            {drawerTab === "payload" && (
              <div className="flow">
                <div>
                  <span className="label">Query Parameters</span>
                  {selected.queryParams?.length ? (
                    <pre className="response" style={{ marginTop: 6, fontSize: 11 }}>
                      {JSON.stringify(selected.queryParams, null, 2)}
                    </pre>
                  ) : (
                    <p className="hint" style={{ marginTop: 4 }}>No query parameters (or scrubbed for privacy).</p>
                  )}
                </div>
                <div>
                  <span className="label">Request Payload (Redacted)</span>
                  {selected.postData ? (
                    <pre className="response" style={{ marginTop: 6, fontSize: 11 }}>{selected.postData}</pre>
                  ) : (
                    <p className="hint" style={{ marginTop: 4 }}>No request body captured.</p>
                  )}
                </div>
              </div>
            )}

            {drawerTab === "preview" && (
              <div>
                {selected.responsePreviewAvailable ? (
                  <pre className="response" style={{ fontSize: 11, maxHeight: 340 }}>
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(selected.responsePreview), null, 2);
                      } catch {
                        return selected.responsePreview;
                      }
                    })()}
                  </pre>
                ) : (
                  <p className="hint">Response preview unavailable (binary, cross-origin restricted, empty, or omitted).</p>
                )}
              </div>
            )}

            {drawerTab === "response" && (
              <div>
                {selected.responsePreviewAvailable ? (
                  <pre className="response" style={{ fontSize: 11, maxHeight: 340 }}>{selected.responsePreview}</pre>
                ) : (
                  <p className="hint">Raw response body unavailable (sensitive fields redacted &amp; capped at 12 KB).</p>
                )}
              </div>
            )}

            {drawerTab === "cookies" && (
              <p className="hint">
                Cookie header values are strictly redacted by default (`[redacted]`) for security. Inspect cookie metadata flags (`HttpOnly`, `Secure`, `SameSite`) in <em>SEO &amp; Accessibility &rarr; Storage</em> after a live audit.
              </p>
            )}

            {drawerTab === "timing" && (
              <dl className="kvList mono">
                {[
                  ["Queueing", selected.timings?.queueingMs],
                  ["DNS Lookup", selected.timings?.dnsMs],
                  ["TCP Connect", selected.timings?.connectMs],
                  ["TLS / SSL", selected.timings?.sslMs],
                  ["Sending", selected.timings?.sendMs],
                  ["Waiting (TTFB)", selected.timings?.ttfbMs],
                  ["Downloading", selected.timings?.downloadMs],
                  ["Total Duration", selected.durationMs],
                ].map(([label, val]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{typeof val === "number" ? `${val} ms` : "Unavailable"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
