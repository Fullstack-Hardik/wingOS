"use client";
import { useMemo, useState } from "react";
import * as d3 from "d3";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { StatusDistributionChart } from "./AnalyticsCharts";

export function ChartCard({
  title,
  unit,
  source,
  period = "Current session",
  updatedAt = null,
  explanation,
  finding,
  action,
  children,
}) {
  return (
    <section className="surface pad flow chartCard">
      <div className="row spread wrap gap">
        <div>
          <h3>{title}</h3>
          <p className="mono dim" style={{ fontSize: 11 }}>
            Source: {source} · Period: {period}
            {unit ? ` · Unit: ${unit}` : ""}
            {updatedAt ? ` · Updated: ${new Date(updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </div>
      </div>
      {children}
      {(explanation || finding || action) && (
        <div className="chartMetaGrid">
          {explanation && <div><span>Metric details</span><p>{explanation}</p></div>}
          {finding && <div><span>Key finding</span><p>{finding}</p></div>}
          {action && <div><span>Recommended action</span><p className="orange">{action}</p></div>}
        </div>
      )}
    </section>
  );
}

const NET_FILTERS = ["All", "Fetch/XHR", "Document", "CSS", "JavaScript", "Images", "Fonts", "Media", "WebSocket"];

export function CdpNetworkWaterfall({ requests = [], onSelectRequest = null }) {
  const [filter, setFilter] = useState("All");
  const [query,setQuery] = useState(""); const [invert,setInvert] = useState(false);
  const filtered = useMemo(
    () =>
      requests.filter(r => (filter === "All" || r.resourceType === filter) && (invert ? !(r.url || "").toLowerCase().includes(query.toLowerCase()) : (r.url || "").toLowerCase().includes(query.toLowerCase()))).slice(0, 60),
    [requests, filter, query, invert],
  );

  if (!requests.length) {
    return (
      <div className="chartEmpty">
        No browser network activity captured yet. Run Website Inspector (Playwright + CDP) to record real DNS, Connect, SSL, TTFB, and Download timings.
      </div>
    );
  }

  const maxMs = Math.max(
    100,
    d3.max(filtered, (r) => (r.startOffsetMs || 0) + (r.durationMs || 20)) || 100,
  );
  const width = 820;
  const labelW = 270;
  const rowH = 26;
  const topPad = 26;
  const height = topPad + Math.max(1, filtered.length) * rowH + 16;
  const x = d3.scaleLinear().domain([0, maxMs]).range([labelW, width - 20]);
  const ticks = x.ticks(5);

  return (
    <div className="flow">
      <div className="row gap wrap">
        {NET_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={"pillBtn " + (filter === f ? "active" : "")}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="devToolbar"><input placeholder="Filter URLs" value={query} onChange={e=>setQuery(e.target.value)}/><label><input type="checkbox" checked={invert} onChange={e=>setInvert(e.target.checked)}/> Invert</label><small>{filtered.length} shown</small></div>
      <div className="wfLegend mono">
        <span><i style={{ background: "#a78bfa" }} /> DNS</span>
        <span><i style={{ background: "#fbbf24" }} /> Connect</span>
        <span><i style={{ background: "#f472b6" }} /> SSL</span>
        <span><i style={{ background: "#34d399" }} /> TTFB</span>
        <span><i style={{ background: "#60a5fa" }} /> Download</span>
        <span><i style={{ background: "#ef4444" }} /> Failed / 4xx+</span>
      </div>

      <div className="d3Wrap">
        <svg viewBox={`0 0 ${width} ${height}`} className="d3Svg" role="img" aria-label="Chrome DevTools style network waterfall">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} y1={18} x2={x(t)} y2={height - 8} className="d3Grid" />
              <text x={x(t)} y={12} textAnchor="middle" className="d3AxisText">{Math.round(t)}ms</text>
            </g>
          ))}
          {filtered.map((r, i) => {
            const y = topPad + i * rowH;
            const t = r.timings || {};
            const start = r.startOffsetMs || 0;
            const totalDur = Math.max(8, r.durationMs || 8);
            const shortUrl = (r.url || "").replace(/^https?:\/\/[^/]+/, "") || "/";
            const label = shortUrl.length > 34 ? "…" + shortUrl.slice(-33) : shortUrl;
            const dnsEnd = start + (t.dnsMs || 0);
            const connEnd = dnsEnd + (t.connectMs || 0);
            const ttfbEnd = connEnd + (t.ttfbMs || 0);
            const isFail = r.failed || r.status >= 400;
            return (
              <g
                key={r.id || i}
                className="d3Row"
                style={{ cursor: onSelectRequest ? "pointer" : "default" }}
                onClick={() => onSelectRequest?.(r)}
              >
                <rect x={0} y={y} width={width} height={rowH - 2} fill="transparent" />
                <text x={6} y={y + 16} className="d3Label">
                  {r.status || "ERR"} {label}
                </text>
                {isFail ? (
                  <rect x={x(start)} y={y + 5} width={Math.max(5, x(start + totalDur) - x(start))} height={13} rx={3} fill="#ef4444" />
                ) : (
                  <>
                    {(t.dnsMs || 0) > 0 && <rect x={x(start)} y={y + 5} width={Math.max(2, x(dnsEnd) - x(start))} height={13} fill="#a78bfa" />}
                    {(t.connectMs || 0) > 0 && <rect x={x(dnsEnd)} y={y + 5} width={Math.max(2, x(connEnd) - x(dnsEnd))} height={13} fill="#fbbf24" />}
                    {(t.ttfbMs || 0) > 0 && <rect x={x(connEnd)} y={y + 5} width={Math.max(3, x(ttfbEnd) - x(connEnd))} height={13} fill="#34d399" />}
                    <rect
                      x={x(ttfbEnd > start ? ttfbEnd : start)}
                      y={y + 5}
                      width={Math.max(3, x(start + totalDur) - x(ttfbEnd > start ? ttfbEnd : start))}
                      height={13}
                      rx={2}
                      fill="#60a5fa"
                    />
                  </>
                )}
                <text x={Math.min(width - 42, x(start + totalDur) + 5)} y={y + 15} className="d3Value">
                  {r.durationMs == null ? "—" : `${r.durationMs}ms`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function ResourceSizeChart({ requests = [] }) {
  const data = useMemo(() => {
    const map = {};
    for (const r of requests) {
      const k = r.resourceType || "Other";
      map[k] = (map[k] || 0) + (r.transferSize || 0);
    }
    return Object.entries(map)
      .map(([name, bytes]) => ({ name, kb: Math.round((bytes / 1024) * 10) / 10 }))
      .sort((a, b) => b.kb - a.kb);
  }, [requests]);

  if (!data.length) return <div className="chartEmpty">No transfer size data collected yet.</div>;

  return (
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
          <XAxis dataKey="name" tick={{ fill: "var(--dim)", fontSize: 11 }} />
          <YAxis unit=" KB" tick={{ fill: "var(--dim)", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", color: "var(--ink)" }} />
          <Bar dataKey="kb" name="Transfer Size (KB)" fill="#f08c5e" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function JsExecutionTimeline({ longTasks = [] }) {
  if (!longTasks.length) {
    return (
      <div className="chartEmpty">
        No main-thread long tasks (&gt;50ms) recorded in this inspection (either clean main thread or Inspector not yet executed).
      </div>
    );
  }
  const maxEnd = Math.max(100, d3.max(longTasks, (t) => t.startTime + t.duration) || 100);
  const width = 760;
  const x = d3.scaleLinear().domain([0, maxEnd]).range([10, width - 20]);
  return (
    <div className="d3Wrap">
      <svg viewBox={`0 0 ${width} 86`} className="d3Svg" role="img" aria-label="JavaScript long task execution timeline">
        <line x1={10} y1={42} x2={width - 20} y2={42} className="d3Grid" />
        {longTasks.map((t, i) => (
          <g key={i}>
            <rect
              x={x(t.startTime)}
              y={22}
              width={Math.max(4, x(t.startTime + t.duration) - x(t.startTime))}
              height={32}
              rx={4}
              fill={t.duration >= 150 ? "#ef4444" : "#f59e0b"}
            >
              <title>{`Long task @ ${t.startTime}ms · ${t.duration}ms`}</title>
            </rect>
            <text x={x(t.startTime)} y={72} className="d3AxisText">
              {t.duration}ms
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function PageLoadingTimeline({ perf }) {
  if (!perf || (perf.ttfbMs == null && perf.fcpMs == null && perf.lcpMs == null)) {
    return <div className="chartEmpty">Run Website Inspector to chart real TTFB, FCP, LCP, DOMContentLoaded, and Load milestones.</div>;
  }
  const milestones = [
    ["TTFB", perf.ttfbMs, "#34d399"],
    ["FCP", perf.fcpMs, "#60a5fa"],
    ["LCP", perf.lcpMs, "#f08c5e"],
    ["DOM Ready", perf.domContentLoadedMs, "#a78bfa"],
    ["Load Event", perf.loadEventMs, "#fbbf24"],
  ].filter(([, v]) => typeof v === "number" && v >= 0);
  const maxVal = Math.max(100, d3.max(milestones, (m) => m[1]) || 100);
  const x = d3.scaleLinear().domain([0, maxVal]).range([100, 720]);
  return (
    <div className="d3Wrap">
      <svg viewBox={`0 0 760 ${milestones.length * 32 + 24}`} className="d3Svg" role="img" aria-label="Page loading milestone timeline">
        {milestones.map(([label, val, color], i) => {
          const y = 16 + i * 32;
          return (
            <g key={label}>
              <text x={6} y={y + 15} className="d3Label">{label}</text>
              <rect x={100} y={y + 4} width={Math.max(4, x(val) - 100)} height={16} rx={4} fill={color} />
              <text x={Math.min(726, x(val) + 6)} y={y + 16} className="d3Value">{val} ms</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function MonitorHistoryCharts({ samples = [] }) {
  const ordered = useMemo(
    () =>
      samples
        .slice()
        .reverse()
        .map((s) => ({
          time: new Date(s.created).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          status: s.httpStatus ?? 0,
          ok: s.httpStatus >= 200 && s.httpStatus < 400 ? 1 : 0,
          ttfbMs: ["http-audit", "availability-check", "deep-inspector", "full-audit"].includes(s.source) ? s.ttfbMs : null,
          lcpMs: s.lcpMs ?? null,
          errors: s.source === "deep-inspector" ? s.errorCount ?? 0 : 0,
        })),
    [samples],
  );

  if (!ordered.length) {
    return (
      <div className="chartEmpty">
        No historical monitoring data recorded yet. Click <strong>Check Now</strong> or connect your SDK to populate live uptime &amp; latency charts.
      </div>
    );
  }

  const okCount = ordered.filter((d) => d.ok).length;
  const ttfbVals = ordered.map((d) => d.ttfbMs).filter((v) => typeof v === "number" && v >= 0);
  const avgTtfb = ttfbVals.length ? Math.round(ttfbVals.reduce((a, b) => a + b, 0) / ttfbVals.length) : null;
  const maxTtfb = ttfbVals.length ? Math.max(...ttfbVals) : null;

  return (
    <div className="sdkChartsWrap">
      <div className="sdkPulseCard">
        <div className="sdkPulseHead">
          <div>
            <h4>Heartbeat Pulse</h4>
            <p>Each bar represents one recorded availability sample ({okCount}/{ordered.length} healthy).</p>
          </div>
          <span className="sdkPulseMeta">
            {avgTtfb != null ? `Avg ${avgTtfb} ms` : "Latency pending"}
            {maxTtfb != null ? ` · Peak ${maxTtfb} ms` : ""}
          </span>
        </div>
        <div className="sdkPulseStrip" role="img" aria-label="Availability pulse strip">
          {ordered.slice(-48).map((d, i) => (
            <span
              key={i}
              className={`sdkPulseBar ${d.ok ? "is-ok" : "is-fail"}`}
              title={`${d.time} · HTTP ${d.status || "err"}${d.ttfbMs != null ? ` · ${d.ttfbMs} ms` : ""}`}
            />
          ))}
        </div>
      </div>

      <div className="twoColCharts">
        <div className="sdkChartCard">
          <div className="sdkChartHead">
            <h4>Response Latency (ms)</h4>
            <span className="tbBadge">TTFB &amp; LCP</span>
          </div>
          <div style={{ width: "100%", height: 210 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ordered} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="sdkTtfbGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="sdkLcpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#60a5fa" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="time" tick={{ fill: "var(--muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis unit="ms" tick={{ fill: "var(--muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: "var(--sidebar)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} />
                <Area type="monotone" dataKey="ttfbMs" name="TTFB" stroke="#f97316" strokeWidth={2} fill="url(#sdkTtfbGrad)" connectNulls />
                <Area type="monotone" dataKey="lcpMs" name="LCP" stroke="#60a5fa" strokeWidth={1.6} fill="url(#sdkLcpGrad)" connectNulls />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="sdkChartCard">
          <div className="sdkChartHead">
            <h4>Status &amp; Error Events</h4>
            <span className="tbBadge">Check outcomes</span>
          </div>
          <div style={{ width: "100%", height: 210 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ordered.slice(-24)} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="time" tick={{ fill: "var(--muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: "var(--sidebar)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="ok" name="Healthy (1 = ok)" fill="#22c55e" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="errors" name="Console errors" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoadTestChart({ result }) {
  if (!result?.samples?.length) return null;
  return (
    <div style={{ width: "100%", height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={result.samples}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
          <XAxis dataKey="n" tick={{ fill: "var(--dim)", fontSize: 11 }} />
          <YAxis unit=" ms" tick={{ fill: "var(--dim)", fontSize: 11 }} />
          <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", color: "var(--ink)" }} />
          <Bar dataKey="ms" name="Response Time (ms)" fill="#f08c5e" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export { StatusDistributionChart };
