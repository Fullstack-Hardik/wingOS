"use client";
import MetricInfo from "./MetricInfo";
import LighthouseDetail from "./LighthouseDetail";
import { api } from "../lib/api.mjs";
import { useState } from "react";
import {
  Sparkles,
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

function Findings({ category }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const order = ["error", "failed", "warning", "manual", "info", "passed"];
  const rows = (category.audits || [])
    .filter(
      (row) =>
        (filter === "all" || row.status === filter) &&
        [row.id, row.title, row.description].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return (
    <section className="auditPanel flow">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>{category.label} · {rows.length} checks</h3>
          <p>Real Lighthouse audit rules filtered by status or keyword.</p>
        </div>
        <div className="row gap wrap">
          <input
            type="search"
            placeholder="Search checks…"
            aria-label="Search checks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 185, fontSize: 12 }}
          />
          <select aria-label="Filter checks" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 140, fontSize: 12 }}>
            <option value="all">All results</option>
            {order.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
      </div>
      <Distribution category={category} />
      {!rows.length && <p className="auditEmpty">No checks match this filter.</p>}
      <div className="findingCardList">
        {rows.map((row) => {
          const sev =
            row.status === "error" || row.status === "failed"
              ? "high"
              : row.status === "warning"
                ? "medium"
                : row.status === "passed"
                  ? "passed"
                  : "low";
          return (
            <article key={row.id} className={`findingCard sev-${sev}`}>
              <div className="findingCardHead">
                <div className="row gap wrap">
                  <span className={"sevTag " + sev}>{row.status}</span>
                  <strong>{row.title}</strong>
                  {row.displayValue && <span className="mono dim" style={{ fontSize: 11.5 }}>{row.displayValue}</span>}
                </div>
                {row.docUrl && (
                  <a href={row.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 11 }}>
                    Guidance <ExternalLink size={11} />
                  </a>
                )}
              </div>
              {row.description && <p className="findingDesc">{row.description}</p>}
              {row.itemCount > 0 && (
                <small className="mono dim">
                  {row.itemCount} item(s) reported · showing {row.items?.length || 0} sample(s)
                </small>
              )}
              {row.items?.length > 0 && (
                <div className="mlSamples">
                  {row.items.map((item, i) => (
                    <div className="mlSampleRow mono" key={i}>
                      {Object.entries(item).map(([key, value]) => (
                        <span key={key}>
                          <small>{key.replace(/([A-Z])/g, " $1")}:</small> {value}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Review({ lab, seo, security }) {
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  async function analyze() {
    setPending(true);
    try {
      const evidence = {
        scores: lab?.scores,
        lcpMs: lab?.metrics?.lcpMs,
        cls: lab?.metrics?.cls,
        tbtMs: lab?.metrics?.tbtMs,
        failed: Object.values(lab?.categories || {}).flatMap((c) =>
          c.audits.filter((a) => a.status === "failed").slice(0, 5).map((a) => a.id),
        ),
        seo: seo?.issues?.slice(0, 10).map((i) => i.id),
        headers: security?.checks?.filter((c) => !c.pass).map((c) => c.id),
      };
      const res = await api("ai/repair", {
        category: "Metrics",
        title: "Analysis review",
        evidence: JSON.stringify(evidence),
        prompt:
          "Prioritize three measured findings at most. For each give evidence, a concrete fix and a verification step. Never assume missing measurements or invent affected files.",
      });
      setAnswer(res.output || "No review returned.");
    } catch (error) {
      setAnswer(error.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="auditPanel flow">
      <div className="auditPanelHead">
        <div>
          <h3 className="row gap">
            <Sparkles size={17} className="orange" /> Wing AI Summary
          </h3>
          <p>Prioritizes top 3 measured findings across performance, SEO, and headers.</p>
        </div>
        <Button disabled={pending || !(lab || seo || security)} onClick={analyze}>
          {pending ? "Reviewing…" : "AI review"}
        </Button>
      </div>
      <p className="auditEmpty" style={{ whiteSpace: "pre-wrap" }}>
        {answer || "Run an analysis and click AI review to prioritize concrete fixes."}
      </p>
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
          <p>Longest measured Lighthouse requests and main-thread tasks over 50 ms</p>
        </div>
        <Network size={19} />
      </div>
      {!files.length ? (
        <p className="auditEmpty">No request samples in this report.</p>
      ) : (
        <div className="findingCardList">
          {files.slice(0, 10).map((file, i) => (
            <div key={i} className="findingCard sev-low">
              <div className="findingCardHead">
                <strong className="mono" style={{ fontSize: 12.5 }}>
                  {ms(file.durationMs)} · {file.resourceType}
                </strong>
                <span className="tbBadge">HTTP {file.status ?? "—"}</span>
              </div>
              <p className="findingEvidence mono">
                {String(file.url || file.name || "Request").split(/[?#]/)[0]}
              </p>
              <small className="mono dim">
                {Number.isFinite(file.transferSize)
                  ? file.transferSize.toLocaleString() + " bytes transferred"
                  : "Transfer size unavailable"}
              </small>
            </div>
          ))}
        </div>
      )}
      <h4>Main-thread tasks over 50 ms</h4>
      {tasks?.length ? <JsExecutionTimeline longTasks={tasks} /> : <p className="auditEmpty">No long tasks recorded.</p>}
    </section>
  );
}

export default function MetricsLab({ audit, device, setDevice, disabled, busy, runAnalysis, page, seo, security, ssl }) {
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
              : "Compare Google PageSpeed and local Lighthouse, plus HTML, SEO, and security headers."}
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
        </div>
      </div>

      {/* Editorial Lab Vitals Strip */}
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
                <ResponsiveContainer width="100%" height="100%">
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

      {category && <Findings key={active + local + lab.fetchedAt} category={category} />}

      {page && (
        <div className="tbCard tint-blue" style={{ padding: "14px 18px", flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span className="row gap">
            <Globe size={17} className="tbIcon" />
            <strong>Initial HTML Response</strong>
          </span>
          <span className="mono dim" style={{ fontSize: 12 }}>
            HTTP {page.status ?? "unknown"} · TTFB {ms(page.ttfbMs)} · Total {ms(page.ms)} · {page.bytes ?? "Unknown"} bytes · Redirects {page.redirects?.length ?? "unknown"}
          </span>
        </div>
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
            <div className="seoCardGrid">
              {Object.entries(seo.social).map(([name, tags]) => (
                <div key={name} className="tbCard tint-violet seoMetaCard">
                  <span className="seoMetaLabel">{name === "og" ? "Open Graph" : "Twitter Card"}</span>
                  <div className="flow" style={{ gap: 4, width: "100%", marginTop: 4 }}>
                    {Object.entries(tags || {}).map(([k, v]) => (
                      <div key={k} className="row spread gap mono" style={{ fontSize: 11.5 }}>
                        <span className="dim">{k}</span>
                        <span className={v ? "green" : "orange"}>{String(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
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
            <div className="srcFlowGrid">
              {seo.headings.outline.map((h, i) => (
                <div key={i} className="srcFlowRow" style={{ paddingLeft: 10 + 12 * (h.level - 1) }}>
                  <span className="tbBadge">H{h.level}</span>
                  <span>{h.text || "(empty)"}</span>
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
      <Review key={String(local) + (lab?.fetchedAt || page?.observedAt)} lab={lab} seo={seo} security={security} />
    </div>
  );
}
