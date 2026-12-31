"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  LineChart,
  Line,
} from "recharts";
import { CheckCircle2, AlertTriangle, XCircle, Lock, Shield } from "lucide-react";
import MetricInfo from "./MetricInfo";
import { HalfGaugeTicks } from "./DashboardBento";

const TOOLTIP_STYLE = {
  background: "var(--tile)",
  border: "1px solid var(--line)",
  borderRadius: "10px",
  fontSize: 12,
  color: "var(--ink)",
  boxShadow: "0 12px 28px rgba(0,0,0,0.35)",
};

const TONE_DOT = {
  green: "#22c55e",
  red: "#f43f5e",
  orange: "#f97316",
  amber: "#f59e0b",
  blue: "#3b82f6",
  violet: "#a855f7",
  cyan: "#06b6d4",
  grey: "#64748b",
};

function EmptyChart({ message }) {
  return (
    <div className="scEmptyChart" role="status">
      <span>{message}</span>
    </div>
  );
}

function ChartHead({ title, subtitle, infoText, badge }) {
  return (
    <div className="scChartHead">
      <div className="scChartTitleGroup">
        <div className="scChartTitleRow">
          <h4>{title}</h4>
          {infoText && <MetricInfo label={title}>{infoText}</MetricInfo>}
        </div>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {badge && <span className="scHeadBadge mono">{badge}</span>}
    </div>
  );
}

function RadarTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="scCustomTip">
      <strong>{d.fullTitle}</strong>
      <div className="scTipRow">
        <span className="scTipDot" style={{ background: TONE_DOT[d.tone] || "#f97316" }} />
        <span>{d.status}</span>
      </div>
      <div className="mono" style={{ fontSize: 11, color: "var(--dim)" }}>
        {d.coverage}% checked ({d.measured}/{d.total} items)
      </div>
    </div>
  );
}

