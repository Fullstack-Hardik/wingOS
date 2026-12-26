"use client";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Layers, Terminal, Network, Files, Activity, Database, Shield, Sparkles, Copy, Info, RefreshCw, ChevronRight, ChevronDown, AlertCircle, CheckCircle2, Lock } from "lucide-react";
import ConsolePanel from "../console/ConsolePanel";
import NetworkPanel from "../network/NetworkPanel";

const icons = { elements: Layers, console: Terminal, network: Network, sources: Files, performance: Activity, application: Database, security: Shield };

function PromptPanel({ tab, network, events, deep, errors }) {
  const [status, setStatus] = useState("");
  const perf = deep?.performance;
  const failed = network.filter(row => Number(row.status) >= 400).length;
  const prompt = [
    "Review WingOS / " + tab + " with my engineering team.",
    "Evidence from the current view",
    network.length ? network.length + " requests, " + failed + " HTTP 4xx/5xx responses." : "No requests recorded.",
    events.length ? errors + " errors in " + events.length + " console events." : "No console events recorded.",
    "Latest browser snapshot: LCP (ms) " + (perf?.lcpMs ?? "unknown") + ", CLS " + (perf?.cls ?? "unknown") + ", DOM nodes " + (deep?.dom?.totalNodes ?? "unknown"),
    "Findings: separate observations from hypotheses. Treat missing data as unknown.",
    "Next steps: prioritize one issue, suggest a minimal fix and a repeatable check. Ask for missing evidence before diagnosing."
  ].join("\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus("Copied");
    } catch {
      setStatus("Select the prompt and copy manually.");
    }
  }
  return (
    <details className="wingDetails">
      <summary style={{cursor:"pointer"}}><Sparkles size={14} className="orange" /> AI review prompt</summary>
      <h4>Evidence and next steps</h4>
      <pre className="response" style={{whiteSpace:"pre-wrap"}}>{prompt}</pre>
      <div className="row gap wrap">
        <Button type="button" size="sm" variant="outline" onClick={copy}><Copy size={14}/> Copy prompt</Button>
        <span role="status">{status || "Only summary counts and metrics are included. Nothing is sent automatically."}</span>
      </div>
    </details>
  );
}

const SUBTABS = [
  ["elements", "Elements"],
  ["console", "Console"],
  ["network", "Network"],
  ["sources", "Sources"],
  ["performance", "Performance"],
  ["application", "Application"],
  ["security", "Security"],
];

function DomNode({ node, depth = 0, selectedId, onSelect }) {
  const [open, setOpen] = useState(depth < 2);
  const hasKids = node.children?.length > 0;
  return (
    <div>
      <button
        type="button"
        className={"domRow mono " + (selectedId === node.id ? "selected" : "")}
        style={{ paddingLeft: 6 + depth * 12 }}
        onClick={() => { onSelect(node); if (hasKids) setOpen((o) => !o); }}
      >
        {hasKids ? (open ? <ChevronDown size={11} /> : <ChevronRight size={11} />) : <span style={{ width: 11 }} />}
        <span className="orange">&lt;{node.tag}</span>
        {node.elId && <span className="green">#{node.elId}</span>}
        {node.classes?.length > 0 && <span className="dim">.{node.classes.slice(0, 2).join(".")}</span>}
        <span className="orange">&gt;</span>
      </button>
      {open && hasKids && node.children.map((ch) => (
        <DomNode key={ch.id} node={ch} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} />
      ))}
    </div>
  );
}

