"use client";
import MetricInfo from "./MetricInfo";
import LighthouseDetail from "./LighthouseDetail";

import { useState } from "react";
import {

  Gauge,
  Accessibility,
  ShieldCheck,
  Search,
  Network,
  Timer,
  Globe,
  Lock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Sparkles,
  AlertTriangle,
  Info,
  ChevronDown,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "./ui/button";
import { SeoEvidence } from "./AuditDashboard";
import { JsExecutionTimeline } from "./charts/ChartsSuite";
import {
  EditorialStatStrip,
  MiniDotMatrix,
  HalfGaugeTicks,
} from "./DashboardBento";
import styles from "./MetricsLab.module.css";

const categories = [
  ["performance", "Performance", Gauge, "Simulated loading, layout shifts and main-thread blocking."],
  ["accessibility", "Accessibility", Accessibility, "Automated checks of accessible names, contrast and markup."],
  ["best-practices", "Best practices", ShieldCheck, "Browser quality checks, not a complete security assessment."],
  ["seo", "SEO", Search, "Lighthouse search fundamentals, not search ranking."],
];
const metrics = [
  ["fcpMs", "FCP", "First visible text or image"],
  ["lcpMs", "LCP", "Largest visible content rendered"],
  ["speedIndexMs", "Speed index", "How quickly visible content fills in"],
  ["tbtMs", "TBT", "Blocking time on the main thread"],
  ["cls", "CLS", "Unexpected layout movement, unitless"],
];
const colors = { failed: "#fa716b", warning: "#eeab36", passed: "#28b88a", manual: "#8a9df8", error: "#fa716b" };
const ms = (n) => (Number.isFinite(n) ? n.toLocaleString() + " ms" : "Unavailable");
const scoreTint = (score) => (score == null ? "blue" : score >= 90 ? "green" : score >= 50 ? "amber" : "red");

function Comparison({ audit, local, select }) {
  const google = audit.provider === "google" ? audit : null;
  const worker = google ? audit.localReport : audit;
  return (
    <section className="auditPanel">
      <div className="auditPanelHead">
        <div>
          <h3>Lab comparison</h3>
          <p>Runs use separate browsers and network conditions. Toggle source to inspect its audits below.</p>
        </div>
        <div className={styles.switcher} aria-label="Report source">
          <button disabled={!google} aria-pressed={!local && !!google} onClick={() => select(false)}>
            Google PageSpeed
          </button>
          <button disabled={!worker} aria-pressed={local || !google} onClick={() => select(true)}>
            Local Lighthouse
          </button>
        </div>
      </div>
      {audit.providerErrors?.google && <p role="status">{audit.providerErrors.google} Showing local measurements.</p>}
      {audit.providerErrors?.local && <p role="status">{audit.providerErrors.local} Showing Google measurements.</p>}
      <div className={styles.split}>
        <div className={styles.plot}>
          <h4>Category scores · out of 100</h4>
          {categories.map(([id, label]) => (
            <div key={id}>
              <small>{label}</small>
              {[google, worker].map((report, i) => {
                if (!report) return null;
                const n = report.categories?.[id]?.score;
                return (
                  <div key={i} className={styles.track}>
                    <span>{i ? "Local" : "Google"}</span>
                    <div>
                      <div style={{ width: (n ?? 0) + "%", background: i ? "#ae93ff" : "#24b69a" }} />
                    </div>
                    <b>{n ?? "—"}</b>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className={styles.plot}>
          <h4>Measured page timings</h4>
          <div className={styles.pair}>
            <small>Metric</small>
            <small>Google</small>
            <small>Local</small>
          </div>
          {metrics.map(([key, label]) => (
            <div key={key} className={styles.pair}>
              <b>{label}</b>
              {[google, worker].map((r, i) => {
                const value = r?.metrics?.[key];
                return <span key={i}>{value == null ? "—" : key === "cls" ? value : ms(value)}</span>;
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Distribution({ category }) {
  const rows = category.audits || [];
  if (!rows.length) return null;
  const groups = ["failed", "warning", "error", "manual", "passed", "info"]
    .map((status) => ({
      status,
      count: rows.filter((row) => row.status === status).length,
    }))
    .filter((group) => group.count);
  return (
    <div className="flow" style={{ gap: 8 }}>
      <div style={{ display: "flex", height: 9, borderRadius: 999, overflow: "hidden", gap: 2 }}>
        {groups.map(({ status, count }) => (
          <div key={status} style={{ flex: count, background: colors[status] || "#8293ab", borderRadius: 999 }} />
        ))}
      </div>
      <div className="row gap wrap" style={{ fontSize: 11.5 }}>
        {groups.map(({ status, count }) => (
          <span key={status} className="mono dim">
            <b style={{ color: colors[status] || "#8293ab" }}>●</b> {count} {status}
          </span>
        ))}
      </div>
    </div>
  );
}

function Findings({ category, onAskAi = null }) {
  const allRows = category.audits || [];
  const countOf = (st) =>
    st === "failed"
      ? allRows.filter((r) => r.status === "failed" || r.status === "error").length
      : allRows.filter((r) => r.status === st).length;

  const failedCount = countOf("failed");
  const warningCount = countOf("warning");
  const passedCount = countOf("passed");
  const infoCount = countOf("info") + countOf("manual");
  const totalCount = Math.max(1, allRows.length);
  const passPct = Math.round((passedCount / totalCount) * 100);

  const initialTab = failedCount > 0 ? "failed" : warningCount > 0 ? "warning" : passedCount > 0 ? "passed" : "all";
  const [filter, setFilter] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const order = ["error", "failed", "warning", "manual", "info", "passed"];
  const rows = allRows
    .filter((row) => {
      const matchTab =
        filter === "all"
          ? true
          : filter === "failed"
            ? row.status === "failed" || row.status === "error"
            : filter === "info"
              ? row.status === "info" || row.status === "manual"
              : row.status === filter;
      const matchQ = [row.id, row.title, row.description]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase());
      return matchTab && matchQ;
    })
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));

  const tabs = [
    { id: "failed", label: "Failed", count: failedCount, pct: Math.round((failedCount / totalCount) * 100), tone: "bad", Icon: AlertCircle },
    { id: "warning", label: "Warnings", count: warningCount, pct: Math.round((warningCount / totalCount) * 100), tone: "warn", Icon: AlertTriangle },
    { id: "passed", label: "Passed", count: passedCount, pct: passPct, tone: "ok", Icon: CheckCircle2 },
    { id: "info", label: "Info", count: infoCount, pct: Math.round((infoCount / totalCount) * 100), tone: "info", Icon: Info },
    { id: "all", label: "All Checks", count: allRows.length, pct: 100, tone: "neutral", Icon: Gauge },
  ];

  const topIssueTitles = allRows
    .filter((r) => r.status === "failed" || r.status === "error" || r.status === "warning")
    .slice(0, 3)
    .map((r) => r.title)
    .join(", ");

  return (
    <section className="auditPanel mlWorkbenchWrap">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>{category.label} · {allRows.length} checks</h3>
          <p>{rows.length} shown · {failedCount} failed or errored · {warningCount} warnings · {infoCount} info or manual · {passedCount} passed</p>
        </div>
        <input
          type="search"
          placeholder="Search checks…"
          aria-label="Search checks"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mlSearchInput"
        />
      </div>

      <Distribution category={category} />

      <div className="mlMasterDetail">
        {/* Left column: Categories + % visual bars */}
        <aside className="mlCatCol" aria-label="Audit status categories">
          {tabs.map(({ id, label, count, pct, tone, Icon }) => {
            const activeTab = filter === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={activeTab}
                className={`mlCatBtn tone-${tone} ${activeTab ? "is-active" : ""}`}
                onClick={() => {
                  setFilter(id);
                  setExpandedId(null);
                }}
              >
                <div className="mlCatTop">
                  <span className="mlCatLabel">
                    <Icon size={14} />
                    {label}
                  </span>
                  <span className="mlCatCount">{count}</span>
                </div>
                <div className="mlCatBarTrack">
                  <div className="mlCatBarFill" style={{ width: `${pct}%` }} />
                </div>
                <small className="mlCatPct">{pct}% of checks</small>
              </button>
            );
          })}
        </aside>

        {/* Right column: Clean Apple-iOS-style cards (no left border accent stripes!) */}
        <div className="mlDetailCol wingAiNoScroll">
          {!rows.length ? (
            <p className="auditEmpty">No checks match this filter.</p>
          ) : (
            rows.map((row) => {
              const sev =
                row.status === "error" || row.status === "failed"
                  ? "high"
                  : row.status === "warning"
                    ? "medium"
                    : row.status === "passed"
                      ? "passed"
                      : "low";
              const hasDetail = Boolean(row.description || row.items?.length);
              const isOpen = expandedId === row.id || rows.length <= 3;
              return (
                <article key={row.id} className={`mlIosCard tone-${sev}`}>
                  <button
                    type="button"
                    className="mlIosHead"
                    aria-expanded={isOpen}
                    onClick={() => hasDetail && setExpandedId(expandedId === row.id ? null : row.id)}
                  >
                    <div className="mlIosTitleRow">
                      <span className={`mlStatusChip tone-${sev}`}>{row.status}</span>
                      <strong>{row.title}</strong>
                    </div>
                    <div className="mlIosRight">
                      {row.displayValue && <span className="mlIosMetric">{row.displayValue}</span>}
                      {row.docUrl && (
                        <a
                          href={row.docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mlDocLink"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Docs <ExternalLink size={11} />
                        </a>
                      )}
                      {hasDetail && (
                        <ChevronDown
                          size={14}
                          className={`mlIosChev ${isOpen ? "is-open" : ""}`}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>

                  {hasDetail && (
                    <div className={`mlIosFold ${isOpen ? "is-open" : ""}`}>
                      <div className="mlIosFoldInner">
                        <div className="mlIosBody">
                          {row.description && <p className="mlIosDesc">{row.description}</p>}
                          {row.itemCount > 0 && (
                            <small className="mlSampleMeta">
                              {row.itemCount} item(s) reported · showing {row.items?.length || 0} sample(s)
                            </small>
                          )}
                          {row.items?.length > 0 && (
                            <div className="mlSampleGrid">
                              {row.items.map((item, i) => (
                                <div className="mlSampleCard" key={`${row.id}-s-${i}`}>
                                  {Object.entries(item).map(([key, value]) => (
                                    <div key={key} className="mlSampleField">
                                      <span className="mlSampleKey">{key.replace(/([A-Z])/g, " $1")}</span>
                                      <span className="mlSampleVal">{String(value)}</span>
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Smart Conclusion + Direct Wing AI Handoff */}
      <div className="mlConclusionBar">
        <div className="mlConclusionCopy">
          <strong>
            {allRows.length ? `${passPct}% passed (${passedCount}/${allRows.length})` : "No checks measured"}
            {failedCount > 0 ? ` · ${failedCount} failing` : ""}
            {warningCount > 0 ? ` · ${warningCount} warnings` : ""}
          </strong>
          <p>
            {failedCount > 0 || warningCount > 0
              ? `Focus first on: ${topIssueTitles}. Verify these checks after deployment.`
              : `No failures recorded. ${infoCount} informational or manual checks remain.`}
          </p>
        </div>
        {onAskAi && allRows.length > 0 && (
          <button
            type="button"
            className="wingAiGenPromptBtn mlAskAiBtn"
            onClick={() => onAskAi({ id: category.id, category: category.label })}
          >
            <Sparkles size={13} />
            <span>Review with Wing AI</span>
          </button>
        )}
      </div>
    </section>
  );
}



function BrowserFiles({ activity }) {
  if (!activity) return null;
  const files = activity.requests || [];
  const tasks = activity.longTasks;
  return (
    <section className="auditPanel flow">
      <div className="auditPanelHead">
        <div>
          <h3>Browser activity</h3>
          <p>Top measured Lighthouse requests &amp; main-thread tasks over 50 ms</p>
        </div>
        <Network size={18} />
      </div>
      {!files.length ? (
        <p className="auditEmpty">No request samples in this report.</p>
      ) : (
        <div className="baTableWrap wingAiNoScroll">
          <table className="baTable">
            <thead>
              <tr>
                <th>Time</th>
                <th>Type</th>
                <th>Status</th>
                <th>Resource</th>
                <th style={{ textAlign: "right" }}>Size</th>
              </tr>
            </thead>
            <tbody>
              {files.slice(0, 10).map((file, i) => {
                const status = file.status ?? 0;
                const ok = status >= 200 && status < 400;
                const cleanUrl = String(file.url || file.name || "Request").split(/[?#]/)[0];
                const shortUrl = cleanUrl.replace(/^https?:\/\/[^/]+/i, "") || cleanUrl;
                return (
                  <tr key={i}>
                    <td className="mono baTime">{ms(file.durationMs)}</td>
                    <td><span className="baTypeChip">{file.resourceType}</span></td>
                    <td>
                      <span className={`mlStatusChip ${ok ? "tone-passed" : "tone-high"}`}>
                        {status || "—"}
                      </span>
                    </td>
                    <td className="mono baUrl" title={cleanUrl}>{shortUrl}</td>
                    <td className="mono baSize">
                      {Number.isFinite(file.transferSize)
                        ? file.transferSize >= 1024 * 1024
                          ? `${(file.transferSize / (1024 * 1024)).toFixed(2)} MB`
                          : `${(file.transferSize / 1024).toFixed(1)} KB`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {tasks?.length > 0 && (
        <>
          <h4 style={{ marginTop: 4, fontSize: 13 }}>Main-thread tasks over 50 ms</h4>
          <JsExecutionTimeline longTasks={tasks} />
        </>
      )}
    </section>
  );
}

export default function MetricsLab({ audit, currentCommit, syncError, device, setDevice, disabled, busy, runAnalysis, onCancel = null, error = "", page, seo, security, ssl, onAskAi = null }) {
  const [active, setActive] = useState("performance");
  const [localRun, setLocalRun] = useState(null);
  const local = !!audit?.localReport && localRun === audit.fetchedAt;
  const lab = audit?.runtimeError ? null : local ? audit.localReport : audit;
  const category = lab?.categories?.[active];
  const timings = metrics
    .slice(0, 4)
    .map(([key, name], i) => ({
      name,
      ms: lab?.metrics?.[key],
      fill: ["#60a5fa", "#a78bfa", "#2ac59c", "#fa9653"][i],
    }))
    .filter((row) => Number.isFinite(row.ms));
  const secPassCount = security?.checks?.filter((c) => c.pass).length ?? 0;
  const secTotal = security?.checks?.length ?? 0;

  return (
    <div className="flow">
      <div className="auditTop">
        <div>
          <div className="auditEyebrow">
            <span className="auditDot" /> LIGHTHOUSE &amp; SEO
          </div>
          <h2>SEO &amp; performance</h2>
          <p>
            {lab
              ? [
                  lab.provider === "google" ? "Google PageSpeed" : "Local Chromium",
                  "Lighthouse " + lab.engineVersion,
                  lab.formFactor,
                  new Date(lab.fetchedAt).toLocaleString(),
                ].join(" · ")
              : null}
          </p>
        </div>
        <div className="row gap wrap">
          <select aria-label="Next Lighthouse device" value={device} disabled={disabled} onChange={(e) => setDevice(e.target.value)} style={{ width: 120 }}>
            <option value="desktop">Desktop</option>
            <option value="mobile">Mobile</option>
          </select>
          <Button disabled={disabled} onClick={runAnalysis}>
            <Gauge size={16} /> {busy ? "Working…" : "Run analysis"}
          </Button>
          {busy && onCancel && (
            <button type="button" className="btn small secondary" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </div>

      {page?.html&&<div className="twoColCharts">{[["Title tag",page.html.title],["Meta description",page.html.descriptionText]].map(([label,value])=><section key={label} className="auditPanel"><strong>{label}</strong><p style={{overflowWrap:"anywhere"}}>{value||"Missing in sampled HTML"}</p><small>{value?.length||0} characters in sample</small></section>)}</div>}
      {error && (
        <div role="alert" className="saInlineAlert">
          <AlertCircle size={15} />
          <span>Root problem: {error}</span>
        </div>
      )}

      {syncError ? <p role="status">Source refresh failed. The audit measures the live URL only. {syncError}</p>
        : currentCommit && lab ? (
          <p role="status">
            {audit.repoAtRun === currentCommit
              ? "Repository at audit time · " + currentCommit.slice(0, 8) + " · Live deployment unverified"
              : "Source " + currentCommit.slice(0, 8) + " differs from the last audit or was unverified. Run analysis after deployment."}
          </p>
        ) : null}
      <EditorialStatStrip
        items={[
          {
            id: "ml-fcp",
            value: lab?.metrics?.fcpMs != null ? (lab.metrics.fcpMs / 1000).toFixed(2) : "—",
            unit: lab?.metrics?.fcpMs != null ? "s" : "",
            title: "First Contentful Paint",
            subtitle: "First text or image rendered",
            chart: <MiniDotMatrix filled={lab?.metrics?.fcpMs != null ? (lab.metrics.fcpMs < 1800 ? 24 : 12) : 0} total={24} />,
          },
          {
            id: "ml-lcp",
            value: lab?.metrics?.lcpMs != null ? (lab.metrics.lcpMs / 1000).toFixed(2) : "—",
            unit: lab?.metrics?.lcpMs != null ? "s" : "",
            title: "Largest Contentful Paint",
            subtitle: "Primary content paint time",
            chart: <MiniDotMatrix filled={lab?.metrics?.lcpMs != null ? (lab.metrics.lcpMs < 2500 ? 22 : 10) : 0} total={24} />,
          },
          {
            id: "ml-tbt",
            value: lab?.metrics?.tbtMs != null ? String(Math.round(lab.metrics.tbtMs)) : "—",
            unit: lab?.metrics?.tbtMs != null ? "ms" : "",
            title: "Total Blocking Time",
            subtitle: "Main-thread blocking > 50 ms",
            chart: <Timer size={19} className="dim" />,
          },
          {
            id: "ml-cls",
            value: lab?.metrics?.cls != null ? String(lab.metrics.cls) : "—",
            unit: "",
            title: "Cumulative Layout Shift",
            subtitle: "Visual stability (unitless)",
            chart: <Accessibility size={19} className="dim" />,
          },
        ]}
      />

      {/* Tinted Category Score Bento Cards */}
      <div className="auditKpis">
        {categories.map(([id, name, Icon, help]) => {
          const item = lab?.categories?.[id];
          const score = item?.score;
          const tint = scoreTint(score);
          const isActive = id === active && !!item;
          return (
            <div
              key={id}
              className={`tbCard tint-${tint} auditKpiBento ${isActive ? "is-selected" : ""}`}
            >
              <div className="tbCardTop">
                <Icon size={18} className="tbIcon" />
                <MetricInfo label={name}>{help}</MetricInfo>
              </div>
              <button
                type="button"
                className="auditKpiTrigger"
                disabled={!item}
                aria-pressed={isActive}
                onClick={() => setActive(id)}
              >
                <span className="tbMetric">
                  {score ?? "—"}
                  {score != null && <small>/100</small>}
                </span>
                <span className="tbBadge">{isActive ? "Viewing" : item ? "Inspect" : "Unrun"}</span>
              </button>
              <div className="tbLabel" style={{ fontSize: 12.5 }}>{name}</div>
              <span className="auditKpiMeta">
                {item ? `${item.failedCount} failed · ${item.warningCount} warnings` : "Not measured yet"}
              </span>
            </div>
          );
        })}
      </div>

      {audit && !audit.runtimeError && (
        <Comparison audit={audit} local={local} select={(value) => setLocalRun(value ? audit.fetchedAt : null)} />
      )}
      {audit?.runtimeError && (
        <p className="alert">Lighthouse could not complete the measurement. Check browser availability and retry.</p>
      )}
      <LighthouseDetail audit={lab} />

      {lab && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Lab measurements</h3>
              <p>INP requires real user interaction data; this navigation audit does not measure it.</p>
            </div>
            <Timer size={19} />
          </div>
          <div className={styles.split}>
            <div>
              {metrics.map(([key, label, help]) => (
                <div key={key} className={styles.metric}>
                  <span>
                    {label}
                    <small>{help}</small>
                  </span>
                  <b>{key === "cls" ? (lab.metrics?.cls ?? "Unavailable") : ms(lab.metrics?.[key])}</b>
                </div>
              ))}
            </div>
            {timings.length > 0 && (
              <div data-slot="chart" style={{ minWidth: 0, height: 245 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                  <BarChart data={timings} layout="vertical" margin={{ right: 24 }}>
                    <XAxis type="number" unit=" ms" fontSize={11} />
                    <YAxis type="category" dataKey="name" width={82} fontSize={12} />
                    <Tooltip formatter={(value) => [ms(value), "Duration"]} contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)" }} />
                    <Bar dataKey="ms" radius={[0, 6, 6, 0]} barSize={21} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {category && <Findings key={active + local + lab.fetchedAt} category={category} onAskAi={onAskAi && (focus => onAskAi({ ...focus, local }))} />}

      {page && (
        <section className="htmlRespCard">
          <div className="htmlRespHead">
            <Globe size={16} className="orange" />
            <strong>Initial HTML Response</strong>
            <span className={`mlStatusChip ${page.status >= 200 && page.status < 400 ? "tone-passed" : "tone-high"}`}>
              HTTP {page.status ?? "unknown"}
            </span>
          </div>
          <div className="htmlMetricStrip">
            <div><small>TTFB</small><strong>{ms(page.ttfbMs)}</strong></div>
            <div><small>Total Time</small><strong>{ms(page.ms)}</strong></div>
            <div><small>HTML Size</small><strong>{Number.isFinite(page.bytes) ? `${(page.bytes / 1024).toFixed(1)} KB` : "—"}</strong></div>
            <div><small>Redirects</small><strong>{page.redirects?.length ?? 0}</strong></div>
          </div>
        </section>
      )}

      <SeoEvidence page={page} seo={seo} />

      {seo?.meta && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Search visibility &amp; social previews</h3>
              <p>Language, robots meta, viewport, sitemap count, Open Graph and Twitter tags</p>
            </div>
            <Globe size={19} />
          </div>
          <div className="seoCardGrid">
            <div className={`tbCard tint-${seo.meta.lang ? "green" : "amber"} seoMetaCard`}>
              <span className="seoMetaLabel">HTML lang</span>
              <strong className="seoMetaVal">{seo.meta.lang || "Missing"}</strong>
            </div>
            <div className={`tbCard tint-${seo.meta.robotsMeta ? "blue" : "amber"} seoMetaCard`}>
              <span className="seoMetaLabel">Robots meta</span>
              <strong className="seoMetaVal">{seo.meta.robotsMeta || "Not specified"}</strong>
            </div>
            <div className={`tbCard tint-${seo.meta.viewport ? "green" : "red"} seoMetaCard`}>
              <span className="seoMetaLabel">Viewport</span>
              <strong className="seoMetaVal">{seo.meta.viewport || "Missing"}</strong>
            </div>
            <div className="tbCard tint-blue seoMetaCard">
              <span className="seoMetaLabel">Sitemap URLs</span>
              <strong className="seoMetaVal">
                {seo.crawlFiles?.sitemapXml?.status === 200 ? seo.crawlFiles.sitemapXml.urlCount : "Unavailable"}
              </strong>
            </div>
          </div>
          {seo.social && (
            <div className="socialCardsGrid">
              {Object.entries(seo.social).map(([name, tags]) => {
                const entries = Object.entries(tags || {});
                const presentCount = entries.filter(([, v]) => Boolean(v)).length;
                const isOg = name === "og";
                return (
                  <article key={name} className={`socialCard ${isOg ? "is-og" : "is-tw"}`}>
                    <header className="socialCardHead">
                      <div>
                        <h4>{isOg ? "Open Graph (og:*)" : "Twitter / X Card"}</h4>
                        <p>
                          {isOg
                            ? "Controls rich link previews on Slack, WhatsApp, Discord & LinkedIn."
                            : "Controls card layout and metadata when shared on X / Twitter."}
                        </p>
                      </div>
                      <span className={`socialScorePill ${presentCount === entries.length && entries.length ? "is-ok" : "is-warn"}`}>
                        {presentCount}/{entries.length} set
                      </span>
                    </header>
                    <div className="socialTagList">
                      {entries.map(([k, v]) => {
                        const isBool = typeof v === "boolean";
                        const ok = Boolean(v);
                        const label = isBool ? (ok ? "Present" : "Missing") : String(v || "Missing");
                        const isImg = /image$/i.test(k) && /^https?:\/\//i.test(String(v || ""));
                        return (
                          <div key={k} className="socialTagRow">
                            <span className="socialTagKey">{k}</span>
                            <span className={`socialTagVal ${ok ? "is-ok" : "is-miss"}`}>
                              <span className="socialDot" aria-hidden="true" />
                              {label}
                            </span>
                            {isImg && (
                              <img
                                src={String(v)}
                                alt={`${name} preview`}
                                className="socialImgPreview"
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {seo?.headings && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Heading structure</h3>
              <p>H1–H6 distribution and first {seo.headings.outline?.length || 0} outline entries</p>
            </div>
            <Search size={19} />
          </div>
          {seo.headings.counts && (
            <div className={styles.histogram}>
              {seo.headings.counts.map((count, i) => (
                <div key={i}>
                  <b>{count}</b>
                  <div style={{ height: Math.round((76 * count) / Math.max(1, ...seo.headings.counts)) }} />
                  <small>H{i + 1}</small>
                </div>
              ))}
            </div>
          )}
          {seo.headings.outline?.length > 0 && (
            <div className="compactHeadingsGrid">
              {seo.headings.outline.map((h, i) => (
                <div key={i} className={`compactHeadingChip lvl-${h.level}`}>
                  <span className="compactHeadingTag">H{h.level}</span>
                  <span className="compactHeadingText" title={h.text || "(empty)"}>
                    {h.text || "(empty)"}
                  </span>
                </div>
              ))}
            </div>
          )}
          {seo.headings.hierarchyIssues?.slice(0, 10).map((issue, i) => (
            <div key={i} className="findingCard sev-medium">
              <strong style={{ fontSize: 12.5 }}>{issue}</strong>
            </div>
          ))}
        </section>
      )}

      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>Connection &amp; response headers</h3>
            <p>
              {ssl?.applicable === false
                ? "TLS does not apply to HTTP"
                : typeof ssl?.valid === "boolean"
                  ? ssl.valid
                    ? "Valid certificate"
                    : "Certificate check failed"
                  : "Certificate not measured"}{" "}
              · {ssl?.protocol || "Protocol unavailable"}
            </p>
          </div>
          <Lock size={19} />
        </div>
        {secTotal > 0 && (
          <div className="secSplitHeader">
            <HalfGaugeTicks
              percent={Math.round((secPassCount / secTotal) * 100)}
              label="Headers passed"
              sublabel={`${secPassCount}/${secTotal} passed`}
              warnColor="#f59e0b"
            />
            <div className="secHeaderGrid">
              {security.checks.map((check) => (
                <div key={check.id} className={`tbCard tint-${check.pass ? "green" : "amber"} secHeaderCard`}>
                  <div className="tbCardTop">
                    <strong className="row gap" style={{ gap: 6, fontSize: 12.5 }}>
                      {check.pass ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className="orange" />}
                      {check.label}
                    </strong>
                    <span className="tbBadge">{check.pass ? "Pass" : "Review"}</span>
                  </div>
                  <small className="mono dim">{check.detail}</small>
                </div>
              ))}
            </div>
          </div>
        )}
        {!secTotal && <p className="auditEmpty">Run website analysis to inspect response security headers.</p>}
      </section>

      <BrowserFiles activity={lab?.activity} />
    </div>
  );
}
