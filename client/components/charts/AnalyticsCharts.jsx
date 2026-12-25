"use client";
import { useMemo } from "react";
import EChartBox from "./EChartBox";
import { computeStatusDistribution } from "../../lib/outcomes.mjs";

export function StatusDistributionChart({ network = [], onFilterClass = null }) {
  const buckets = useMemo(() => computeStatusDistribution(network), [network]);
  const total = network.length;

  const option = useMemo(() => {
    const palette = {
      "2xx": "#34d399",
      "3xx": "#60a5fa",
      "4xx": "#f59e0b",
      "5xx": "#ef4444",
      Unreadable: "#f08c5e",
    };
    const data = Object.entries(buckets)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({
        name,
        value,
        itemStyle: { color: palette[name] },
      }));
    return {
      tooltip: {
        trigger: "item",
        formatter: "{b}: {c} requests ({d}%)",
      },
      legend: {
        bottom: 0,
        textStyle: { fontSize: 11 },
      },
      series: [
        {
          name: "HTTP Status",
          type: "pie",
          radius: ["46%", "72%"],
          center: ["50%", "44%"],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderWidth: 2, borderColor: "transparent" },
          label: { show: false },
          data,
        },
      ],
    };
  }, [buckets]);

  if (!total) {
    return (
      <div className="chartEmpty">
        No HTTP responses recorded yet. Analyze a URL, send a request, or import a HAR file.
      </div>
    );
  }

  return (
    <EChartBox
      option={option}
      height={240}
      ariaLabel="HTTP status code distribution"
      onElementClick={
        onFilterClass ? (params) => onFilterClass(params.name) : null
      }
    />
  );
}

export function LatencyTimelineChart({ network = [] }) {
  const points = useMemo(
    () =>
      network
        .slice(-60)
        .filter((r) => typeof r.ms === "number" && r.ms >= 0)
        .map((r, i) => ({
          idx: i + 1,
          label: `${r.method} ${r.path}`,
          ms: r.ms,
          status: r.status,
        })),
    [network],
  );

  const option = useMemo(() => {
    const sorted = [...points].map((p) => p.ms).sort((a, b) => a - b);
    const p95 = sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
      : 0;
    return {
      grid: { left: 46, right: 18, top: 24, bottom: 28 },
      tooltip: {
        trigger: "axis",
        formatter: (items) => {
          const item = items?.[0];
          if (!item) return "";
          const p = points[item.dataIndex];
          return `<b>${p.label}</b><br/>Latency: ${p.ms} ms · Status: ${p.status || "Unreadable"}`;
        },
      },
      xAxis: {
        type: "category",
        data: points.map((p) => `#${p.idx}`),
      },
      yAxis: {
        type: "value",
        name: "ms",
      },
      series: [
        {
          name: "Latency",
          type: "line",
          smooth: 0.25,
          symbolSize: 7,
          data: points.map((p) => ({
            value: p.ms,
            itemStyle: {
              color:
                !p.status || p.status >= 500
                  ? "#ef4444"
                  : p.ms >= 1000
                    ? "#f59e0b"
                    : "#f08c5e",
            },
          })),
          lineStyle: { color: "#f08c5e", width: 2 },
          areaStyle: {
            color: "rgba(240, 140, 94, 0.14)",
          },
          markLine: p95
            ? {
                silent: true,
                symbol: "none",
                lineStyle: { color: "#60a5fa", type: "dashed" },
                label: { formatter: `p95: ${p95} ms`, color: "#60a5fa", fontSize: 11 },
                data: [{ yAxis: p95 }],
              }
            : undefined,
        },
      ],
    };
  }, [points]);

  if (!points.length) {
    return (
      <div className="chartEmpty">
        No timed requests recorded yet. Send API calls or analyze a URL to plot latency.
      </div>
    );
  }

  return (
    <EChartBox
      option={option}
      height={240}
      ariaLabel="API response time chart"
    />
  );
}

export function AuditScoresChart({ audits }) {
  const entries = useMemo(() => {
    const list = [];
    if (audits?.performance) list.push({ name: "Performance (Observed)", value: audits.performance.score });
    if (audits?.security) list.push({ name: "Security Headers", value: audits.security.score });
    if (audits?.seo) list.push({ name: "SEO Markup", value: audits.seo.score });
    return list;
  }, [audits]);

  const option = useMemo(
    () => ({
      grid: { left: 148, right: 28, top: 14, bottom: 24 },
      tooltip: { trigger: "axis", formatter: "{b}: {c}/100" },
      xAxis: { type: "value", min: 0, max: 100 },
      yAxis: { type: "category", data: entries.map((e) => e.name) },
      series: [
        {
          type: "bar",
          barWidth: 18,
          data: entries.map((e) => ({
            value: e.value,
            itemStyle: {
              borderRadius: [0, 6, 6, 0],
              color: e.value >= 85 ? "#34d399" : e.value >= 60 ? "#f59e0b" : "#ef4444",
            },
          })),
          label: { show: true, position: "right", formatter: "{c}%" },
        },
      ],
    }),
    [entries],
  );

  if (!entries.length) {
    return (
      <div className="chartEmpty">
        Run Analyze URL to compute real SEO, Security Header, and Performance scores.
      </div>
    );
  }

  return (
    <EChartBox
      option={option}
      height={180}
      ariaLabel="Observed SEO, Security, and Performance scores"
    />
  );
}

export function SeverityChart({ findings = [] }) {
  const counts = useMemo(() => {
    const map = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const f of findings) {
      if (f.severity in map) map[f.severity]++;
    }
    return map;
  }, [findings]);

  const option = useMemo(() => {
    const colors = {
      critical: "#dc2626",
      high: "#ef4444",
      medium: "#f59e0b",
      low: "#60a5fa",
      info: "#94a3b8",
    };
    const keys = Object.keys(counts);
    return {
      grid: { left: 40, right: 16, top: 18, bottom: 26 },
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: keys.map((k) => k.toUpperCase()) },
      yAxis: { type: "value", minInterval: 1 },
      series: [
        {
          type: "bar",
          barWidth: 26,
          data: keys.map((k) => ({
            value: counts[k],
            itemStyle: { color: colors[k], borderRadius: [5, 5, 0, 0] },
          })),
        },
      ],
    };
  }, [counts]);

  if (!findings.length) {
    return <div className="chartEmpty">No findings categorized yet.</div>;
  }

  return (
    <EChartBox
      option={option}
      height={200}
      ariaLabel="Findings categorized by severity"
    />
  );
}
