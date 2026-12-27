"use client";
import { useState } from "react";
import {
  FileSearch,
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
} from "lucide-react";
import { api } from "../lib/api.mjs";

export default function SeoContentPage({ project }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState({});
  const [aiSummary, setAiSummary] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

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
      }
    } catch (e) {
      setError(e.message || "Could not scan site content.");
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
        title: "Site Content & Structure Summary",
        prompt:
          "Summarize this website's pages, main topics, fonts used, H1 structure issues, and missing alt text concisely in 5-7 short bullet points.",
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

  return (
    <div className="flow seoContentPage">
      <div className="row spread wrap gap">
        <div>
          <h1>SEO &amp; Content</h1>
          <p className="hint" style={{ marginTop: 2 }}>
            Page-by-page headings (H1–H6), detected fonts, major content excerpts, tag counts, and downloadable images.
          </p>
        </div>
        <div className="row gap">
          {data && (
            <button type="button" className="btn small secondary" disabled={aiBusy} onClick={summarizeWithAi}>
              {aiBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {aiBusy ? "Summarizing…" : "AI Summary"}
            </button>
          )}
          <button type="button" className="btn small" disabled={busy || !project?.url} onClick={scanSite}>
            {busy ? <Loader2 size={14} className="spin" /> : data ? <RefreshCw size={14} /> : <FileSearch size={14} />}
            {busy ? "Scanning pages…" : data ? "Rescan site" : "Scan site content"}
          </button>
        </div>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      {aiSummary && (
        <section className="wingAiCard seoAiSummary">
          <div className="wingAiCardHead">
            <span className="wingAiCardEyebrow">Wing AI · Content &amp; SEO Summary</span>
          </div>
          <div className="wingAiCardAnswer">{aiSummary}</div>
        </section>
      )}

      {!data && !busy && (
        <div className="auditPanel seoContentEmpty">
          <FileSearch size={28} className="orange" />
          <h3>Scan website pages, fonts &amp; headings</h3>
          <p className="hint">
            Inspects the homepage and up to 7 linked internal pages using real HTML DOM parsing. Shows every H1–H6 tag, written content, fonts used, tag counts, and image thumbnails with download buttons.
          </p>
          {project?.url ? (
            <button type="button" className="btn small" onClick={scanSite}>
              <FileSearch size={14} /> Start content scan
            </button>
          ) : (
            <small className="dim">Add a URL to this project first to run a content audit.</small>
          )}
        </div>
      )}

      {data && (
        <>
          {/* Top Tinted KPI Strip */}
          <div className="seoContentKpis">
            <div className="tbCard tint-blue labOvCard">
              <div className="tbCardTop"><Layers size={16} className="tbIcon" /><span className="tbBadge">Crawled</span></div>
              <div className="tbMetric">{data.totalPages}</div>
              <div className="tbLabel">Pages inspected</div>
            </div>
            <div className="tbCard tint-violet labOvCard">
              <div className="tbCardTop"><Type size={16} className="tbIcon" /><span className="tbBadge">Typography</span></div>
              <div className="tbMetric">{data.allFonts.length}</div>
              <div className="tbLabel">Fonts detected</div>
            </div>
            <div className={"tbCard labOvCard " + (totalH1 === data.totalPages ? "tint-green" : "tint-amber")}>
              <div className="tbCardTop"><Heading1 size={16} className="tbIcon" /><span className="tbBadge">Headings</span></div>
              <div className="tbMetric">{totalH1}</div>
              <div className="tbLabel">Total H1 tags</div>
            </div>
            <div className="tbCard tint-copper labOvCard">
              <div className="tbCardTop"><ImageIcon size={16} className="tbIcon" /><span className="tbBadge">Media</span></div>
              <div className="tbMetric">{data.allImages.length}</div>
              <div className="tbLabel">Unique images</div>
            </div>
          </div>

          {/* Fonts Detected Card */}
          <section className="auditPanel flow">
            <div className="auditPanelHead">
              <div>
                <h3>Fonts detected across pages ({data.allFonts.length})</h3>
                <p>Extracted from Google Fonts, Bunny/Fontshare links, @font-face, and inline CSS rules.</p>
              </div>
              <Type size={18} />
            </div>
            {data.allFonts.length === 0 ? (
              <p className="hint" style={{ margin: 0 }}>
                No explicit font families found in HTML or inline styles. Fonts may be loaded from external bundled CSS files.
              </p>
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

          {/* Page-by-Page Breakdown */}
          <section className="flow">
            <h2 className="sectionHeading" style={{ margin: 0 }}>Page-by-Page Content &amp; Tags ({data.pages.length})</h2>
            {data.pages.map((p) => {
              const isOpen = Boolean(expanded[p.path]);
              return (
                <article key={p.url} className="auditPanel seoPageCard">
                  <button
                    type="button"
                    className="seoPageHead"
                    aria-expanded={isOpen}
                    onClick={() => setExpanded((prev) => ({ ...prev, [p.path]: !prev[p.path] }))}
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
                      {p.description && (
                        <p className="seoPageDesc"><strong>Meta description:</strong> {p.description}</p>
                      )}

                      {/* Tag Counts Grid */}
                      <div className="seoTagStrip">
                        {Object.entries(p.tagCounts).map(([tag, count]) => (
                          <div key={tag} className="seoTagChip">
                            <span className="mono">&lt;{tag}&gt;</span>
                            <b>{count}</b>
                          </div>
                        ))}
                      </div>

                      {/* Exact Headings Outline */}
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

                      {/* Major Content Excerpt */}
                      {p.excerpt.length > 0 && (
                        <div className="seoSubBlock">
                          <h4>Major content written on this page</h4>
                          <div className="seoExcerptList">
                            {p.excerpt.map((para, i) => (
                              <p key={i}>{para}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Page Images with Thumbnails & Download */}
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
        </>
      )}
    </div>
  );
}
