"use client";
import { useMemo, useState } from "react";
import * as d3 from "d3";

function statusColor(status) {
  if (!status) return "#f08c5e";
  if (status >= 500) return "#ef4444";
  if (status >= 400) return "#f59e0b";
  if (status >= 300) return "#60a5fa";
  return "#34d399";
}

export function NetworkWaterfall({ network = [] }) {
  const [hovered, setHovered] = useState(null);
  const rows = useMemo(() => {
    let cursor = 0;
    return network.slice(-30).map((r, i) => {
      const dur = typeof r.ms === "number" && r.ms >= 0 ? r.ms : 10;
      const start = cursor;
      cursor += Math.max(8, Math.round(dur * 0.25));
      return {
        index: i,
        method: r.method || "GET",
        path: r.path || "/",
        status: r.status,
        ms: r.ms,
        source: r.source || "Request",
        start,
        dur,
      };
    });
  }, [network]);

  if (!rows.length) {
    return (
      <div className="chartEmpty">
        No requests captured yet. Run Analyze URL, test an API endpoint, or import a HAR file to render the D3 waterfall.
      </div>
    );
  }

  const maxTime = Math.max(100, d3.max(rows, (d) => d.start + d.dur) || 100);
  const width = 760;
  const labelW = 240;
  const rowH = 26;
  const padTop = 26;
  const height = padTop + rows.length * rowH + 16;
  const xScale = d3.scaleLinear().domain([0, maxTime]).range([labelW, width - 24]);
  const ticks = xScale.ticks(5);

  return (
    <div className="d3Wrap">
      {hovered && (
        <div className="d3Tip mono">
          <span>{hovered.method} {hovered.path}</span>
          <span>Status: {hovered.status || "Unreadable"}</span>
          <span>Duration: {hovered.ms == null ? "—" : `${hovered.ms} ms`}</span>
          <span>Source: {hovered.source}</span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="d3Svg"
        role="img"
        aria-label="Network request waterfall visualization"
      >
        {ticks.map((t) => {
          const x = xScale(t);
          return (
            <g key={t}>
              <line x1={x} y1={18} x2={x} y2={height - 8} className="d3Grid" />
              <text x={x} y={13} textAnchor="middle" className="d3AxisText">
                {Math.round(t)}ms
              </text>
            </g>
          );
        })}

        {rows.map((r, idx) => {
          const y = padTop + idx * rowH;
          const x1 = xScale(r.start);
          const barW = Math.max(4, xScale(r.start + r.dur) - x1);
          const shortPath = r.path.length > 30 ? "…" + r.path.slice(-29) : r.path;
          return (
            <g
              key={idx}
              className="d3Row"
              onMouseEnter={() => setHovered(r)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect x={0} y={y} width={width} height={rowH - 2} fill="transparent" />
              <text x={8} y={y + 16} className="d3Label">
                {r.method} {shortPath}
              </text>
              <rect
                x={x1}
                y={y + 5}
                width={barW}
                height={14}
                rx={3}
                fill={statusColor(r.status)}
              />
              <text x={Math.min(width - 42, x1 + barW + 6)} y={y + 15} className="d3Value">
                {r.ms == null ? "—" : `${r.ms}ms`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ResourceExecutionTimeline({ page }) {
  if (!page) {
    return (
      <div className="chartEmpty">
        Run Analyze URL to observe real server response (TTFB), download duration, and external script/stylesheet hints.
      </div>
    );
  }

  const ttfb = page.ttfbMs ?? page.ms ?? 0;
  const download = page.downloadMs ?? 0;
  const total = Math.max(1, ttfb + download);
  const x = d3.scaleLinear().domain([0, total]).range([0, 620]);

  const scripts = page.html?.externalScripts || [];
  const styles = page.html?.stylesheets || [];

  return (
    <div className="flow">
      <div className="d3Wrap">
        <svg viewBox="0 0 660 88" className="d3Svg" role="img" aria-label="Observable HTTP timing phases">
          <text x={0} y={14} className="d3AxisText">
            Observed Document Timing (0 ms → {total} ms)
          </text>
          <rect x={0} y={24} width={Math.max(4, x(ttfb))} height={22} rx={4} fill="#f08c5e" />
          <rect
            x={Math.max(4, x(ttfb))}
            y={24}
            width={Math.max(2, x(download))}
            height={22}
            rx={4}
            fill="#60a5fa"
          />
          <text x={0} y={66} className="d3Label">
            TTFB (Headers): {ttfb} ms · Body Download: {download} ms · Size: {page.bytes ? `${(page.bytes / 1024).toFixed(1)} KB` : "0 KB"}
          </text>
        </svg>
      </div>

      <div className="twoColForm">
        <div className="kvGrid mono">
          <div>
            <span>External Scripts Observed</span>
            <strong>{scripts.length} script(s)</strong>
          </div>
          <div>
            <span>Render-Blocking (no async/defer)</span>
            <strong>{scripts.filter((s) => !s.defer && !s.async && s.type !== "module").length}</strong>
          </div>
          <div>
            <span>Stylesheets Observed</span>
            <strong>{styles.length} stylesheet(s)</strong>
          </div>
        </div>
        <div className="hint" style={{ marginTop: 0 }}>
          <strong>Observability scope:</strong> Server HTML timing and script attributes are
          confirmed directly. Client-side JS execution flamegraphs and main-thread long tasks
          require DevTools traces or an attached browser session (unavailable from static fetch).
        </div>
      </div>
    </div>
  );
}
