"use client";
import MetricInfo from "./MetricInfo";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  Circle,
  ArrowUpRight,
  Gauge,
  Code2,
  ShieldCheck,
  Clock3,
  Database,
  Globe,
  SearchCheck,
  Lock,
  Activity,
  TerminalSquare,
  Accessibility,
  Package,
  Search,
  FileCode2,
  Heading1,
  ImageOff,
  Link2,
  FileText,
  Bot,
  MapPin,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
  BarChart,
  Bar,
  CartesianGrid,
} from "recharts";
import {
  EditorialStatStrip,
  MiniAreaSparkline,
  MiniUptimeStrip,
  MiniHistogram,
  MiniDotMatrix,
  HalfGaugeTicks,
  SegmentedPills,
} from "./DashboardBento";

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const fmt = (v) => (finite(v) ? Math.round(v).toLocaleString() : "Not measured");
const date = (v) => new Date(v).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const sourceName = (s) =>
  s === "http-audit"
    ? "HTTP audit"
    : s === "availability-check"
      ? "Availability check"
      : s || "Observed sample";

/* ------------------------------------------------------------------ *
 * Technology Inventory (clean Bento chips, manifest grouping, search)
 * ------------------------------------------------------------------ */

function detectHosting(page) {
  const server = String(page?.security?.serverHeader || page?.responseHeaders?.server || "").toLowerCase();
  const powered = String(page?.security?.poweredBy || "").toLowerCase();
  const url = String(page?.finalUrl || page?.url || "").toLowerCase();
  const checks = [
    ["Vercel", /vercel/, "Server / response header"],
    ["Cloudflare", /cloudflare/, "Server / CDN header"],
    ["Netlify", /netlify/, "Server header"],
    ["Render", /render|onrender/, "Server header / host"],
    ["Railway", /railway/, "Host header"],
    ["AWS / CloudFront", /cloudfront|amazons3|awselb|amazon/, "Server / CDN header"],
    ["Google Cloud", /gws|gfe|google/, "Server header"],
    ["GitHub Pages", /github\.com|github\.io/, "Server header"],
    ["Nginx", /nginx/, "Server header"],
    ["Apache", /apache/, "Server header"],
    ["IIS", /microsoft-iis/, "Server header"],
  ];
  const combined = `${server} ${powered} ${url}`;
  for (const [name, re, evidence] of checks) {
    if (re.test(combined)) return { name, evidence };
  }
  return {
    name: page?.security?.serverHeader || (page?.url ? "Not disclosed" : "Not measured"),
    evidence: page?.url ? "Server header did not expose a known host" : "Run website analysis first",
  };
}

function TechBadgeLogo({ name = "" }) {
  const key = String(name || "").toLowerCase();
  const styleMap = [
    [/next/, "NX", "#111827", "#f8fafc"],
    [/react/, "Re", "#0c4a6e", "#38bdf8"],
    [/vercel/, "▲", "#09090b", "#ffffff"],
    [/cloudflare/, "CF", "#7c2d12", "#fb923c"],
    [/netlify/, "NL", "#134e4a", "#2dd4bf"],
    [/render/, "Rd", "#312e81", "#a5b4fc"],
    [/wordpress/, "WP", "#1e3a8a", "#93c5fd"],
    [/node/, "JS", "#14532d", "#4ade80"],
    [/express/, "Ex", "#27272a", "#e4e4e7"],
    [/nginx/, "Ng", "#14532d", "#34d399"],
    [/apache/, "Ap", "#7f1d1d", "#fca5a5"],
    [/aws|cloud/, "AW", "#451a03", "#fbbf24"],
    [/tailwind/, "TW", "#083344", "#22d3ee"],
    [/mongo/, "MG", "#052e16", "#4ade80"],
    [/postgres|pg/, "PG", "#172554", "#60a5fa"],
    [/redis/, "RD", "#450a0a", "#f87171"],
  ];
  const match = styleMap.find(([re]) => re.test(key));
  const glyph = match ? match[1] : String(name || "?").slice(0, 2).toUpperCase();
  const bg = match ? match[2] : "#27272a";
  const fg = match ? match[3] : "#e4e4e7";
  return (
    <span className="techLogoBadge" style={{ background: bg, color: fg }} aria-hidden="true">
      {glyph}
    </span>
  );
}

