"use client";
import { useRef, useState } from "react";

// Illustrative 24h solar-curve telemetry preview with a draggable time crosshair.
// Styled natively with WingOS dark/copper tokens (no external license-gated registry required).
const SAMPLES = [
  { t: "00:00", ms: 210, ok: "99.9%" },
  { t: "02:00", ms: 185, ok: "100%" },
  { t: "04:00", ms: 170, ok: "100%" },
  { t: "06:00", ms: 195, ok: "100%" },
  { t: "08:00", ms: 248, ok: "99.8%" },
  { t: "10:00", ms: 312, ok: "99.7%" },
  { t: "12:00", ms: 356, ok: "99.9%" },
  { t: "14:00", ms: 328, ok: "100%" },
  { t: "16:00", ms: 294, ok: "99.9%" },
  { t: "18:00", ms: 278, ok: "99.8%" },
  { t: "20:00", ms: 242, ok: "100%" },
  { t: "22:00", ms: 220, ok: "100%" },
  { t: "24:00", ms: 205, ok: "100%" },
];

const W = 960;
const H = 200;
const PAD_X = 24;
const PAD_TOP = 26;
const PAD_BOTTOM = 28;
const MAX_MS = 420;

export default function HeroSolarChart() {
  const svgRef = useRef(null);
  const [idx, setIdx] = useState(6);
  const [dragging, setDragging] = useState(false);

  const pts = SAMPLES.map((s, i) => {
    const x = PAD_X + (i / (SAMPLES.length - 1)) * (W - PAD_X * 2);
    const y = PAD_TOP + (1 - s.ms / MAX_MS) * (H - PAD_TOP - PAD_BOTTOM);
    return { ...s, x, y };
  });

  const linePath = pts
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = pts[i - 1];
      const cx = (prev.x + p.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${H - PAD_BOTTOM} L ${pts[0].x} ${H - PAD_BOTTOM} Z`;
  const active = pts[idx] || pts[0];

  const updateFromClientX = (clientX) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setIdx(Math.round(ratio * (pts.length - 1)));
  };

  return (
    <div className="heroSolarWrap" aria-label="Interactive latency preview curve">
      <div className="heroSolarMeta">
        <span className="heroSolarTag">Sample preview · drag crosshair</span>
        <div className="heroSolarStats">
          <span>
            <small>Time</small> <strong>{active.t}</strong>
          </span>
          <span>
            <small>Latency</small> <strong>{active.ms} ms</strong>
          </span>
          <span>
            <small>Uptime</small> <strong className="green">{active.ok}</strong>
          </span>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className={`heroSolarSvg ${dragging ? "is-dragging" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label="Inspect sample time"
        aria-valuemin={0}
        aria-valuemax={SAMPLES.length - 1}
        aria-valuenow={idx}
        aria-valuetext={`${active.t} — ${active.ms} ms`}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging || e.buttons === 1) updateFromClientX(e.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setIdx((v) => Math.max(0, v - 1));
          if (e.key === "ArrowRight") setIdx((v) => Math.min(SAMPLES.length - 1, v + 1));
        }}
      >
        <defs>
          <linearGradient id="heroSolarFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb923c" stopOpacity="0.42" />
            <stop offset="65%" stopColor="#ea580c" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="heroSolarStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="50%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((f) => {
          const gy = PAD_TOP + f * (H - PAD_TOP - PAD_BOTTOM);
          return (
            <line
              key={f}
              x1={PAD_X}
              x2={W - PAD_X}
              y1={gy}
              y2={gy}
              className="heroSolarGrid"
            />
          );
        })}

        <path d={areaPath} fill="url(#heroSolarFill)" />
        <path d={linePath} fill="none" stroke="url(#heroSolarStroke)" strokeWidth="2.5" strokeLinecap="round" />

        {/* Draggable crosshair */}
        <line
          x1={active.x}
          x2={active.x}
          y1={PAD_TOP - 8}
          y2={H - PAD_BOTTOM}
          className="heroSolarCrosshair"
        />
        <circle cx={active.x} cy={active.y} r="10" fill="rgba(251, 146, 60, 0.2)" />
        <circle cx={active.x} cy={active.y} r="4.5" fill="#fb923c" stroke="#18181b" strokeWidth="2" />

        {pts
          .filter((_, i) => i % 2 === 0)
          .map((p) => (
            <text key={p.t} x={p.x} y={H - 8} textAnchor="middle" className="heroSolarAxis">
              {p.t}
            </text>
          ))}
      </svg>
    </div>
  );
}
