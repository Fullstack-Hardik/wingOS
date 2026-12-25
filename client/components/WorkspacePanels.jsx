"use client";
import { createContext, useContext, useState, useRef, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Play,
  Upload,
  Trash2,
  Send,
  FolderCode,
  Check,
  Copy,
  Save,
  Download,
  ExternalLink,
  Newspaper,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import DataTable from "./DataTable";

// Lazy-load heavy visualization bundles cleanly on client only.
const StatusDistributionChart = dynamic(
  () => import("./charts/AnalyticsCharts").then((m) => m.StatusDistributionChart),
  { ssr: false, loading: () => <div className="chartEmpty">Loading chart…</div> },
);
const LatencyTimelineChart = dynamic(
  () => import("./charts/AnalyticsCharts").then((m) => m.LatencyTimelineChart),
  { ssr: false, loading: () => <div className="chartEmpty">Loading latency chart…</div> },
);
const AuditScoresChart = dynamic(
  () => import("./charts/AnalyticsCharts").then((m) => m.AuditScoresChart),
  { ssr: false, loading: () => <div className="chartEmpty">Loading audit scores…</div> },
);
const SeverityChart = dynamic(
  () => import("./charts/AnalyticsCharts").then((m) => m.SeverityChart),
  { ssr: false, loading: () => <div className="chartEmpty">Loading severity breakdown…</div> },
);
const NetworkWaterfall = dynamic(
  () => import("./charts/WaterfallChart").then((m) => m.NetworkWaterfall),
  { ssr: false, loading: () => <div className="chartEmpty">Loading waterfall…</div> },
);
const ResourceExecutionTimeline = dynamic(
  () => import("./charts/WaterfallChart").then((m) => m.ResourceExecutionTimeline),
  { ssr: false, loading: () => <div className="chartEmpty">Loading resource timeline…</div> },
);
const ArchitectureFlow = dynamic(() => import("./charts/ArchitectureFlow"), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading architecture canvas…</div>,
});

export const WorkspaceContext = createContext(null);
export const useWorkspace = () => useContext(WorkspaceContext);

function FindingCard({ f }) {
  const [open, setOpen] = useState(f.severity === "critical" || f.severity === "high");
  return (
    <article className="outcomeCard">
      <button
        type="button"
        className="outcomeHead"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <div className="row gap wrap" style={{ flex: 1, textAlign: "left" }}>
          <span className={"sevTag " + f.severity}>{f.severity}</span>
          <span className={"certTag " + f.certainty.toLowerCase()}>{f.certainty}</span>
          <strong>{f.title}</strong>
        </div>
        <span className="mono dim" style={{ fontSize: 11 }}>{open ? "Hide" : "Inspect"}</span>
      </button>
      {open && (
        <dl className="outcomeGrid">
          <div><dt>What happened</dt><dd>{f.what}</dd></div>
          <div><dt>Where</dt><dd className="mono">{f.where}</dd></div>
          <div><dt>Evidence</dt><dd className="mono">{f.evidence}</dd></div>
          <div><dt>Why it may occur</dt><dd>{f.why}</dd></div>
          <div><dt>Impact</dt><dd>{f.impact}</dd></div>
          <div><dt>How to fix</dt><dd className="orange">{f.fix}</dd></div>
        </dl>
      )}
    </article>
  );
}