export default function SecurityCharts({
  dashboard,
  savedSecurityHistory = [],
  onFilter,
}) {
  const { charts, overallScore, hasEnoughData, decidedCount, coverage, counts } = dashboard;
  const headerRows = charts.headerChecks || [];
  const hdrPass = headerRows.filter((h) => h.pass).length;
  const hdrMiss = headerRows.length - hdrPass;
  const tls = charts.tlsSummary || {};
  const srcIdx = charts.sourceIndex || {};

  const srcChartData = useMemo(() => {
    if (!srcIdx.loaded) return [];
    return [
      { name: "Files", value: srcIdx.filesRead || 0, fill: "#3b82f6" },
      { name: "Routes", value: srcIdx.routes || 0, fill: "#22c55e" },
      { name: "Middleware", value: srcIdx.middleware || 0, fill: "#06b6d4" },
      { name: "Packages", value: srcIdx.packages || 0, fill: "#a855f7" },
      { name: "Flags", value: srcIdx.securitySignals || 0, fill: srcIdx.securitySignals ? "#f59e0b" : "#64748b" },
    ];
  }, [srcIdx]);

  const trendData = useMemo(
    () =>
      savedSecurityHistory
        .slice()
        .sort((a, b) => (a.analyzedAt || 0) - (b.analyzedAt || 0))
        .slice(-10)
        .map((snap) => ({
          label: snap.commitSha ? snap.commitSha.slice(0, 7) : new Date(snap.analyzedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          coverage: snap.summary?.evidenceCoverage ?? null,
          issues: (snap.summary?.counts?.failed || 0) + (snap.summary?.counts?.warning || 0),
          passed: snap.summary?.counts?.passed ?? 0,
        })),
    [savedSecurityHistory],
  );

  const tlsPct = tls.daysRemaining != null ? Math.max(5, Math.min(100, Math.round((tls.daysRemaining / 90) * 100))) : 0;
  const tlsColor = !tls.measured || tls.applicable === false ? "#94a3b8" : !tls.valid ? "#f43f5e" : tls.daysRemaining != null && tls.daysRemaining < 14 ? "#f59e0b" : "#22c55e";

  const scoreColor = overallScore == null ? "#64748b" : overallScore >= 80 ? "#22c55e" : overallScore >= 55 ? "#f59e0b" : "#f43f5e";

  return (
    <div className="scDashboard" aria-label="Security score and visual analytics">
      {/* Row 1: Score + Risk Donut + HTTP Header Checks + TLS Certificate */}
      <div className="scChartsGrid">
        {/* 1. Overall Security Score */}
        <section className={`tbCard ${overallScore == null ? "tint-violet" : overallScore >= 80 ? "tint-green" : overallScore >= 55 ? "tint-amber" : "tint-red"} scChartCard`}>
          <ChartHead
            title="Security Score"
            subtitle={hasEnoughData ? `Based on ${decidedCount} completed check(s)` : "Insufficient measured data"}
            infoText="Calculated transparently from real completed checks (Passed = full weight, Needs Improvement = partial, Confirmed Vulnerability = 0). Untested or unavailable checks are never counted as passed or hacked."
            badge={`${coverage.pct}% checked`}
          />
          <HalfGaugeTicks
            percent={overallScore}
            label="Security score"
            sublabel={hasEnoughData ? `${counts.passed} passed · ${counts.review} to review` : "Run Analysis"}
            color={scoreColor}
            warnColor="#f43f5e"
          />
          <small className="scFootnote">
            {counts.confirmed > 0 ? `${counts.confirmed} confirmed vulnerability` : "0 confirmed vulnerabilities"} · {counts.notTested + counts.unavailable} not yet measured
          </small>
        </section>

        {/* 2. Risk Distribution Donut (click any slice to filter!) */}
        <section className="tbCard tint-amber scChartCard">
          <ChartHead
            title="Risk Distribution"
            subtitle="Click a slice to filter findings below"
            infoText="Groups verified security checks by impact level (Critical, High, Medium, Low) alongside Passed checks. Click any color segment to jump to those exact findings."
            badge={`${counts.total} total`}
          />
          {charts.riskDonut.length ? (
            <div className="scDonutWrap">
              <div style={{ width: 132, height: 132, flexShrink: 0 }}>
                <ResponsiveContainer width="100%" height={132}>
                  <PieChart>
                    <Pie
                      data={charts.riskDonut}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={3}
                      onClick={(entry) => onFilter?.(entry?.filter || {})}
                      style={{ cursor: "pointer" }}
                    >
                      {charts.riskDonut.map((d) => <Cell key={d.name} fill={d.color} />)}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="scDonutLegend">
                {charts.riskDonut.map((d) => (
                  <button
                    key={d.name}
                    type="button"
                    className="scLegendBtn"
                    onClick={() => onFilter?.(d.filter || {})}
                  >
                    <span className="scTipDot" style={{ background: d.color }} />
                    <span>{d.name}</span>
                    <strong className="mono">{d.value}</strong>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <EmptyChart message="Run Analysis to see risk distribution." />
          )}
        </section>

        {/* 3. HTTP Header Checks */}
        <section className="tbCard tint-blue scChartCard">
          <ChartHead
            title="HTTP Header Checks"
            subtitle={headerRows.length ? `${hdrPass} enabled · ${hdrMiss} to add` : "Live response headers"}
            infoText="Browser headers protect visitors against clickjacking, rogue scripts, and insecure HTTP downgrades. Green means enabled; amber means adding it improves protection."
            badge={headerRows.length ? `${hdrPass}/${headerRows.length}` : "—"}
          />
          {headerRows.length ? (
            <div className="scHeaderBars">
              {headerRows.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="scHeaderRow scHeaderRowBtn"
                  onClick={() => onFilter?.({ category: "http-network" })}
                  title={`${h.label}: ${h.detail}`}
                >
                  <span className="scHeaderName">{h.shortLabel}</span>
                  <div className="scHeaderTrack">
                    <i style={{ width: h.pass ? "100%" : "28%", background: h.pass ? "#22c55e" : "#f59e0b" }} />
                  </div>
                  <span className={`scHeaderState ${h.pass ? "is-ok" : "is-miss"}`}>
                    {h.pass ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                    {h.pass ? "On" : "Add"}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyChart message="Click Run Analysis to check live HTTP headers." />
          )}
        </section>

        {/* 4. TLS Certificate Health */}
        <section className={`tbCard ${tls.valid ? "tint-cyan" : tls.error || (tls.measured && !tls.valid && tls.applicable !== false) ? "tint-red" : "tint-violet"} scChartCard`}>
          <ChartHead
            title="TLS Certificate"
            subtitle="HTTPS lock & renewal status"
            infoText="Verifies whether traffic is encrypted over HTTPS, which TLS version is active, who issued the certificate, and how many days remain before expiry."
            badge={tls.protocol || (tls.applicable === false ? "HTTP" : "—")}
          />
          {tls.measured ? (
            <div className="scTlsBody">
              <div className="scTlsHero">
                {tls.valid ? <Lock size={22} style={{ color: "#22c55e" }} /> : tls.applicable === false ? <Shield size={22} style={{ color: "#94a3b8" }} /> : <XCircle size={22} style={{ color: "#f43f5e" }} />}
                <div>
                  <strong style={{ color: tlsColor }}>
                    {tls.applicable === false ? "Plain HTTP (no TLS)" : tls.valid ? "Certificate Valid" : tls.error ? "Connection error" : "Invalid / Expired"}
                  </strong>
                  <small>{tls.issuer || tls.error || "Issuer unavailable"}</small>
                </div>
              </div>
              {tls.applicable !== false && tls.daysRemaining != null && (
                <div className="scTlsMeter">
                  <div className="row spread" style={{ fontSize: 11.5 }}>
                    <span className="dim">Days remaining</span>
                    <strong className="mono" style={{ color: tlsColor }}>{tls.daysRemaining}d left</strong>
                  </div>
                  <div className="scMeterTrack">
                    <i style={{ width: `${tlsPct}%`, background: tlsColor }} />
                  </div>
                </div>
              )}
              <div className="scTlsPills">
                <span className={`scMiniTag ${tls.https ? "is-ok" : "is-warn"}`}>HTTPS: {tls.https ? "Yes" : tls.https === false ? "No" : "—"}</span>
                <span className={`scMiniTag ${tls.hsts ? "is-ok" : "is-warn"}`}>HSTS: {tls.hsts ? "On" : tls.hsts === false ? "Missing" : "—"}</span>
              </div>
            </div>
          ) : (
            <EmptyChart message="Click Run Analysis to verify HTTPS & TLS certificate." />
          )}
        </section>
      </div>

      {/* Row 2: Understandable Radar + Clickable Legend + Category Comparison */}
      <div className="scHeroChartsRow">
        <section className="tbCard tint-violet scChartCard">
          <ChartHead
            title="Security Category Radar"
            subtitle="Coverage across security areas (click any area to filter its findings)"
            infoText="Displays what percentage of each security area has verified data (0% to 100%). Wider coverage means more checks have real results; 0% means untested, not necessarily vulnerable."
            badge={`${charts.radar.length} areas`}
          />
          <div className="scRadarLayout">
            <div className="scRadarPlot">
              <ResponsiveContainer width="100%" height={250}>
                <RadarChart data={charts.radar} outerRadius="72%">
                  <PolarGrid stroke="rgba(148,163,184,0.22)" />
                  <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10.5, fill: "var(--ink)", fontWeight: 500 }} />
                  <PolarRadiusAxis angle={90} domain={[0, 100]} tickCount={3} tick={{ fontSize: 9.5, fill: "var(--dim)" }} tickFormatter={(v) => `${v}%`} />
                  <Tooltip content={<RadarTip />} />
                  <Radar
                    dataKey="coverage"
                    stroke="#f97316"
                    strokeWidth={2}
                    fill="#f97316"
                    fillOpacity={0.28}
                    dot={{ r: 3.5, fill: "#fb923c", stroke: "#0f172a", strokeWidth: 1 }}
                    activeDot={{ r: 5.5, fill: "#ffffff", stroke: "#f97316", strokeWidth: 2 }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="scRadarLegend">
              {dashboard.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="scRadarLegItem"
                  onClick={() => onFilter?.({ category: cat.id })}
                >
                  <span className="scTipDot" style={{ background: TONE_DOT[cat.statusMeta?.tone] || "#64748b" }} />
                  <span className="scRadarLegName">{cat.letter}. {cat.shortTitle}</span>
                  <span className="scRadarLegPct mono">{cat.coveragePct}%</span>
                  <span className="scRadarLegBar">
                    <i style={{ width: `${Math.max(cat.coveragePct, 2)}%`, background: TONE_DOT[cat.statusMeta?.tone] || "#64748b" }} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Category Comparison Bar Chart */}
        <section className="tbCard tint-blue scChartCard">
          <ChartHead
            title="Category Comparison"
            subtitle="Passed vs issues vs pending per category"
            infoText="Stacked comparison of all 8 security categories (A–H). Click any bar to filter findings in that category."
          />
          <div className="scPlot">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={charts.categoryComparison}
                margin={{ top: 8, right: 6, left: -22, bottom: 18 }}
                onClick={(e) => {
                  const id = e?.activePayload?.[0]?.payload?.id;
                  if (id) onFilter?.({ category: id });
                }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 9.5, fill: "var(--ink)" }} angle={-18} textAnchor="end" interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="passed" name="Passed" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} style={{ cursor: "pointer" }} />
                <Bar dataKey="issues" name="Issues" stackId="a" fill="#f59e0b" style={{ cursor: "pointer" }} />
                <Bar dataKey="pending" name="Pending" stackId="a" fill="#64748b" radius={[4, 4, 0, 0]} style={{ cursor: "pointer" }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 3: Source Indexing + Passed vs Issues + API Security + Historical Trend */}
      <div className="scChartsGrid">
        {/* Source Indexing */}
        <section className="tbCard tint-copper scChartCard">
          <ChartHead
            title="Source Indexing"
            subtitle={srcIdx.loaded ? `${srcIdx.filesRead}${srcIdx.filesEligible ? `/${srcIdx.filesEligible}` : ""} files scanned` : "Repository scan overview"}
            infoText="Summary of scanned source files, discovered routes, middleware, packages, and flagged code patterns in your project."
            badge={srcIdx.framework || "—"}
          />
          {srcIdx.loaded ? (
            <div className="scPlot">
              <ResponsiveContainer width="100%" height={165}>
                <BarChart data={srcChartData} layout="vertical" margin={{ top: 4, right: 14, left: 6, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line)" horizontal={false} strokeDasharray="3 4" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                  <YAxis type="category" dataKey="name" width={68} tick={{ fontSize: 10.5, fill: "var(--ink)" }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="value" radius={[0, 5, 5, 0]} barSize={15} onClick={() => onFilter?.({ category: "source-code" })} style={{ cursor: "pointer" }}>
                    {srcChartData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart message="Connect a repository or upload a folder to view code indexing." />
          )}
        </section>

        {/* Passed vs Issues */}
        <section className="tbCard tint-green scChartCard">
          <ChartHead
            title="Passed vs Issues"
            subtitle="Click a bar to filter by status"
            infoText="Clear breakdown of every check outcome across the dashboard. Confirmed vulnerabilities, hardening upgrades, and untested checks remain strictly separated."
          />
          <div className="scPlot">
            <ResponsiveContainer width="100%" height={165}>
              <BarChart
                data={charts.passedVsIssues}
                margin={{ top: 8, right: 6, left: -24, bottom: 0 }}
                onClick={(e) => {
                  const status = e?.activePayload?.[0]?.payload?.status;
                  if (status) onFilter?.({ status });
                }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 9.5, fill: "var(--ink)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[5, 5, 0, 0]} barSize={24} style={{ cursor: "pointer" }}>
                  {charts.passedVsIssues.map((d) => <Cell key={d.name} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* API Security Distribution */}
        <section className="tbCard tint-cyan scChartCard">
          <ChartHead
            title="API Security"
            subtitle={`${dashboard.apiInventory.length} route(s) mapped`}
            infoText="Endpoint protection summary across discovered routes. 'Guarded' means auth & validation patterns were detected. 'Observed OK' only confirms an HTTP response — not full authorization security."
          />
          {charts.apiDistribution.length ? (
            <div className="scPlot">
              <ResponsiveContainer width="100%" height={165}>
                <BarChart data={charts.apiDistribution} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="name" tick={{ fontSize: 9.5, fill: "var(--ink)" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="value" radius={[5, 5, 0, 0]} barSize={24} onClick={() => onFilter?.({ category: "api-security" })} style={{ cursor: "pointer" }}>
                    {charts.apiDistribution.map((d) => <Cell key={d.name} fill={d.color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart message="Load source code or test API endpoints to chart API protection." />
          )}
        </section>

        {/* Historical Security Trend */}
        <section className="tbCard tint-red scChartCard">
          <ChartHead
            title="Historical Trends"
            subtitle="Saved snapshots only"
            infoText="Shows real progress across snapshots you saved with Save Snapshot. Tracks coverage %, passed checks, and open issues over time."
          />
          {trendData.length >= 2 ? (
            <div className="scPlot">
              <ResponsiveContainer width="100%" height={165}>
                <LineChart data={trendData} margin={{ top: 8, right: 10, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="label" tick={{ fontSize: 9.5, fill: "var(--ink)" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="coverage" name="Coverage %" stroke="#22c55e" strokeWidth={2.2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="passed" name="Passed" stroke="#3b82f6" strokeWidth={2} dot={{ r: 2.5 }} />
                  <Line type="monotone" dataKey="issues" name="Issues" stroke="#f59e0b" strokeWidth={2} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart message="Save at least 2 snapshots to see security trends over time." />
          )}
        </section>
      </div>

      {/* Conditional: Dependency Risk Chart (shown only when real audit JSON is uploaded) */}
      {charts.depRisk && (
        <section className="tbCard tint-red scChartCard">
          <ChartHead
            title="Dependency Risk Distribution"
            subtitle="From your uploaded dependency audit report"
            infoText="Breakdown of known vulnerabilities in your project's dependencies by severity level."
          />
          <div className="scPlot">
            <ResponsiveContainer width="100%" height={165}>
              <BarChart data={charts.depRisk} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--ink)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={36} onClick={() => onFilter?.({ category: "dependencies" })} style={{ cursor: "pointer" }}>
                  {charts.depRisk.map((d) => <Cell key={d.name} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
