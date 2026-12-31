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
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  LineChart,
  Line,
  Cell,
} from "recharts";
import { HalfGaugeTicks } from "./DashboardBento";

const SEV_COLORS = {
  Critical: "#ef4444",
  High: "#f97316",
  Medium: "#f59e0b",
  Low: "#60a5fa",
  Informational: "#38bdf8",
  Unassigned: "#71717a",
};

const MEAS_COLORS = {
  Measured: "#34d399",
  "Partially measured": "#60a5fa",
  "Not measured": "#52525b",
  Unavailable: "#71717a",
  "Analysis failed": "#ef4444",
  "Not applicable": "#3f3f46",
};

function EmptyChart({ message }) {
  return (
    <div className="scEmptyChart" role="status">
      <span>{message}</span>
    </div>
  );
}

export default function SecurityCharts({
  report,
  savedSecurityHistory = [],
  onSelectCategory,
}) {
  const severityData = useMemo(
    () =>
      Object.entries(report?.severityDistribution || {}).map(([name, value]) => ({
        name,
        value,
        fill: SEV_COLORS[name] || "#71717a",
      })),
    [report?.severityDistribution],
  );

  const coverageData = useMemo(
    () =>
      Object.entries(report?.measurementDistribution || {})
        .filter(([, value]) => value > 0)
        .map(([name, value]) => ({
          name: name.replace("Partially measured", "Partial").replace("Not applicable", "N/A"),
          fullName: name,
          value,
          fill: MEAS_COLORS[name] || "#71717a",
        })),
    [report?.measurementDistribution],
  );

  const defenseData = useMemo(() => {
    const d = report?.defenseCoverage || {};
    return [
      { name: "Verified", value: d.verifiedControls || 0, fill: "#34d399" },
      { name: "Missing", value: d.missingControls || 0, fill: "#f59e0b" },
      { name: "Unverified", value: d.unverifiedControls || 0, fill: "#52525b" },
    ];
  }, [report?.defenseCoverage]);

  const radarData = useMemo(() => report?.categoryRadar || [], [report?.categoryRadar]);

  const trendData = useMemo(
    () =>
      savedSecurityHistory
        .slice()
        .sort((a, b) => (a.analyzedAt || 0) - (b.analyzedAt || 0))
        .slice(-10)
        .map((snap) => ({
          label: snap.commitSha ? snap.commitSha.slice(0, 7) : new Date(snap.analyzedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          coverage: snap.summary?.evidenceCoverage ?? null,
          failed: snap.summary?.counts?.failed ?? 0,
          review: snap.summary?.counts?.warning ?? 0,
        })),
    [savedSecurityHistory],
  );

  const apiChartData = useMemo(() => {
    const rows = report?.apiInventory || [];
    const counts = { "Guarded (static)": 0, "Observed OK": 0, "Needs review": 0, Unverified: 0 };
    for (const r of rows) {
      if (r.posture === "Guarded (static)") counts["Guarded (static)"]++;
      else if (String(r.posture).startsWith("Observed OK")) counts["Observed OK"]++;
      else if (r.posture === "Needs review") counts["Needs review"]++;
      else counts.Unverified++;
    }
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({
        name,
        value,
        fill: name === "Guarded (static)" ? "#34d399" : name === "Observed OK" ? "#60a5fa" : name === "Needs review" ? "#f97316" : "#52525b",
      }));
  }, [report?.apiInventory]);

  const depRisk = useMemo(() => {
    const npm = (report?.importedReports || []).find((r) => r.kind === "npm-audit");
    const chk = (report?.checks || []).find((c) => c.id === "deps-sca-audit");
    if (!npm || !chk || chk.status === "NOT_TESTED") return null;
    const match = String(chk.evidence?.[0] || "").match(/Critical:\s*(\d+).*High:\s*(\d+).*Moderate:\s*(\d+).*Low:\s*(\d+)/i);
    if (!match) return null;
    return [
      { name: "Critical", value: Number(match[1]), fill: "#ef4444" },
      { name: "High", value: Number(match[2]), fill: "#f97316" },
      { name: "Moderate", value: Number(match[3]), fill: "#f59e0b" },
      { name: "Low", value: Number(match[4]), fill: "#60a5fa" },
    ];
  }, [report?.importedReports, report?.checks]);

  const totalChecks = report?.checks?.length || 0;
  const passRate = report?.summary?.verifiedPassRate;
  const covPct = report?.summary?.evidenceCoverage;

  return (
    <div className="scChartsGrid" aria-label="Security analytics charts">
      {/* 1. Security Posture Gauge */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Security Posture Gauge</h4>
            <p>Passed / (Passed + Failed) — not a full pentest score</p>
          </div>
          <span className="mono dim" style={{ fontSize: 11 }}>{totalChecks} checks</span>
        </div>
        <HalfGaugeTicks
          percent={passRate}
          label="Pass rate"
          sublabel={passRate != null ? `${report.summary.counts.passed}/${(report.summary.counts.passed || 0) + (report.summary.counts.failed || 0)} decided` : "Not measured"}
          warnColor="#52525b"
        />
        <small className="scFootnote">
          Evidence coverage: {covPct != null ? `${covPct}%` : "Not measured"} ({report?.summary?.verifiedApplicable || 0}/{report?.summary?.applicable || 0} applicable).
        </small>
      </section>

      {/* 2. Severity Distribution */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Severity Distribution</h4>
            <p>Normalized across {totalChecks} checks (headers ≠ critical)</p>
          </div>
        </div>
        <div className="scPlot">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={severityData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
              <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {severityData.map((d) => <Cell key={d.name} fill={d.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 3. Security Coverage Chart */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Measurement Coverage</h4>
            <p>Measured vs partial, unmeasured &amp; failed checks</p>
          </div>
        </div>
        <div className="scPlot">
          {coverageData.length ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={coverageData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {coverageData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="No checks evaluated yet." />
          )}
        </div>
      </section>

      {/* 4. Defense Coverage Chart */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Defense Control Coverage</h4>
            <p>Verified controls vs missing hardening &amp; unverified</p>
          </div>
        </div>
        <div className="scPlot">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={defenseData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
              <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {defenseData.map((d) => <Cell key={d.name} fill={d.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 5. Security Category Radar */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Security Category Radar</h4>
            <p>Measured evidence % per domain (0% = not yet measured)</p>
          </div>
        </div>
        <div className="scPlot">
          <ResponsiveContainer width="100%" height={195}>
            <RadarChart data={radarData}>
              <PolarGrid stroke="var(--line)" />
              <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9.5, fill: "var(--dim)" }} />
              <Tooltip
                contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }}
                formatter={(v, _, item) => [`${v}% (${item?.payload?.measured || 0}/${item?.payload?.total || 0})`, item?.payload?.fullTitle || "Coverage"]}
              />
              <Radar
                dataKey="coverage"
                stroke="#f97316"
                fill="#f97316"
                fillOpacity={0.22}
                onClick={(state) => {
                  if (state?.payload?.id) onSelectCategory?.(state.payload.id);
                }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 6. Findings Trend (real historical snapshots only!) */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Findings Trend</h4>
            <p>Saved Security Analysis snapshots only (no synthetic history)</p>
          </div>
        </div>
        <div className="scPlot">
          {trendData.length >= 2 ? (
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={trendData} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
                <Line type="monotone" dataKey="coverage" name="Coverage %" stroke="#34d399" strokeWidth={2} />
                <Line type="monotone" dataKey="review" name="Review items" stroke="#f59e0b" strokeWidth={2} />
                <Line type="monotone" dataKey="failed" name="Failed" stroke="#ef4444" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="Save at least 2 Security Analysis snapshots to plot real historical trends." />
          )}
        </div>
      </section>

      {/* 7. API Security Chart */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>API Security Posture</h4>
            <p>{(report?.apiInventory || []).length} discovered endpoint(s)</p>
          </div>
        </div>
        <div className="scPlot">
          {apiChartData.length ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={apiChartData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 9.5, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {apiChartData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="Load repository source or capture API traffic to chart endpoint security." />
          )}
        </div>
      </section>

      {/* 8. Dependency Risk Chart */}
      <section className="auditPanel scChartCard">
        <div className="auditPanelHead">
          <div>
            <h4>Dependency Risk (SCA)</h4>
            <p>Verified `npm audit --json` advisory breakdown</p>
          </div>
        </div>
        <div className="scPlot">
          {depRisk ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={depRisk} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {depRisk.map((d) => <Cell key={d.name} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="No npm audit JSON imported yet. Use Import Report to load verified advisories." />
          )}
        </div>
      </section>
    </div>
  );
}
