"use client";
import { useMemo, useState } from "react";
import {
  MonitorSmartphone,
  Monitor,
  Laptop,
  Tablet,
  Smartphone,
  Loader2,
  Type,
  Heading1,
  Image as ImageIcon,
  Layers,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Sparkles,
  RefreshCw,
  TerminalSquare,
  Code2,
  Globe,
} from "lucide-react";
import { api } from "../lib/api.mjs";
import { sameProjectOrigin } from "../lib/project-knowledge.mjs";
import WebsiteDevTools from "../features/devtools/WebsiteDevTools";

const VIEWPORTS = [
  { id: "desktop", label: "Desktop", width: "100%", icon: Monitor },
  { id: "laptop", label: "Laptop", width: "1024px", icon: Laptop },
  { id: "tablet", label: "Tablet", width: "768px", icon: Tablet },
  { id: "mobile", label: "Mobile", width: "390px", icon: Smartphone },
];

export default function WebPreviewPage({ project, page = null, code = null, inspector, captureBusy, onCapture, onContentAudit }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState({});
  const [activeUrl, setActiveUrl] = useState(inspector?.deep?.url && sameProjectOrigin(project?.url,inspector.deep.url) ? inspector.deep.url : project?.url || "");
  const [viewport, setViewport] = useState(inspector?.deep?.captureOptions?.device || "desktop");
  const [throttle, setThrottle] = useState(inspector?.deep?.captureOptions?.throttle || "none");
  const [disableCache, setDisableCache] = useState(Boolean(inspector?.deep?.captureOptions?.disableCache));
  const [preserve, setPreserve] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [address, setAddress] = useState(activeUrl);
  const [aiSummary, setAiSummary] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const technologies = useMemo(() => {
    const out = [];
    for (const t of page?.technologies || []) {
      out.push({ name: t.name, detail: t.evidence || "Live URL signal", source: "Live" });
    }
    for (const p of (code?.packages || []).filter((x) => !x.dev).slice(0, 18)) {
      out.push({ name: p.name, detail: p.version || "declared", source: "Repo" });
    }
    return out;
  }, [page?.technologies, code?.packages]);

  async function scanSite() {
    if (!project?.url || busy) return;
    setBusy(true);
    setError("");
    setAiSummary("");
    try {
      const res = await api("seo/content-audit", { url: project.url });
      setData(res);
      setInventoryOpen(true);
      onContentAudit?.({ at: Date.now(), totalPages: res.totalPages, fonts: res.allFonts?.length || 0, images: res.allImages?.length || 0, paths: (res.pages || []).slice(0, 30).map(p => p.path) });
      if (res.pages?.length) {
        setExpanded({ [res.pages[0].path]: true });
        selectAddress(res.pages[0].url);
      }
    } catch (e) {
      setError(e.message || "Could not scan site pages.");
    } finally {
      setBusy(false);
    }
  }

  async function summarizeWithAi() {
    if (!data || aiBusy) return;
    setAiBusy(true);
    setError("");
    try {
      const brief = {
        origin: data.origin,
        totalPages: data.totalPages,
        fonts: data.allFonts.map((f) => f.name),
        technologies: technologies.slice(0, 15).map((t) => t.name),
        pages: data.pages.map((p) => ({
          path: p.path,
          title: p.title,
          h1Count: p.headingCounts.h1,
          h1Texts: p.headings.filter((h) => h.tag === "h1").map((h) => h.text),
          wordCount: p.wordCount,
          images: p.images.length,
          missingAlt: p.images.filter((i) => i.missingAlt).length,
        })),
      };
      const res = await api("ai/repair", {
        mode: "short-qa",
        category: "SEO",
        title: "WebPreview Site Audit Summary",
        prompt:
          "Summarize this website's routes, content topics, technologies, fonts, H1 structure, and image alt issues in 5-7 concise bullet points.",
        evidence: JSON.stringify(brief).slice(0, 3500),
      });
      setAiSummary(res.output || "No summary returned.");
    } catch (e) {
      setError(e.message || "AI summary failed.");
    } finally {
      setAiBusy(false);
    }
  }

  const totalH1 = (data?.pages || []).reduce((n, p) => n + (p.headingCounts?.h1 || 0), 0);
  const previewSrc = activeUrl || project?.url || "";
  const capture = inspector?.deep;
  const preview = capture?.preview;
  const samePage = (()=>{try{return new URL(capture?.url).href===new URL(previewSrc).href}catch{return false}})();
  const matches = samePage && capture?.captureOptions?.device === viewport && capture?.captureOptions?.throttle === throttle && Boolean(capture?.captureOptions?.disableCache) === disableCache;
  const image = matches && typeof preview?.dataUrl === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(preview.dataUrl) ? preview : null;
  function selectAddress(url) {
    try {
      const value = new URL(url, project.url);
      if (!sameProjectOrigin(project.url, value.href)) throw Error("Choose a route on the connected project origin.");
      if (value.search) throw Error("Use API Testing for URLs with query parameters.");
      value.hash = "";
      setActiveUrl(value.href);
      setAddress(value.href);
      setError("");
      return value.href;
    } catch (e) { setError(e.message); return null; }
  }
  function runCapture(options = {}, url = previewSrc) {
    if (!sameProjectOrigin(project.url, url)) return;
    setError("");
    onCapture?.({ device: viewport, throttle, disableCache, preserve, ...options, targetUrl: url, capturePreview: true });
  }
  function navigate(e) {
    e.preventDefault();
    const url = selectAddress(address);
    if (url) runCapture({}, url);
  }

  return (
    <div className="flow wpPage browserWorkbench">
      <div className="row spread wrap gap">
        <div>
          <h1>WebPreview &amp; DevTools</h1>
          <p className="hint">Inspect a real isolated browser capture. Network, Console, Elements and the viewport use the same session.</p>
        </div>
        <div className="row gap wrap">
          <button type="button" className="btn small secondary" onClick={() => setPreviewOpen(v => !v)} aria-expanded={previewOpen}><MonitorSmartphone size={14}/>{previewOpen ? "Hide preview" : "Show preview"}</button>
          <button type="button" className="btn small secondary" onClick={() => setInventoryOpen(v => !v)} aria-expanded={inventoryOpen}><Layers size={14}/>Site inventory</button>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <section className="auditPanel wpViewportCard">
        <form className="wpViewportBar" onSubmit={navigate}>
          <label className="browserAddress"><Globe size={15}/><input aria-label="Project page URL" value={address} onChange={e => setAddress(e.target.value)} placeholder="Project page or /route" disabled={!project?.url || captureBusy}/></label>
          <button type="submit" className="btn small" disabled={!project?.url || captureBusy}>
            {captureBusy ? <Loader2 size={14} className="spin"/> : <RefreshCw size={14}/>} {captureBusy ? "Capturing…" : "Open & capture"}
          </button>
          {previewSrc && <a href={previewSrc} target="_blank" rel="noreferrer noopener" className="btn small secondary">Open live <ExternalLink size={12}/></a>}
        </form>
        <div className="wpViewportBar browserOptions">
          <div className="wpDevicePills" role="group" aria-label="Capture device">
            {VIEWPORTS.map(({id,label,icon:Icon}) => <button key={id} type="button" disabled={captureBusy} aria-pressed={viewport===id} onClick={()=>setViewport(id)} title={label}><Icon size={14}/><span>{label}</span></button>)}
          </div>
          <label>Connection <select value={throttle} disabled={captureBusy} onChange={e=>setThrottle(e.target.value)}><option value="none">Unthrottled</option><option value="fast4g">Fast 4G</option><option value="slow4g">Slow 4G</option></select></label>
          <label className="miniCheck"><input type="checkbox" checked={disableCache} disabled={captureBusy} onChange={e=>setDisableCache(e.target.checked)}/>Disable cache</label>
          <label className="miniCheck"><input type="checkbox" checked={preserve} disabled={captureBusy} onChange={e=>setPreserve(e.target.checked)}/>Keep previous</label>
          <button type="button" className="btn small secondary" disabled={captureBusy || !previewSrc} onClick={()=>runCapture()}><RefreshCw size={14}/>Reload capture</button>
        </div>
        {previewOpen && <div className="browserCaptureStage">
          {image ? <img src={image.dataUrl} alt={"Captured website viewport, "+viewport} width={image.width} height={image.height} className={"browserCaptureImage "+viewport}/> : <div className="browserCaptureEmpty"><MonitorSmartphone size={34}/><strong>{captureBusy ? "Opening isolated browser…" : "No viewport captured for these settings"}</strong><small>{capture?.partial ? "Partial browser evidence is available below." : "Open & capture to render the selected project page."}</small></div>}
        </div>}
        <div className="browserCaptureMeta">
          <span><TerminalSquare size={13}/> {capture ? "Last capture: "+(capture.finalUrl || capture.url) : "Browser capture pending"}</span>
          <span>{capture?.observedAt ? new Date(capture.observedAt).toLocaleString()+" · "+(capture.captureOptions?.device || "unknown device") : "No browser evidence yet"}</span>
        </div>
        <p className="browserCaptureNote">Read-only viewport snapshot from the capture worker, not an iframe or your signed-in browser. Changes to device or address require a new capture.</p>
      </section>
      <section className="browserDevDock">
        <WebsiteDevTools {...inspector} project={project} embedded onCapture={() => runCapture()}/>
      </section>
      {inventoryOpen && <section className="flow browserInventory">
        <div className="row spread wrap gap"><div><h2>Site inventory</h2><p className="hint">Scan public pages, headings, fonts, images and source-declared packages.</p></div><div className="row gap">
          {data && <button type="button" className="btn small secondary" disabled={aiBusy} onClick={summarizeWithAi}>{aiBusy ? <Loader2 size={14} className="spin"/> : <Sparkles size={14}/>} AI summary</button>}
          <button type="button" className="btn small" disabled={busy || !project?.url} onClick={scanSite}>{busy ? <Loader2 size={14} className="spin"/> : <RefreshCw size={14}/>} {busy ? "Scanning…" : data ? "Rescan site" : "Scan site"}</button>
        </div></div>
        {aiSummary && <div className="wingAiCard"><div className="wingAiCardAnswer">{aiSummary}</div></div>}
      {/* Bento KPI Strip (Overview/Homepage design language) */}
      <div className="seoContentKpis wpKpiGrid">
        <div className="tbCard tint-blue labOvCard">
          <div className="tbCardTop"><Layers size={16} className="tbIcon" /><span className="tbBadge">Routes</span></div>
          <div className="tbMetric">{data ? data.totalPages : "—"}</div>
          <div className="tbLabel">Pages found</div>
        </div>
        <div className={"tbCard labOvCard " + (data && totalH1 === data.totalPages ? "tint-green" : "tint-amber")}>
          <div className="tbCardTop"><Heading1 size={16} className="tbIcon" /><span className="tbBadge">Tags</span></div>
          <div className="tbMetric">{data ? totalH1 : "—"}</div>
          <div className="tbLabel">Total H1 headings</div>
        </div>
        <div className="tbCard tint-violet labOvCard">
          <div className="tbCardTop"><Type size={16} className="tbIcon" /><span className="tbBadge">Fonts</span></div>
          <div className="tbMetric">{data ? data.allFonts.length : "—"}</div>
          <div className="tbLabel">Fonts detected</div>
        </div>
        <div className="tbCard tint-copper labOvCard">
          <div className="tbCardTop"><ImageIcon size={16} className="tbIcon" /><span className="tbBadge">Media</span></div>
          <div className="tbMetric">{data ? data.allImages.length : "—"}</div>
          <div className="tbLabel">Images found</div>
        </div>
        <div className="tbCard tint-green labOvCard">
          <div className="tbCardTop"><Code2 size={16} className="tbIcon" /><span className="tbBadge">Stack</span></div>
          <div className="tbMetric">{technologies.length || "—"}</div>
          <div className="tbLabel">Tech &amp; libraries</div>
        </div>
      </div>

      {/* Technologies & Libraries */}
      {technologies.length > 0 && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Technologies &amp; libraries ({technologies.length})</h3>
              <p>Detected live signals and declared runtime packages from your connected source.</p>
            </div>
            <Code2 size={18} />
          </div>
          <div className="seoTagStrip">
            {technologies.map((t, i) => (
              <div key={t.name + i} className="seoTagChip" title={t.detail}>
                <b>{t.name}</b>
                <span className="dim">{t.source}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Fonts Detected */}
      {data && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Fonts used across pages ({data.allFonts.length})</h3>
              <p>Extracted from Google Fonts, Bunny/Fontshare links, @font-face, and inline CSS rules.</p>
            </div>
            <Type size={18} />
          </div>
          {data.allFonts.length === 0 ? (
            <p className="hint" style={{ margin: 0 }}>No explicit font families declared in HTML or inline CSS.</p>
          ) : (
            <div className="seoFontGrid">
              {data.allFonts.map((f) => (
                <div key={f.name} className="seoFontCard">
                  <strong style={{ fontFamily: `"${f.name}", inherit` }}>{f.name}</strong>
                  <div className="row spread gap">
                    <span className="tbBadge">{f.source}</span>
                    <small className="dim">{f.pages.join(", ")}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Route-by-Route Pages, Headings, Content & Images */}
      {data && (
        <section className="flow">
          <h2 className="sectionHeading" style={{ margin: 0 }}>
            All routes, links, headings &amp; images ({data.pages.length})
          </h2>
          {data.pages.map((p) => {
            const isOpen = Boolean(expanded[p.path]);
            return (
              <article key={p.url} className="auditPanel seoPageCard">
                <button
                  type="button"
                  className="seoPageHead"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setExpanded((prev) => ({ ...prev, [p.path]: !prev[p.path] }));
                    selectAddress(p.url);
                  }}
                >
                  <span className="row gap" style={{ minWidth: 0 }}>
                    {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <strong className="mono">{p.path}</strong>
                    <span className="seoPageTitle">{p.title || "Untitled page"}</span>
                  </span>
                  <span className="row gap wrap">
                    <span className={"statusPill " + (p.headingCounts.h1 === 1 ? "ok" : "warn")}>
                      {p.headingCounts.h1} H1
                    </span>
                    <span className="tbBadge">{p.wordCount} words</span>
                    <span className="tbBadge">{p.images.length} img</span>
                  </span>
                </button>

                {isOpen && (
                  <div className="seoPageBody">
                    <div className="row spread wrap gap">
                      <span className="mono dim" style={{ fontSize: 11.5 }}>{p.url}</span>
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => { const url=selectAddress(p.url); if(url) runCapture({},url); }}
                      >
                        <MonitorSmartphone size={13} /> Capture page
                      </button>
                    </div>
                    {p.description && (
                      <p className="seoPageDesc"><strong>Meta description:</strong> {p.description}</p>
                    )}
                    <div className="seoTagStrip">
                      {Object.entries(p.tagCounts).map(([tag, count]) => (
                        <div key={tag} className="seoTagChip">
                          <span className="mono">&lt;{tag}&gt;</span>
                          <b>{count}</b>
                        </div>
                      ))}
                    </div>
                    <div className="seoSubBlock">
                      <h4>Headings outline ({p.headings.length})</h4>
                      {p.headings.length === 0 ? (
                        <small className="dim">No headings found in captured HTML.</small>
                      ) : (
                        <div className="seoHeadingsList">
                          {p.headings.map((h, idx) => (
                            <div key={idx} className={"seoHeadingRow level-" + h.level}>
                              <span className="mono seoHeadingTag">&lt;{h.tag}&gt;</span>
                              <span>{h.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {p.excerpt.length > 0 && (
                      <div className="seoSubBlock">
                        <h4>Page content</h4>
                        <div className="seoExcerptList">
                          {p.excerpt.map((para, i) => (
                            <p key={i}>{para}</p>
                          ))}
                        </div>
                      </div>
                    )}
                    {p.images.length > 0 && (
                      <div className="seoSubBlock">
                        <h4>Images on {p.path} ({p.images.length})</h4>
                        <div className="mgGrid">
                          {p.images.map((img) => (
                            <div key={img.url} className="mgCard">
                              <div className="mgThumbBtn">
                                <img src={img.url} alt={img.alt || img.name} loading="lazy" />
                              </div>
                              <div className="mgCardBody">
                                <strong title={img.name}>{img.name}</strong>
                                <small className={img.missingAlt ? "orange" : "dim"}>
                                  {img.missingAlt ? "Missing alt text" : img.alt}
                                </small>
                                <div className="mgActions">
                                  <a href={img.url} download={img.name} target="_blank" rel="noreferrer" className="mgActionBtn">
                                    <Download size={12} /> Download
                                  </a>
                                  <a href={img.url} target="_blank" rel="noreferrer" className="mgActionBtn" title="Open">
                                    <ExternalLink size={12} />
                                  </a>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
      </section>}
    </div>
  );
}