export function TechnologyInventory({ page, code }) {
  const packages = code?.packages || [];
  const signals = page?.technologies || [];
  const hostInfo = useMemo(() => detectHosting(page), [page]);
  const domainName = useMemo(() => {
    try {
      const raw = page?.finalUrl || page?.url;
      return raw ? new URL(raw).hostname : "Not measured";
    } catch {
      return "Not measured";
    }
  }, [page]);
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const runtimePkgs = useMemo(() => packages.filter((p) => !p.dev), [packages]);
  const devPkgs = useMemo(() => packages.filter((p) => p.dev), [packages]);
  const manifests = useMemo(() => [...new Set(packages.map((p) => p.file))], [packages]);

  const filteredPkgs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = tab === "runtime" ? runtimePkgs : tab === "dev" ? devPkgs : packages;
    if (!q) return pool;
    return pool.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.version || "").toLowerCase().includes(q) ||
        (p.file || "").toLowerCase().includes(q),
    );
  }, [packages, runtimePkgs, devPkgs, tab, query]);

  const visibleLimit = 24;
  const shownPkgs = expanded ? filteredPkgs : filteredPkgs.slice(0, visibleLimit);
  const grouped = useMemo(() => {
    const map = new Map();
    for (const pkg of shownPkgs) {
      const key = pkg.file || "package.json";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(pkg);
    }
    return [...map.entries()];
  }, [shownPkgs]);

  return (
    <section className="auditPanel techBento">
      <div className="auditPanelHead">
        <div>
          <h3>Technology inventory</h3>
          <p>Hosting, detected public stack, and declared repository packages.</p>
        </div>
        <Code2 size={19} />
      </div>

      {/* Hosting & Domain Row */}
      <div className="techHostGrid">
        <div className="techHostCard">
          <TechBadgeLogo name={hostInfo.name} />
          <div>
            <small>Website Hosting</small>
            <strong>{hostInfo.name}</strong>
            <span>{hostInfo.evidence}</span>
          </div>
        </div>
        <div className="techHostCard">
          <span className="techLogoBadge" style={{ background: "#1e293b", color: "#93c5fd" }} aria-hidden="true">
            <Globe size={14} />
          </span>
          <div>
            <small>Domain</small>
            <strong>{domainName}</strong>
            <span>
              {page?.security?.strictTransportSecurity
                ? "HTTPS enforced (HSTS)"
                : page?.url
                  ? "DNS registrar not exposed via HTTP"
                  : "Run website analysis first"}
            </span>
          </div>
        </div>
      </div>

      {/* Compact tinted summary row */}
      <div className="techStatRow">
        <div className="tbCard tint-blue techMiniStat">
          <div className="tbCardTop">
            <Globe size={16} className="tbIcon" />
            <span className="tbBadge">Live URL</span>
          </div>
          <div className="tbMetric">{signals.length}</div>
          <div className="tbLabel">Detected signals</div>
        </div>
        <div className="tbCard tint-green techMiniStat">
          <div className="tbCardTop">
            <Package size={16} className="tbIcon" />
            <span className="tbBadge">Prod</span>
          </div>
          <div className="tbMetric">{runtimePkgs.length}</div>
          <div className="tbLabel">Runtime packages</div>
        </div>
        <div className="tbCard tint-violet techMiniStat">
          <div className="tbCardTop">
            <FileCode2 size={16} className="tbIcon" />
            <span className="tbBadge">Dev</span>
          </div>
          <div className="tbMetric">{devPkgs.length}</div>
          <div className="tbLabel">Dev dependencies</div>
        </div>
        <div className="tbCard tint-amber techMiniStat">
          <div className="tbCardTop">
            <Database size={16} className="tbIcon" />
            <span className="tbBadge">Files</span>
          </div>
          <div className="tbMetric">{manifests.length}</div>
          <div className="tbLabel">Manifest files</div>
        </div>
      </div>

      {/* Detected live URL technologies with brand badges */}
      <div className="techBlock">
        <div className="techBlockHead">
          <h4>Detected technologies</h4>
          <span className="mono dim">{signals.length} signal{signals.length === 1 ? "" : "s"}</span>
        </div>
        {signals.length ? (
          <div className="techSignalGrid">
            {signals.map((t, i) => (
              <div className="techSignalCard" key={i}>
                <TechBadgeLogo name={t.name} />
                <div>
                  <strong>{t.name}</strong>
                  <small>{t.evidence}</small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="auditEmpty">
            No conclusive public signals detected yet. Private backend stacks cannot be inferred from a public URL.
          </p>
        )}
      </div>

      {/* Repository packages */}
      <div className="techBlock">
        <div className="techBlockHead wrap gap">
          <h4>Repository packages ({packages.length})</h4>
          {packages.length > 0 && (
            <div className="row gap wrap">
              <div className="techSearch">
                <Search size={13} className="dim" />
                <input
                  type="search"
                  placeholder="Filter packages…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setExpanded(false);
                  }}
                />
              </div>
              <SegmentedPills
                ariaLabel="Package scope"
                value={tab}
                onChange={(v) => {
                  setTab(v);
                  setExpanded(false);
                }}
                options={[
                  { value: "all", label: `All (${packages.length})` },
                  { value: "runtime", label: `Runtime (${runtimePkgs.length})` },
                  { value: "dev", label: `Dev (${devPkgs.length})` },
                ]}
              />
            </div>
          )}
        </div>

        {packages.length === 0 ? (
          <p className="auditEmpty">
            Connect a GitHub repository or import a local folder in Source &amp; Mindmap to inspect declared packages.
          </p>
        ) : filteredPkgs.length === 0 ? (
          <p className="auditEmpty">No packages match &ldquo;{query}&rdquo;.</p>
        ) : (
          <div className="techManifestGroups">
            {grouped.map(([file, items]) => (
              <div key={file} className="techManifestGroup">
                <div className="techManifestLabel">
                  <FileCode2 size={13} />
                  <span className="mono">{file}</span>
                  <small>{items.length} shown</small>
                </div>
                <div className="techChipGrid">
                  {items.map((p, i) => (
                    <div
                      key={`${file}:${p.name}:${i}`}
                      className={"techPkgChip " + (p.dev ? "is-dev" : "is-prod")}
                      title={`${p.name} ${p.version || ""} (${file})`}
                    >
                      <span className="techPkgName">{p.name}</span>
                      {p.version && <span className="techPkgVer mono">{p.version}</span>}
                      {p.dev && <em className="techPkgTag">dev</em>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {filteredPkgs.length > visibleLimit && (
              <div className="techExpandRow">
                <button
                  type="button"
                  className="btn small secondary"
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded
                    ? "Show compact view"
                    : `Show all ${filteredPkgs.length} packages (+${filteredPkgs.length - visibleLimit})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * Overview Audit Metrics (Editorial strip + Tinted KPIs + HalfGauge)
 * ------------------------------------------------------------------ */

export function AuditMetrics({
  page,
  seo,
  ssl,
  deep,
  lhAudit,
  monitors = [],
  checkStates,
  stats = [],
  onSelect,
}) {
  const samples = useMemo(
    () =>
      monitors
        .filter(
          (x) =>
            ["http-audit", "availability-check"].includes(x.source) &&
            Number.isFinite(new Date(x.created).getTime()),
        )
        .slice()
        .sort((a, b) => new Date(a.created) - new Date(b.created)),
    [monitors],
  );
  const latency = samples
    .filter((x) => finite(x.ttfbMs))
    .map((x) => ({
      name: date(x.created),
      value: x.ttfbMs,
      at: new Date(x.created).toLocaleString(),
      source: sourceName(x.source),
    }));
  const [range, setRange] = useState(100);
  const shown = latency.slice(Math.max(0, Math.floor(latency.length * (1 - range / 100))));
  const recent = shown.at(-1);
  const before = shown.at(-2);
  const delta = recent && before ? recent.value - before.value : null;
  const months = useMemo(() => {
    const map = new Map();
    for (const s of samples) {
      const d = new Date(s.created);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
      const row = map.get(key) || {
        name: d.toLocaleDateString(undefined, { month: "short", year: "2-digit" }),
        checks: 0,
        successful: 0,
      };
      row.checks++;
      if (s.available === true) row.successful++;
      map.set(key, row);
    }
    return [...map.values()];
  }, [samples]);
  const checks = (
    checkStates || [
      { id: "http", label: "HTTP & HTML", state: page ? "measured" : "pending" },
      { id: "seo", label: "Technical SEO", state: seo ? "measured" : "pending" },
      {
        id: "tls",
        label: "TLS certificate",
        state:
          ssl?.applicable === false
            ? "not-applicable"
            : ssl?.error
              ? "failed"
              : ssl
                ? "measured"
                : "pending",
      },
      { id: "browser", label: "Browser evidence", state: deep ? "measured" : "optional" },
      {
        id: "lighthouse",
        label: "Lab performance",
        state: lhAudit && !lhAudit.runtimeError ? "measured" : "optional",
      },
    ]
  ).map((check) => {
    if (check.state === "optional" && check.id === "lighthouse" && lhAudit && !lhAudit.runtimeError)
      return { ...check, state: "measured" };
    if (check.state === "optional" && check.id === "browser" && deep)
      return { ...check, state: deep.accessibility?.available ? "measured" : "failed" };
    return check;
  });
  const eligible = checks.filter((x) => !["optional", "not-applicable"].includes(x.state));
  const completed = eligible.filter((x) => x.state === "measured").length;
  const coverage = eligible.length ? Math.round((completed / eligible.length) * 100) : null;
  const upSamples = samples.filter((s) => typeof s.available === "boolean");
  const availPct = upSamples.length
    ? Math.round((upSamples.filter((s) => s.available).length / upSamples.length) * 1000) / 10
    : null;
  const uptimeTicks = Array.from({ length: 28 }, (_, i) => {
    const idx = upSamples.length - 28 + i;
    if (idx < 0 || !upSamples[idx]) return "idle";
    return upSamples[idx].available ? "up" : "down";
  });
  const ttfbHist = samples.filter((x) => finite(x.ttfbMs)).map((x) => x.ttfbMs);
  const kpiMeta = {
    "HTTP status": { tint: "blue", icon: Globe },
    "Technical SEO": { tint: "violet", icon: SearchCheck },
    "Server TTFB": { tint: "amber", icon: Clock3 },
    "HTTP total": { tint: "copper", icon: Activity },
    "TLS certificate": { tint: "green", icon: Lock },
    "Observed requests": { tint: "blue", icon: Database },
    "Console errors": { tint: "red", icon: TerminalSquare },
    "Accessibility issues": { tint: "violet", icon: Accessibility },
  };
  const metricHelp = {
    "HTTP status": "The response code returned by the site.",
    "Technical SEO": "HTML and crawlability checklist. Separate from the Lighthouse SEO score.",
    "Server TTFB": "Time before the server starts responding.",
    "HTTP total": "Includes downloading the HTML, not rendering.",
    "TLS certificate": "Certificate validity and expiry.",
    "Observed requests": "Includes captured or imported requests, not source declarations.",
    "Console errors": "Errors from the captured session or imported logs.",
    "Accessibility issues": "Automatic axe checks do not cover all accessibility requirements.",
  };

  return (
    <div className="auditVisuals">
      <EditorialStatStrip
        items={[
          {
            id: "avail",
            value: availPct != null ? availPct.toFixed(1) : "—",
            unit: availPct != null ? "%" : "",
            title: "Observed availability",
            subtitle: upSamples.length ? `${upSamples.length} saved check(s)` : "Not measured yet",
            chart: <MiniUptimeStrip ticks={uptimeTicks} />,
          },
          {
            id: "seo-strip",
            value: seo?.score != null ? String(seo.score) : "—",
            unit: seo?.score != null ? "/100" : "",
            title: "Technical SEO score",
            subtitle: seo ? "Cheerio HTML checklist" : "Run analysis to score",
            onClick: () => onSelect("performance"),
            chart: (
              <MiniDotMatrix
                filled={seo?.score != null ? Math.round((seo.score / 100) * 24) : 0}
                total={24}
              />
            ),
          },
          {
            id: "ttfb-strip",
            value: recent ? fmt(recent.value) : finite(page?.ttfbMs) ? fmt(page.ttfbMs) : "—",
            unit: recent || finite(page?.ttfbMs) ? "ms" : "",
            title: "Server TTFB",
            subtitle:
              delta !== null
                ? `${delta > 0 ? "+" : ""}${Math.round(delta)} ms vs previous`
                : "Time to first byte",
            onClick: () => onSelect("performance"),
            chart: <MiniAreaSparkline values={latency.slice(-14).map((d) => d.value)} accent="#f97316" />,
          },
          {
            id: "dist-strip",
            value: samples.length ? String(samples.length) : "—",
            unit: samples.length ? "chk" : "",
            title: "Response distribution",
            subtitle: ttfbHist.length
              ? `${Math.min(...ttfbHist)}–${Math.max(...ttfbHist)} ms range`
              : "Awaiting samples",
            chart: <MiniHistogram values={ttfbHist} />,
          },
        ]}
      />
      <div className="auditKpis">
        {stats.map((s) => {
          const meta = kpiMeta[s.title] || { tint: "blue", icon: Activity };
          const Icon = meta.icon;
          const tint = s.tone === "bad" ? "red" : s.tone === "good" ? "green" : meta.tint;
          return (
            <div className={`tbCard tint-${tint} auditKpiBento`} key={s.title}>
              <div className="tbCardTop">
                <Icon size={18} className="tbIcon" />
                <MetricInfo label={s.title}>{metricHelp[s.title] || s.sub}</MetricInfo>
              </div>
              <button
                type="button"
                aria-label={"Open " + s.title}
                className="auditKpiTrigger"
                onClick={() => onSelect(s.target)}
              >
                <span className="tbMetric">
                  {s.val}
                  {s.unit && <small>{s.unit}</small>}
                </span>
                <ArrowUpRight size={14} className="dim" />
              </button>
              <div className="tbLabel" style={{ fontSize: 12.5 }}>
                {s.title}
              </div>
              <span className="auditKpiMeta">
                {s.tone === "good" ? (
                  <CheckCircle2 size={13} />
                ) : s.tone === "warn" || s.tone === "bad" ? (
                  <CircleAlert size={13} />
                ) : (
                  <Circle size={13} />
                )}{" "}
                {s.sub}
              </span>
            </div>
          );
        })}
      </div>
      <div className="auditDashboardGrid">
        <section className="auditPanel auditTrend">
          <div className="auditPanelHead">
            <div>
              <h3>Time to first byte</h3>
              <p>Time until the first response byte · lower is faster</p>
            </div>
            <Clock3 size={19} />
          </div>
          <div className="auditMetricLine">
            <strong>
              {recent
                ? fmt(recent.value) + " ms"
                : finite(page?.ttfbMs)
                  ? fmt(page.ttfbMs) + " ms"
                  : "Not measured"}
            </strong>
            {delta !== null && (
              <span className={delta <= 0 ? "green" : "orange"}>
                {delta > 0 ? "+" : ""}
                {Math.round(delta)} ms vs previous
              </span>
            )}
          </div>
          {shown.length > 0 ? (
            <div className="auditGraph">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={shown} margin={{ left: 0, right: 18, top: 14, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 5" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                  <YAxis unit="ms" tick={{ fontSize: 10, fill: "var(--dim)" }} width={58} />
                  <Tooltip
                    contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)" }}
                    formatter={(v) => [v + " ms", "TTFB"]}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.at || ""}
                  />
                  <Line
                    type="linear"
                    dataKey="value"
                    stroke="#f08c5e"
                    strokeWidth={2.8}
                    dot={shown.length < 10}
                    connectNulls={false}
                  />
                  <ReferenceDot x={recent?.name} y={recent?.value} r={5} fill="#f08c5e" stroke="white" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="auditEmpty">
              Run analysis to record a real response time. History appears after saved observations.
            </p>
          )}
          {latency.length > 1 && (
            <label className="auditRange">
              History window{" "}
              <input
                type="range"
                min="10"
                max="100"
                step="10"
                value={range}
                onChange={(e) => setRange(Number(e.target.value))}
                aria-label="History window"
              />
              <span>{shown.length} observations</span>
            </label>
          )}
        </section>
        <section className="auditPanel auditCoverage">
          <div className="auditPanelHead">
            <div>
              <h3>Analysis coverage</h3>
              <p>Completed applicable checks, not a security score</p>
            </div>
            <ShieldCheck size={19} />
          </div>
          <HalfGaugeTicks
            percent={coverage}
            label="Analysis coverage"
            sublabel={`${completed}/${eligible.length} measured`}
            warnColor="#52525b"
          />
          <div className="auditLedger">
            {checks.map((c) => (
              <div key={c.id}>
                <span>
                  {c.state === "measured" ? (
                    <CheckCircle2 size={16} className="green" />
                  ) : c.state === "failed" ? (
                    <CircleAlert size={16} className="orange" />
                  ) : (
                    <Circle size={16} className="dim" />
                  )}
                  {c.label}
                </span>
                <small>
                  {c.state === "measured"
                    ? "Measured"
                    : c.state === "optional"
                      ? (c.id==="browser"?"Run DevTools":"Run Metrics & SEO")
                      : c.state === "not-applicable"
                        ? "N/A"
                        : c.state === "failed"
                          ? "Unavailable"
                          : "Not run"}
                </small>
              </div>
            ))}
          </div>
        </section>
        <section className="auditPanel auditActivity">
          <div className="auditPanelHead">
            <div>
              <h3>Availability history</h3>
              <p>Most recent saved checks · select a check for details</p>
            </div>
            <Database size={19} />
          </div>
          <div className="auditActivityNumbers">
            <div>
              <strong>{samples.length}</strong>
              <small>Saved checks</small>
            </div>
            <div>
              <strong>{samples.filter((s) => s.available === true).length}</strong>
              <small>Successful</small>
            </div>
            <div>
              <strong>{samples.filter((s) => s.available === false).length}</strong>
              <small>Unsuccessful</small>
            </div>
          </div>
          {samples.length ? <div style={{maxHeight:176,overflow:"auto"}}>{samples.slice(-20).reverse().map((m,i)=><details key={i} style={{padding:"7px 0",borderBottom:"1px solid var(--line)"}}><summary><span style={{color:m.available?"#34d399":"#f87171"}}>{m.httpStatus||"Unavailable"}</span> · {new Date(m.created).toLocaleString()}</summary>{sourceName(m.source)} · {m.ttfbMs==null?"Timing unavailable":m.ttfbMs+" ms TTFB"}</details>)}</div>
          : (
            <p className="auditEmpty">
              No saved checks yet. Run an analysis or availability check on a saved project.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Technical SEO & HTML Evidence (Bento stat strip + tinted cards)
 * ------------------------------------------------------------------ */

export function SeoEvidence({ seo, page }) {
  const titleVal = seo?.meta?.title ?? page?.html?.title;
  const descVal = seo?.meta?.description ?? page?.html?.descriptionText;
  const canonicalVal = seo?.meta?.canonical || page?.html?.canonical;
  const h1Count = seo?.headings?.h1Count ?? page?.html?.h1;
  const missingAlt = seo?.images?.missingAltCount ?? page?.html?.missingAlt;
  const internalLinks = seo?.links?.internalCount;
  const robotsStatus = seo?.crawlFiles?.robotsTxt?.status;
  const sitemapStatus = seo?.crawlFiles?.sitemapXml?.status;
  const brokenCount = seo?.links?.sampledBroken?.length;
  const issues = seo?.issues || [];

  const cards = [
    {
      id: "title",
      label: "Title tag",
      value: titleVal || "Missing",
      ok: Boolean(titleVal),
      badge: titleVal ? `${String(titleVal).length} chars` : "Missing",
      icon: FileText,
      tint: titleVal ? "green" : "red",
    },
    {
      id: "desc",
      label: "Meta description",
      value: descVal || "Missing",
      ok: Boolean(descVal),
      badge: descVal ? `${String(descVal).length} chars` : "Missing",
      icon: SearchCheck,
      tint: descVal ? "green" : "amber",
    },
    {
      id: "canonical",
      label: "Canonical URL",
      value: canonicalVal || "Not found in HTML",
      ok: Boolean(canonicalVal),
      badge: canonicalVal ? "Present" : "Missing",
      icon: Link2,
      tint: canonicalVal ? "green" : "amber",
    },
    {
      id: "robots",
      label: "robots.txt",
      value: robotsStatus ? `HTTP ${robotsStatus}` : "Not measured",
      ok: robotsStatus === 200,
      badge: robotsStatus === 200 ? "Reachable" : robotsStatus ? "Check" : "Pending",
      icon: Bot,
      tint: robotsStatus === 200 ? "blue" : "amber",
    },
    {
      id: "sitemap",
      label: "sitemap.xml",
      value: sitemapStatus ? `HTTP ${sitemapStatus}` : "Not measured",
      ok: sitemapStatus === 200,
      badge: sitemapStatus === 200 ? "Reachable" : sitemapStatus ? "Check" : "Pending",
      icon: MapPin,
      tint: sitemapStatus === 200 ? "blue" : "amber",
    },
    {
      id: "broken",
      label: "Sampled broken links",
      value: brokenCount != null ? String(brokenCount) : "Not measured",
      ok: brokenCount === 0,
      badge: brokenCount == null ? "Pending" : brokenCount === 0 ? "Clean" : `${brokenCount} broken`,
      icon: AlertTriangle,
      tint: brokenCount > 0 ? "red" : brokenCount === 0 ? "green" : "blue",
    },
  ];

  return (
    <section className="auditPanel seoBento">
      <div className="auditPanelHead">
        <div>
          <h3>Technical SEO &amp; HTML</h3>
          <p>Cheerio &amp; Parse5 inspection · server-rendered HTML, not Google indexing status</p>
        </div>
        <SearchCheck size={19} />
      </div>

      {seo || page?.html ? (
        <>
          <EditorialStatStrip
            items={[
              {
                id: "seo-score",
                value: seo?.score != null ? String(seo.score) : "—",
                unit: seo?.score != null ? "/100" : "",
                title: "Checklist score",
                subtitle: `${issues.length} issue${issues.length === 1 ? "" : "s"} flagged`,
                chart: (
                  <MiniDotMatrix
                    filled={seo?.score != null ? Math.round((seo.score / 100) * 24) : 0}
                    total={24}
                  />
                ),
              },
              {
                id: "seo-h1",
                value: h1Count != null ? String(h1Count) : "—",
                unit: "",
                title: "H1 headings",
                subtitle: h1Count == null ? "Not measured" : h1Count === 1 ? "Ideal (single H1)" : h1Count === 0 ? "Missing primary H1" : "Check hierarchy",
                chart: <Heading1 size={20} className={h1Count === 1 ? "green" : "orange"} />,
              },
              {
                id: "seo-alt",
                value: missingAlt != null ? String(missingAlt) : "—",
                unit: "",
                title: "Images missing alt",
                subtitle: missingAlt == null ? "Not measured" : missingAlt === 0 ? "All checked images tagged" : "Accessibility & SEO gap",
                chart: <ImageOff size={20} className={missingAlt === 0 ? "green" : "orange"} />,
              },
              {
                id: "seo-links",
                value: internalLinks != null ? String(internalLinks) : "—",
                unit: "",
                title: "Internal links",
                subtitle: "Parsed from initial HTML",
                chart: <Link2 size={20} className="dim" />,
              },
            ]}
          />

          <div className="seoCardGrid">
            {cards.map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.id} className={`tbCard tint-${c.tint} seoMetaCard`}>
                  <div className="tbCardTop">
                    <span className="row gap" style={{ gap: 7 }}>
                      <Icon size={16} className="tbIcon" />
                      <span className="seoMetaLabel">{c.label}</span>
                    </span>
                    <span className="tbBadge">{c.badge}</span>
                  </div>
                  <strong className="seoMetaVal">{c.value}</strong>
                  {["title","desc","canonical"].includes(c.id)&&<details className="seoHelp">
                    <summary>{c.ok?"Review guidance":"How to fix"}</summary>
                    <p>{{title:"Use one descriptive title per page. Put the main topic first and check the delivered HTML.",desc:"Write a distinct summary of the page in the description meta tag. Verify the server-rendered HTML.",canonical:"Use a canonical link to the preferred public URL. Check that the destination returns the intended page."}[c.id]}</p>
                  </details>}
                </div>
              );
            })}
          </div>

          {issues.length > 0 && (
            <div className="seoIssuesBlock">
              <div className="techBlockHead">
                <h4>Missing &amp; SEO issues ({issues.length})</h4>
                <span className="dim" style={{ fontSize: 11.5 }}>Prioritized by severity</span>
              </div>
              <div className="findingCardList">
                {issues.map((issue) => (
                  <article key={issue.id} className={`findingCard sev-${issue.severity || "medium"}`}>
                    <div className="findingCardHead">
                      <div className="row gap wrap">
                        <span className={"sevTag " + (issue.severity || "medium")}>{issue.severity || "medium"}</span>
                        <strong>{issue.title}</strong>
                      </div>
                      {issue.docUrl && (
                        <a href={issue.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 11 }}>
                          Docs <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    {issue.evidence && <p className="findingEvidence mono">{issue.evidence}</p>}
                    {issue.explanation && <p className="findingDesc">{issue.explanation}</p>}
                    {issue.fix && (
                      <div className="findingFix">
                        <span>Suggested fix</span>
                        <p>{issue.fix}</p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="auditEmpty">Run analysis to inspect actual HTML metadata, headings, and crawl files.</p>
      )}
    </section>
  );
}