export function OverviewPanel() {
  const ws = useWorkspace();
  const [statusFilter, setStatusFilter] = useState("");
  const endpointCols = useMemo(
    () => [
      { accessorKey: "method", header: "Method", cell: (c) => <span className="orange mono">{c.getValue()}</span> },
      { accessorKey: "path", header: "Endpoint", cell: (c) => <span className="mono">{c.getValue()}</span> },
      { accessorKey: "count", header: "Hits" },
      { accessorKey: "successRate", header: "Health", cell: (c) => <span className={c.getValue() < 90 ? "orange" : ""}>{c.getValue()}%</span> },
      { accessorKey: "p95Ms", header: "p95 (ms)", cell: (c) => <span className="mono">{c.getValue() == null ? "—" : `${c.getValue()} ms`}</span> },
    ],
    [],
  );

  const filteredNet = useMemo(() => {
    if (!statusFilter) return ws.network;
    return ws.network.filter((r) => {
      if (statusFilter === "Unreadable") return !r.status;
      if (statusFilter === "2xx") return r.status >= 200 && r.status < 300;
      if (statusFilter === "3xx") return r.status >= 300 && r.status < 400;
      if (statusFilter === "4xx") return r.status >= 400 && r.status < 500;
      if (statusFilter === "5xx") return r.status >= 500;
      return true;
    });
  }, [ws.network, statusFilter]);

  return (
    <div className="panelPad flow">
      <div className="metrics">
        <button className="surface" onClick={() => ws.openPanel("network")}>
          <span>Observed Requests</span>
          <strong>{ws.network.length}</strong>
        </button>
        <button className="surface" onClick={() => ws.openPanel("network")}>
          <span>Failed / Unreadable</span>
          <strong className={ws.summary.failed ? "orange" : ""}>{ws.summary.failed}</strong>
        </button>
        <button className="surface" onClick={() => ws.openPanel("console")}>
          <span>Console Errors</span>
          <strong className={ws.summary.errors ? "orange" : ""}>{ws.summary.errors}</strong>
        </button>
        <button className="surface" onClick={() => ws.openPanel("routes")}>
          <span>Mapped Routes</span>
          <strong>{ws.code.routes.length}</strong>
        </button>
      </div>

      {ws.page && (
        <div className="surface pad row spread wrap gap">
          <div>
            <strong>{ws.page.html?.title || ws.page.url}</strong>
            <p className="mono dim">
              HTTP {ws.page.status} · TTFB {ws.page.ttfbMs ?? ws.page.ms} ms · Total {ws.page.ms} ms · {ws.page.type}
            </p>
          </div>
          <div className="row gap wrap">
            {ws.audits.seo && <span className="pillBadge">SEO {ws.audits.seo.score}%</span>}
            {ws.audits.security && <span className="pillBadge">Headers {ws.audits.security.score}%</span>}
            {ws.audits.performance && <span className="pillBadge">Perf {ws.audits.performance.score}%</span>}
          </div>
        </div>
      )}

      <div className="twoColCharts">
        <div className="surface pad flow">
          <div className="row spread">
            <h3>HTTP Status Distribution</h3>
            {statusFilter && (
              <button className="textLink orange" onClick={() => setStatusFilter("")}>
                Clear ({statusFilter})
              </button>
            )}
          </div>
          <StatusDistributionChart
            network={ws.network}
            onFilterClass={(cls) => setStatusFilter((cur) => (cur === cls ? "" : cls))}
          />
        </div>
        <div className="surface pad flow">
          <h3>API Response Latency</h3>
          <LatencyTimelineChart network={filteredNet} />
        </div>
      </div>

      <div className="surface pad flow">
        <div className="row spread">
          <h3>Endpoint Health Monitoring</h3>
          <span className="mono dim" style={{ fontSize: 11 }}>{ws.endpoints.length} endpoints</span>
        </div>
        <DataTable
          data={ws.endpoints}
          columns={endpointCols}
          emptyText="No endpoints observed yet."
          searchPlaceholder="Filter endpoints…"
        />
      </div>
    </div>
  );
}

