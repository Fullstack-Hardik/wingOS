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
  Code2,
  Globe,
} from "lucide-react";
import { api } from "../lib/api.mjs";

const VIEWPORTS = [
  { id: "desktop", label: "Desktop", width: "100%", icon: Monitor },
  { id: "laptop", label: "Laptop", width: "1024px", icon: Laptop },
  { id: "tablet", label: "Tablet", width: "768px", icon: Tablet },
  { id: "mobile", label: "Mobile", width: "390px", icon: Smartphone },
  { id: "compact", label: "Small", width: "360px", icon: Smartphone },
];

export default function WebPreviewPage({ project, page = null, code = null }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState({});
  const [activeUrl, setActiveUrl] = useState(project?.url || "");
  const [viewport, setViewport] = useState("desktop");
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
      if (res.pages?.length) {
        setExpanded({ [res.pages[0].path]: true });
        setActiveUrl(res.pages[0].url);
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
  const currentVp = VIEWPORTS.find((v) => v.id === viewport) || VIEWPORTS[0];
  const previewSrc = activeUrl || project?.url || "";

  return (
    <div className="flow wpPage">
      {/* Header */}
      <div className="row spread wrap gap">
        <div>
          <h1>WebPreview</h1>
          <p className="hint" style={{ marginTop: 2 }}>
            Test responsiveness across devices, inspect every route, headings, tags, technologies, fonts, content, and images.
          </p>
        </div>
        <div className="row gap wrap">
          {data && (
            <button type="button" className="btn small secondary" disabled={aiBusy} onClick={summarizeWithAi}>
              {aiBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {aiBusy ? "Summarizing…" : "AI Summary"}
            </button>
          )}
          <button type="button" className="btn small" disabled={busy || !project?.url} onClick={scanSite}>
            {busy ? <Loader2 size={14} className="spin" /> : data ? <RefreshCw size={14} /> : <MonitorSmartphone size={14} />}
            {busy ? "Scanning routes…" : data ? "Rescan site" : "Scan all routes"}
          </button>
        </div>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      {aiSummary && (
        <section className="wingAiCard seoAiSummary">
          <div className="wingAiCardHead">
            <span className="wingAiCardEyebrow">Wing AI · WebPreview Summary</span>
          </div>
          <div className="wingAiCardAnswer">{aiSummary}</div>
        </section>
      )}

      {/* Live Responsive Website Preview Frame */}
      {previewSrc && (
        <section className="auditPanel wpViewportCard">
          <div className="wpViewportBar">
            <div className="row gap wrap" style={{ minWidth: 0 }}>
              <Globe size={15} className="orange" />
              <span className="mono wpUrlText" title={previewSrc}>{previewSrc}</span>
            </div>
            <div className="row gap wrap">
              <div className="wpDevicePills" role="tablist" aria-label="Device viewport">
                {VIEWPORTS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={viewport === id}
                    onClick={() => setViewport(id)}
                    title={`${label} viewport`}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <a
                href={previewSrc}
                target="_blank"
                rel="noreferrer"
                className="btn small secondary"
              >
                Open live <ExternalLink size={12} />
              </a>
            </div>
          </div>
          <div className="wpStage">
            <iframe
              key={previewSrc}
              title="Responsive website preview"
              src={previewSrc}
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
              className="wpFrame"
              style={{ width: currentVp.width }}
            />
          </div>
          <small className="dim" style={{ padding: "6px 14px", display: "block" }}>
            Some sites block embedding via X-Frame-Options or CSP — use <strong>Open live</strong> if the frame stays blank.
          </small>
        </section>
      )}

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
                    setActiveUrl(p.url);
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
                        onClick={() => setActiveUrl(p.url)}
                      >
                        <MonitorSmartphone size={13} /> Preview in viewport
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
    </div>
  );
}