export default function WebsiteDevTools({
  project,
  deep,
  page,
  sslInfo,
  network = [],
  sourceRoutes = [],
  events = [],
  busy = false,
  onCapture,
  onClearConsole,
  onClearNetwork,
  onScanNetwork,
  networkScan,
  onAddManualConsole,
  onImportHar,
  onOpenSource,
}) {
  const [tab, setTab] = useState("network");
  const [device, setDevice] = useState("desktop");
  const [throttle, setThrottle] = useState("none");
  const [disableCache, setDisableCache] = useState(false);
  const [selection, setSelection] = useState(null);
  const selectedNode = selection?.tree === deep?.dom?.tree ? selection?.node : null;

  const runCapture = (opts = {}) =>
    onCapture?.({ device, throttle, disableCache, preserve: Boolean(opts.preserve) });

  const consoleErrCount = events.filter((c) => c.level === "error" || ["error", "exception", "rejection"].includes(c.kind)).length;

  return (
    <div className="flow">
      <div className="flatBar">
        <div className="devSubTabs" role="tablist" aria-label="Website DevTools panels">
          {SUBTABS.map(([id, label]) => {
            const Icon = icons[id];
            return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={"devSubTab " + (tab === id ? "active" : "")}
              onClick={() => setTab(id)}
            >
              <Icon size={14} aria-hidden /> {label}
              {id === "console" && consoleErrCount > 0 && <em className="badgeCount">{consoleErrCount}</em>}
            </button>
          ); })}
        </div>

        {tab !== "network" && <div className="row gap wrap">
          <select value={device} onChange={(e) => setDevice(e.target.value)} aria-label="Device profile" style={{ width: 112, padding: "4px 7px", fontSize: 11.5 }}>
            <option value="desktop">Desktop</option>
            <option value="mobile">Mobile</option>
          </select>
          <select value={throttle} onChange={(e) => setThrottle(e.target.value)} aria-label="Network throttling" style={{ width: 118, padding: "4px 7px", fontSize: 11.5 }}>
            <option value="none">No throttle</option>
            <option value="fast4g">Fast 4G</option>
            <option value="slow4g">Slow 4G</option>
          </select>
          <label className="miniCheck">
            <input type="checkbox" checked={disableCache} onChange={(e) => setDisableCache(e.target.checked)} />
            Disable cache
          </label>
          <button type="button" className="btn small" disabled={!project.url || busy} onClick={() => runCapture()}>
            <RefreshCw size={12} /> {busy ? "Working…" : "Capture page"}
          </button>
        </div>}
      </div>

      <PromptPanel key={tab} tab={tab} network={network} events={events} deep={deep} errors={consoleErrCount} />
      {tab === "elements" && deep?.dom?.tree && (
        <div className="row gap wrap"><Info size={14}/> {deep.dom.totalNodes} elements · Snapshot limited to 200 nodes and 7 levels below the root</div>
      )}
      {/* ELEMENTS */}
      {tab === "elements" && (
        deep?.dom?.tree ? (
          <div className="domSplit">
            <div className="flatPane domTreePane">
              <DomNode node={deep.dom.tree} selectedId={selectedNode?.id} onSelect={node => setSelection({tree: deep.dom.tree, node})} />
            </div>
            <div className="flatPane pad flow">
              {selectedNode ? (
                <>
                  <strong className="mono orange">&lt;{selectedNode.tag}&gt;</strong>
                  <h4>Layout and computed styles</h4>
                  <dl style={{display:"grid",gridTemplateColumns:"auto minmax(0,1fr)",gap:8}}>
                    {Object.entries({...selectedNode.rect,...selectedNode.computed}).map(([key,value]) => (
                      <div key={key} style={{display:"contents"}}>
                        <dt className="dim">{key}</dt>
                        <dd className="mono" style={{margin:0,overflowWrap:"anywhere"}}>{typeof value === "number" ? value + "px" : value}</dd>
                      </div>
                    ))}
                  </dl>
                  {Object.keys(selectedNode.attrs || {}).length > 0 && <h4>HTML attributes</h4>}
                  {Object.keys(selectedNode.attrs || {}).length > 0 && (
                    <pre className="response" style={{ fontSize: 11 }}>{JSON.stringify(selectedNode.attrs, null, 2)}</pre>
                  )}
                </>
              ) : (
                <p className="hint">Select a DOM node to inspect box dimensions, attributes, and computed CSS.</p>
              )}
            </div>
          </div>
        ) : (
          page?.html ? <div className="auditPanel"><h3>Static HTML inventory · Parse5</h3><p className="hint">Source HTML only. Rendered DOM and computed styles require optional browser capture.</p><div className="seoEvidenceGrid">{[["Title",page.html.title],["H1",page.html.h1],["Images",page.html.images],["Missing alt",page.html.missingAlt],["Scripts",page.html.scripts],["Links",page.html.links]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value??"Not measured"}</strong></div>)}</div></div> : <div className="flatEmpty">Run website analysis for static HTML or optional browser capture for rendered DOM.</div>
        )
      )}

      {/* CONSOLE */}
      {tab === "console" && (
        <ConsolePanel
          events={events}
          busy={busy}
          canCapture={Boolean(project.url)}
          onCapture={runCapture}
          onClear={onClearConsole}
          onAddManual={onAddManualConsole}
        />
      )}

      {/* NETWORK (explicitly distinguishes Observed APIs vs Source-discovered routes) */}
      {tab === "network" && (
        <div className="flow">
          <NetworkPanel
            key={deep?.observedAt}
            capture={deep}
            requests={network}
            projectName={project.name}
            busy={busy}
            canCapture={Boolean(project.url)}
            onCapture={opts => onCapture?.(opts)}
            onScan={onScanNetwork}
            scan={networkScan}
            onClear={onClearNetwork}
            onImportHar={onImportHar}
          />
          {sourceRoutes.length > 0 && (
            <div className="flatSection">
              <div className="row spread">
                <strong style={{ fontSize: 12.5 }}>Source-Discovered Routes ({sourceRoutes.length})</strong>
                <span className="dim" style={{ fontSize: 11 }}>Static repository scan (separate from live observed traffic)</span>
              </div>
              <div className="flatList" style={{ marginTop: 8 }}>
                {sourceRoutes.slice(0, 12).map((r, i) => (
                  <div key={i} className="flatListRow mono" style={{ fontSize: 11 }}>
                    <span><span className="orange">{r.method}</span> {r.path}</span>
                    <button type="button" className="textLink" onClick={() => onOpenSource?.(r.file, r.line)}>
                      {r.file}:{r.line}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SOURCES (explicitly states no private backend code from public URL) */}
      {tab === "sources" && (
        <div className="flatSection flow">
          <p className="hint" style={{ margin: 0 }}>
            Shows publicly loaded stylesheets and JS coverage observed in the browser. WingOS <strong>cannot</strong> access private backend source code from a public website URL — connect GitHub or scan a local folder in <em>Source &amp; Mindmap</em>.
          </p>
          {deep ? (
            <div className="twoColCharts">
              <div>
                <h4 style={{ marginBottom: 8 }}>Loaded Stylesheets ({deep.styles?.stylesheets?.length || 0})</h4>
                {(deep.styles?.stylesheets || []).map((s, i) => (
                  <div key={i} className="flatListRow mono" style={{ fontSize: 11 }}>
                    <span style={{ overflowWrap: "anywhere" }}>{s.href}</span>
                    <span className="dim">{s.crossOriginRestricted ? "CORS restricted" : `${s.ruleCount} rules`}</span>
                  </div>
                ))}
              </div>
              <div>
                <h4 style={{ marginBottom: 8 }}>JS Coverage (CDP Bytecode Estimate)</h4>
                {(deep.performance?.unusedJs?.files || []).slice(0, 12).map((f, i) => (
                  <div key={i} className="flatListRow mono" style={{ fontSize: 11 }}>
                    <span style={{ overflowWrap: "anywhere" }}>{f.url}</span>
                    <span className="orange">{f.unusedPct}% unused</span>
                  </div>
                ))}
                {!deep.performance?.unusedJs?.files?.length && <p className="hint">No script coverage entries recorded.</p>}
              </div>
            </div>
          ) : (
            page?.html ? <div className="twoColCharts"><div><h4>Declared stylesheets</h4>{page.html.stylesheets?.map((url,i)=><div key={i} className="flatListRow mono">{url}</div>)}</div><div><h4>Declared scripts</h4>{page.html.externalScripts?.map((script,i)=><div key={i} className="flatListRow mono">{script.src}</div>)}</div></div> : <div className="flatEmpty">Run website analysis for declared public assets. Runtime coverage requires optional browser capture.</div>
          )}
        </div>
      )}

      {/* PERFORMANCE */}
      {tab === "performance" && (
        deep?.performance ? (
          <div className="flow">
            <div className="statStrip mono">
              <div><small>TTFB</small><strong>{deep.performance.ttfbMs ?? "—"} ms</strong></div>
              <div><small>FCP</small><strong>{deep.performance.fcpMs ?? "—"} ms</strong></div>
              <div><small>LCP</small><strong>{deep.performance.lcpMs ?? "—"} ms</strong></div>
              <div><small>CLS</small><strong>{deep.performance.cls ?? "—"}</strong></div>
              <div><small>TBT</small><strong>{deep.performance.tbtMs ?? "—"} ms</strong></div>
              <div><small>INP (Field)</small><strong className="dim">N/A</strong></div>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Laboratory timings captured via CDP ({device}, throttle: {throttle}, cache {disableCache ? "disabled" : "enabled"}). Use <strong>Performance &amp; SEO</strong> for full Lighthouse audits.
            </p>
          </div>
        ) : (
          page ? <div className="auditPanel"><h3>HTTP response timings</h3><p className="hint">Measured server-side request, not browser rendering.</p><div className="seoEvidenceGrid">{[["TTFB (ms)",page.ttfbMs],["Total HTTP (ms)",page.ms],["HTML bytes",page.bytes]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value??"Not measured"}</strong></div>)}</div></div> : <div className="flatEmpty">Run website analysis to measure HTTP timing; browser capture is optional.</div>
        )
      )}

      {/* APPLICATION */}
      {tab === "application" && (
        deep?.resources ? (
          <div className="twoColCharts">
            <div className="flatSection">
              <h4>Cookies Metadata ({deep.resources.cookies?.length || 0})</h4>
              <p className="hint" style={{ fontSize: 11.5 }}>Values are redacted by default.</p>
              {(deep.resources.cookies || []).map((c, i) => (
                <div key={i} className="flatListRow mono" style={{ fontSize: 11 }}>
                  <strong>{c.name}</strong>
                  <span className="dim">HttpOnly:{String(c.httpOnly)} Secure:{String(c.secure)} SameSite:{c.sameSite}</span>
                </div>
              ))}
            </div>
            <div className="flatSection mono" style={{ fontSize: 11.5 }}>
              <h4>Storage &amp; PWA</h4>
              <div className="flatListRow"><span>localStorage keys</span><span>{deep.resources.localStorage?.length || 0}</span></div>
              <div className="flatListRow"><span>sessionStorage keys</span><span>{deep.resources.sessionStorage?.length || 0}</span></div>
              <div className="flatListRow"><span>Service Workers</span><span>{deep.resources.serviceWorkers?.length || 0}</span></div>
              <div className="flatListRow"><span>Web Manifest</span><span className="dim">{deep.resources.manifestHref || "None"}</span></div>
            </div>
          </div>
        ) : (
          <div className="flatEmpty">Click <strong>{busy ? "Working…" : "Capture page"}</strong> to inspect redacted storage keys, cookie flags, and service workers.</div>
        )
      )}

      {/* SECURITY */}
      {tab === "security" && (
        <div className="flatSection flow">
          <div className="row spread">
            <h4 className="row gap"><Lock size={14} className="orange" /> Transport &amp; Headers</h4>
            <span className="mono dim" style={{ fontSize: 11 }}>
              {sslInfo ? (sslInfo.applicable === false ? "HTTP (no TLS)" : sslInfo.valid ? `TLS valid (${sslInfo.daysRemaining}d left)` : "TLS error") : "SSL not checked"}
            </span>
          </div>
          {page?.security ? (
            [
              ["Content-Security-Policy", page.security.contentSecurityPolicy, page.security.cspHeader || "Missing"],
              ["Strict-Transport-Security", page.security.strictTransportSecurity, page.security.hstsHeader || "Missing"],
              ["X-Frame-Options", Boolean(page.security.xFrameOptions), page.security.xFrameOptions || "Missing"],
              ["X-Content-Type-Options", page.security.xContentTypeOptions === "nosniff", page.security.xContentTypeOptions || "Missing"],
              ["Referrer-Policy", Boolean(page.security.referrerPolicy), page.security.referrerPolicy || "Missing"],
            ].map(([name, ok, detail]) => (
              <div key={name} className="flatListRow mono" style={{ fontSize: 11.5 }}>
                <span className="row gap">{ok ? <CheckCircle2 size={14} className="green" /> : <AlertCircle size={14} className="orange" />} {name}</span>
                <span className="dim">{detail}</span>
              </div>
            ))
          ) : (
            <p className="hint">Run Security / Full Audit to inspect HTTP response headers and TLS certificate details.</p>
          )}
        </div>
      )}
    </div>
  );
}