export function NetworkPanel() {
  const ws = useWorkspace();
  const [statusClass, setStatusClass] = useState("all");
  const filtered = useMemo(
    () =>
      ws.network
        .filter((r) => {
          if (statusClass === "all") return true;
          if (statusClass === "fail") return !r.status || r.status >= 400;
          if (statusClass === "slow") return (r.ms ?? 0) >= 1000;
          return true;
        })
        .slice()
        .reverse(),
    [ws.network, statusClass],
  );

  const cols = useMemo(
    () => [
      { accessorKey: "method", header: "Method", cell: (c) => <span className="orange mono">{c.getValue()}</span> },
      { accessorKey: "path", header: "Path", cell: (c) => <span className="mono">{c.getValue()}</span> },
      {
        accessorKey: "status",
        header: "Status",
        cell: (c) => {
          const v = c.getValue();
          return <span className={!v || v >= 400 ? "orange mono" : "mono"}>{v || "Unreadable"}</span>;
        },
      },
      { accessorKey: "ms", header: "Time", cell: (c) => <span className="mono">{c.getValue() == null ? "—" : `${c.getValue()} ms`}</span> },
      { accessorKey: "source", header: "Source" },
    ],
    [],
  );

  return (
    <div className="panelPad flow">
      <div className="row spread wrap gap">
        <div className="row gap wrap">
          {["all", "fail", "slow"].map((f) => (
            <button
              key={f}
              className={"pillBtn " + (statusClass === f ? "active" : "")}
              onClick={() => setStatusClass(f)}
            >
              {f === "all" ? "All Requests" : f === "fail" ? "Failed / 0" : "Slow (>=1s)"}
            </button>
          ))}
        </div>
        <div className="row gap">
          <button className="btn small secondary" onClick={() => ws.triggerHarImport()}>
            <Upload size={14} /> Import HAR
          </button>
          <button className="icon" aria-label="Clear network" onClick={() => ws.clearNetwork()}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="surface pad flow">
        <h3>Request Waterfall (D3.js)</h3>
        <NetworkWaterfall network={filtered.slice().reverse()} />
      </div>

      <div className="surface pad">
        <DataTable
          data={filtered}
          columns={cols}
          emptyText="No network requests captured yet."
          searchPlaceholder="Filter requests…"
        />
      </div>
    </div>
  );
}

export function ApiClientPanel() {
  const ws = useWorkspace();
  return (
    <div className="panelPad flow">
      <form onSubmit={ws.sendApiRequest} className="surface pad flow">
        <div className="row spread stack gap">
          <h3>API Request Runner</h3>
          <div className="modeToggle">
            <button
              type="button"
              className={ws.reqMode === "server" ? "active" : ""}
              onClick={() => ws.setReqMode("server")}
            >
              Server Proxy (no CORS)
            </button>
            <button
              type="button"
              className={ws.reqMode === "browser" ? "active" : ""}
              onClick={() => ws.setReqMode("browser")}
            >
              Browser Direct
            </button>
          </div>
        </div>
        <div className="row gap requestBar">
          <select value={ws.reqMethod} onChange={(e) => ws.setReqMethod(e.target.value)} aria-label="HTTP Method">
            {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            value={ws.reqUrl}
            onChange={(e) => ws.setReqUrl(e.target.value)}
            placeholder="https://api.example.com/v1/endpoint"
            required
          />
          <button className="btn small" disabled={!!ws.busy}>
            <Play size={13} /> Send
          </button>
        </div>
        <div className="twoColForm">
          <label>
            Headers (JSON)
            <textarea rows={4} className="mono" value={ws.reqHeaders} onChange={(e) => ws.setReqHeaders(e.target.value)} />
          </label>
          {!["GET", "HEAD"].includes(ws.reqMethod) && (
            <label>
              Request Body
              <textarea rows={4} className="mono" value={ws.reqBody} onChange={(e) => ws.setReqBody(e.target.value)} />
            </label>
          )}
        </div>
        {ws.reply && (
          <div className="flow">
            <div className="row spread">
              <span className="mono orange">
                HTTP {ws.reply.status} · {ws.reply.ms} ms · {ws.reply.contentType || "unknown"}
              </span>
              {ws.reply.limited && <span className="dim mono">Truncated preview</span>}
            </div>
            <pre className="response">{ws.reply.body || "(empty body)"}</pre>
          </div>
        )}
      </form>

      <form onSubmit={ws.runRapidPostman} className="surface pad flow">
        <div className="row spread stack">
          <div>
            <h3>API Collection Proxy</h3>
            <p className="hint">Send server-side proxy calls to your configured API collection host.</p>
          </div>
          <span className={"statusPill " + (ws.providers.postman ? "ok" : "warn")}>
            {ws.providers.postman ? "Configured" : "Unavailable"}
          </span>
        </div>
        <div className="row gap requestBar">
          <select value={ws.pmMethod} onChange={(e) => ws.setPmMethod(e.target.value)}>
            {["GET", "POST", "PUT", "DELETE"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input value={ws.pmPath} onChange={(e) => ws.setPmPath(e.target.value)} placeholder="/collections" />
          <button className="btn small secondary" disabled={!!ws.busy || !ws.providers.postman}>
            Send
          </button>
        </div>
        {ws.pmResult && (
          <pre className="response">
            {typeof ws.pmResult.data === "string"
              ? ws.pmResult.data
              : JSON.stringify(ws.pmResult.data, null, 2)}
          </pre>
        )}
      </form>
    </div>
  );
}

export function RoutesPanel() {
  const ws = useWorkspace();
  const cols = useMemo(
    () => [
      { accessorKey: "method", header: "Method", cell: (c) => <span className="orange mono">{c.getValue()}</span> },
      { accessorKey: "path", header: "Route Path", cell: (c) => <span className="mono">{c.getValue()}</span> },
      {
        accessorKey: "file",
        header: "File",
        cell: (c) => {
          const row = c.row.original;
          if (ws.code.repo && ws.code.commit) {
            return (
              <a
                className="textLink"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://github.com/${ws.code.repo}/blob/${ws.code.commit}/${row.file.split("/").map(encodeURIComponent).join("/")}#L${row.line}`}
              >
                {row.file} ↗
              </a>
            );
          }
          return <span className="mono">{row.file}</span>;
        },
      },
      { accessorKey: "line", header: "Line", cell: (c) => <span className="mono">{c.getValue()}</span> },
      {
        id: "action",
        header: "Action",
        enableSorting: false,
        cell: (c) => {
          const r = c.row.original;
          if (!ws.project.url || !/^\/(?!\/)/.test(r.path)) return "—";
          return (
            <button
              className="textLink orange"
              onClick={() => ws.prepareRouteInClient(r)}
            >
              Prepare in API Client
            </button>
          );
        },
      },
    ],
    [ws],
  );

  return (
    <div className="panelPad flow">
      <div className="surface pad">
        <DataTable
          data={ws.code.routes || []}
          columns={cols}
          emptyText="Scan a local folder or GitHub repository in Source Code to list mapped route handlers."
          searchPlaceholder="Filter route paths or files…"
        />
      </div>
    </div>
  );
}

export function ArchitecturePanel() {
  const ws = useWorkspace();
  return (
    <div className="panelPad flow">
      <div className="surface pad flow">
        <ArchitectureFlow project={ws.project} network={ws.network} code={ws.code} />
      </div>
    </div>
  );
}

export function SourceCodePanel() {
  const ws = useWorkspace();
  return (
    <div className="panelPad flow">
      <section className="surface pad flow">
        <h3>Scan Source Code</h3>
        <p className="hint">
          Static analysis scans Express, Fastify, Next.js App Router, Pages API routes, imports, and package.json dependencies without executing files.
        </p>
        <div className="row gap wrap">
          {ws.onImport && !ws.project.localOnly && (
            <button className="btn small" disabled={!!ws.busy} onClick={() => ws.onImport()}>
              <FolderCode size={15} /> Connect GitHub Repo
            </button>
          )}
          <button className="btn small secondary" disabled={!!ws.busy} onClick={() => ws.triggerFolderPick()}>
            <FolderCode size={15} /> Scan Local Folder
          </button>
        </div>
        <form
          className="row gap stack"
          onSubmit={(e) => {
            e.preventDefault();
            ws.analyzeGitHubRepo();
          }}
        >
          <input
            value={ws.repoInput}
            onChange={(e) => ws.setRepoInput(e.target.value)}
            placeholder="owner/repository or https://github.com/owner/repo"
            required
          />
          <button className="btn small" disabled={!!ws.busy}>
            Analyze Public Repo <ArrowRight size={14} />
          </button>
        </form>
        {ws.code.files > 0 && (
          <p className="mono dim">
            Scanned {ws.code.files} of {ws.code.available} eligible files · {ws.code.routes.length} routes · {ws.code.packages?.length || 0} dependencies
          </p>
        )}
      </section>

      {ws.code.packages?.length > 0 && (
        <section className="surface pad flow">
          <h3>Dependencies ({ws.code.packages.length})</h3>
          <div className="pkgChips">
            {ws.code.packages.slice(0, 40).map((p, i) => (
              <span key={i} className="pkgChip mono">
                {p.name} <small className="dim">{p.version}</small>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function ConsolePanel() {
  const ws = useWorkspace();
  const [tag, setTag] = useState("");
  const [copied, setCopied] = useState(false);
  const frameRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    setTag(`<script src="${location.origin}/wingos-bridge.js"></script>`);
  }, []);

  useEffect(() => {
    if (!running || !ws.project.url) return;
    const targetOrigin = new URL(ws.project.url).origin;
    function receive(e) {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow || e.origin !== targetOrigin || e.data?.wing !== "wingos-v1") return;
      if (e.data.kind === "ready") setConnected(true);
      else ws.ingestBridgeEvent(e.data);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [running, ws]);

  const isLocalTarget = ws.project.url && ["localhost", "127.0.0.1"].includes(new URL(ws.project.url).hostname);

  return (
    <div className="panelPad flow">
      <details className="surface pad">
        <summary>Live Console &amp; Fetch Bridge (dev builds)</summary>
        <p className="hint">Add before app scripts in local dev only; remove before shipping.</p>
        <div className="snippet">
          <code>{tag}</code>
          <button
            className="icon"
            aria-label="Copy bridge"
            onClick={async () => {
              await navigator.clipboard.writeText(tag).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>
        {isLocalTarget && (
          <div style={{ marginTop: 10 }}>
            <button className="btn small secondary" onClick={() => { setRunning(!running); setConnected(false); }}>
              {running ? "Stop Preview" : "Open Local Dev Bridge"}
            </button>
            {running && (
              <div style={{ marginTop: 10 }}>
                <p className="mono dim">{connected ? "Bridge connected" : "Waiting for bridge script…"}</p>
                {connected && ws.bridgePerf?.length > 0 && (
                  <div className="kvGrid mono" style={{ margin: "10px 0" }}>
                    {ws.bridgePerf.map(([k, v]) => (
                      <div key={k}>
                        <span>{k}</span>
                        <strong>{v}{k !== "resources" ? " ms" : ""}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <iframe
                  title="Local dev bridge"
                  sandbox="allow-scripts allow-same-origin"
                  referrerPolicy="no-referrer"
                  width="100%"
                  height="260"
                  ref={frameRef}
                  src={ws.project.url}
                />
              </div>
            )}
          </div>
        )}
      </details>

      <div className="surface pad">
        <div className="row spread">
          <h3>Console Events ({ws.events.length})</h3>
          <button className="icon" onClick={() => ws.clearEvents()} aria-label="Clear console">
            <Trash2 size={15} />
          </button>
        </div>
        {ws.events.length ? (
          ws.events.map((x, i) => (
            <div className="event mono" key={i}>
              <span className="orange">{x.kind}</span>
              <span>{x.message}</span>
            </div>
          ))
        ) : (
          <p className="hint">No console events captured yet.</p>
        )}
      </div>

      <form
        className="surface pad flow"
        onSubmit={(e) => {
          e.preventDefault();
          const txt = new FormData(e.currentTarget).get("logs");
          ws.addRawConsoleLines(txt);
          e.currentTarget.reset();
        }}
      >
        <textarea name="logs" rows={4} maxLength={24000} placeholder="Paste stack traces or console output…" required />
        <button className="btn small">Add Console Output</button>
      </form>
    </div>
  );
}

export function PerformancePanel() {
  const ws = useWorkspace();
  const perf = ws.audits.performance;
  return (
    <div className="panelPad flow">
      <div className="surface pad flow">
        <div className="row spread wrap gap">
          <h3>Observed Audit Scores</h3>
          <button className="btn small" disabled={!ws.project.url || !!ws.busy} onClick={() => ws.analyzeServerUrl()}>
            <RefreshCw size={14} /> Refresh Audit
          </button>
        </div>
        <AuditScoresChart audits={ws.audits} />
      </div>

      {perf && (
        <div className="kvGrid mono">
          <div><span>Observed Score</span><strong>{perf.score}%</strong></div>
          <div><span>TTFB (Headers)</span><strong>{perf.ttfbMs ?? "—"} ms</strong></div>
          <div><span>Avg Latency</span><strong>{perf.avgMs ?? "—"} ms</strong></div>
          <div><span>p95 Latency</span><strong>{perf.p95Ms ?? "—"} ms</strong></div>
          <div><span>Slow (&gt;=1000ms)</span><strong>{perf.slowCount}</strong></div>
          <div><span>Blocking Scripts</span><strong>{perf.renderBlockingScripts} / {perf.externalScriptsCount}</strong></div>
        </div>
      )}

      <div className="surface pad flow">
        <h3>Resource &amp; Response Timing Timeline (D3.js)</h3>
        <ResourceExecutionTimeline page={ws.page} />
      </div>
    </div>
  );
}

export function SecurityPanel() {
  const ws = useWorkspace();
  const sec = ws.audits.security;
  const secFindings = ws.outcomes.filter((f) => f.category === "Security" || f.severity === "critical" || f.severity === "high");

  return (
    <div className="panelPad flow">
      <div className="twoColCharts">
        <div className="surface pad flow">
          <div className="row spread">
            <h3>Security Headers Audit</h3>
            {sec && <span className="pillBadge">{sec.score}%</span>}
          </div>
          {sec ? (
            <div className="checkList">
              {sec.checks.map((c) => (
                <div key={c.id} className="checkRow">
                  {c.pass ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className="orange" />}
                  <div>
                    <strong>{c.label}</strong>
                    <div className="mono dim" style={{ fontSize: 11 }}>{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="hint">Run Analyze URL to inspect response security headers.</p>
          )}
        </div>

        <div className="surface pad flow">
          <h3>Findings by Severity</h3>
          <SeverityChart findings={ws.outcomes} />
        </div>
      </div>

      {secFindings.length > 0 && (
        <div className="flow">
          <h3>Security &amp; High-Severity Outcomes</h3>
          {secFindings.map((f) => <FindingCard key={f.id} f={f} />)}
        </div>
      )}
    </div>
  );
}

export function SeoPanel() {
  const ws = useWorkspace();
  const seo = ws.audits.seo;
  const html = ws.page?.html;

  return (
    <div className="panelPad flow">
      <div className="surface pad flow">
        <div className="row spread">
          <h3>On-Page SEO Audit</h3>
          {seo && <span className="pillBadge">{seo.score}%</span>}
        </div>
        {seo ? (
          <div className="checkList">
            {seo.checks.map((c) => (
              <div key={c.id} className="checkRow">
                {c.pass ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className="orange" />}
                <div>
                  <strong>{c.label}</strong>
                  <div className="mono dim" style={{ fontSize: 11 }}>{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="hint">Run Analyze URL to parse HTML title, description, canonical, OpenGraph, and alt tags.</p>
        )}
      </div>

      {html && (
        <div className="twoColCharts">
          <div className="surface pad flow">
            <h3>Observed Heading Content</h3>
            <p className="mono dim">H1: {html.h1} · H2: {html.h2} · H3: {html.h3}</p>
            {html.h1Texts?.length ? (
              html.h1Texts.map((t, i) => <div key={i} className="mono">H1 #{i + 1}: {t}</div>)
            ) : (
              <p className="hint">No &lt;h1&gt; text observed.</p>
            )}
          </div>
          <div className="surface pad flow">
            <h3>Image Accessibility ({html.missingAlt} missing alt)</h3>
            {html.imagesList?.filter((img) => !img.hasAlt).slice(0, 8).map((img, i) => (
              <div key={i} className="mono orange" style={{ fontSize: 11 }}>
                Missing alt: {img.src || "(inline / no src)"}
              </div>
            ))}
            {html.missingAlt === 0 && <p className="hint">All observed images include alt attributes.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function ReportsPanel() {
  const ws = useWorkspace();
  return (
    <div className="panelPad flow">
      <div className="surface pad row spread wrap gap">
        <input
          value={ws.reportLabel}
          onChange={(e) => ws.setReportLabel(e.target.value)}
          placeholder="Snapshot label (e.g., After CORS fix)"
          style={{ maxWidth: 340 }}
        />
        <div className="row gap">
          <button
            className="btn small"
            disabled={!ws.has || !!ws.busy || ws.project.localOnly}
            title={ws.project.localOnly ? "Save disabled for standalone local folder inspections" : "Save snapshot to workspace history"}
            onClick={ws.saveSnapshot}
          >
            <Save size={14} /> Save Snapshot
          </button>
          <button className="btn small secondary" disabled={!ws.has} onClick={ws.exportReport}>
            <Download size={14} /> Export JSON
          </button>
        </div>
      </div>

      <div className="surface pad flow">
        <h3>Saved Snapshots ({ws.savedReports.length})</h3>
        {ws.savedReports.length ? (
          ws.savedReports.map((r) => (
            <article key={r.id} className="finding row spread gap stack">
              <div>
                <strong>{r.label}</strong>
                <p className="mono dim">
                  {new Date(r.created).toLocaleString()} · {r.summary?.requests ?? 0} req · {r.summary?.failed ?? 0} failed
                </p>
              </div>
              <div className="row gap">
                <button className="btn small secondary" onClick={() => ws.loadSnapshot(r)}>Load</button>
                <button className="icon" onClick={() => ws.deleteSnapshot(r.id)} aria-label="Delete snapshot">
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))
        ) : (
          <p className="hint">No saved reports yet for this project.</p>
        )}
      </div>
    </div>
  );
}

export function InspectorSidebarPanel() {
  const ws = useWorkspace();
  return (
    <div className="panelPad flow">
      <div className="flow">
        <div className="row spread">
          <h3 className="row gap"><Sparkles size={16} className="orange" /> Outcome Analysis</h3>
          <span className="mono dim" style={{ fontSize: 11 }}>{ws.outcomes.length} findings</span>
        </div>
        {ws.outcomes.map((f) => <FindingCard key={f.id} f={f} />)}
      </div>

      <section className="surface pad flow">
        <div className="row spread">
          <h3>Wing AI Diagnosis</h3>
          <span className={"statusPill " + (ws.providers.ai ? "ok" : "warn")}>
            {ws.providers.ai ? "Ready" : "Unavailable"}
          </span>
        </div>
        {ws.messages.map((m, i) => (
          <article className="finding flow" key={i}>
            <strong>{m.question}</strong>
            {m.plan && (
              <details>
                <summary className="mono orange">Step 1: Planner Hypothesis</summary>
                <p className="answer" style={{ marginTop: 6 }}>{m.plan}</p>
              </details>
            )}
            <p className="answer">{m.answer}</p>
          </article>
        ))}
        <form className="flow" onSubmit={ws.askGroqAI}>
          <textarea
            value={ws.prompt}
            rows={3}
            maxLength={1000}
            onChange={(e) => ws.setPrompt(e.target.value)}
            placeholder="Ask Wing AI about these findings…"
            required
          />
          <label className="check" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={ws.includeNews}
              disabled={!ws.providers.news}
              onChange={(e) => ws.setIncludeNews(e.target.checked)}
            />
            Include world &amp; tech news context
          </label>
          <button className="btn small" disabled={!ws.providers.ai || !!ws.busy || !ws.prompt.trim()}>
            <Send size={13} /> Ask Wing AI
          </button>
        </form>
      </section>

      {ws.providers.news && (
        <section className="surface pad flow">
          <div className="row spread">
            <h3 className="row gap"><Newspaper size={15} className="orange" /> Tech Context</h3>
            <button className="textLink" disabled={!!ws.busy} onClick={() => ws.loadNews("technology")}>
              Refresh
            </button>
          </div>
          {ws.newsData?.articles?.slice(0, 4).map((a, idx) => (
            <a key={idx} href={a.link} target="_blank" rel="noreferrer" className="newsMiniItem">
              <strong>{a.title}</strong>
              <span className="mono dim">{a.source} <ExternalLink size={11} style={{ display: "inline" }} /></span>
            </a>
          ))}
        </section>
      )}
    </div>
  );
}
