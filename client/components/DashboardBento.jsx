"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, GripVertical } from "lucide-react";

/* ------------------------------------------------------------------ *
 * Inline SVG Micro-Visualizations (Screenshot 1 editorial style)
 * Strictly driven by real passed arrays — renders quiet baseline when empty.
 * ------------------------------------------------------------------ */

export function MiniAreaSparkline({ values = [], accent = "var(--ink)" }) {
  const w = 180;
  const h = 38;
  const clean = values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
  const hasAny = clean.some((v) => v > 0);
  if (clean.length < 2 || !hasAny) {
    return (
      <svg className="edViz" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1={h - 6} x2={w} y2={h - 6} stroke="var(--line)" strokeWidth="1" strokeDasharray="3 4" />
      </svg>
    );
  }
  const max = Math.max(...clean, 1);
  const min = Math.min(...clean, 0);
  const span = Math.max(max - min, 1);
  const pts = clean.map((v, i) => {
    const x = (i / (clean.length - 1)) * (w - 8) + 2;
    const y = h - 5 - ((v - min) / span) * (h - 12);
    return [x, y];
  });
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)[0].toFixed(1)},${h - 2} L${pts[0][0].toFixed(1)},${h - 2} Z`;
  const [lx, ly] = pts.at(-1);
  return (
    <svg className="edViz" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill="currentColor" opacity="0.09" />
      <path d={line} fill="none" stroke={accent} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.7" fill={accent} />
    </svg>
  );
}

export function MiniUptimeStrip({ ticks = [] }) {
  // ticks: array of "up" | "down" | "idle"
  const slots = ticks.length ? ticks : Array(28).fill("idle");
  return (
    <div className="edTickStrip" aria-hidden="true">
      {slots.map((state, i) => (
        <i key={i} data-state={state} />
      ))}
    </div>
  );
}

export function MiniHistogram({ values = [] }) {
  const clean = values.filter((v) => Number.isFinite(Number(v)) && Number(v) >= 0);
  if (!clean.length) {
    return (
      <div className="edHist edHistEmpty" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ height: "14%" }} />
        ))}
      </div>
    );
  }
  const max = Math.max(...clean, 1);
  const peakIdx = clean.indexOf(max);
  return (
    <div className="edHist" aria-hidden="true">
      {clean.slice(-14).map((v, i, arr) => {
        const pct = Math.max(12, Math.round((v / max) * 100));
        const isPeak = i === arr.length - clean.slice(-14).length + peakIdx || v === max;
        return <i key={i} data-peak={isPeak ? "1" : "0"} style={{ height: `${pct}%` }} />;
      })}
    </div>
  );
}

export function MiniDotMatrix({ filled = 0, total = 24 }) {
  const safeTotal = Math.max(8, Math.min(total, 36));
  const safeFilled = Math.max(0, Math.min(Math.round(filled), safeTotal));
  return (
    <div className="edDotMatrix" aria-hidden="true">
      {Array.from({ length: safeTotal }, (_, i) => (
        <i key={i} data-on={i < safeFilled ? "1" : "0"} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Editorial Hairline 4-Column Stat Strip (Screenshot 1)
 * ------------------------------------------------------------------ */

export function EditorialStatStrip({ items = [] }) {
  return (
    <div className="edStrip" role="region" aria-label="Key telemetry metrics">
      {items.map((item) => {
        const Tag = item.onClick ? "button" : "div";
        return (
          <Tag
            key={item.id || item.title}
            type={item.onClick ? "button" : undefined}
            className={"edCell " + (item.onClick ? "is-link" : "")}
            onClick={item.onClick}
          >
            <div className="edValue">
              <span>{item.value}</span>
              {item.unit && <small>{item.unit}</small>}
            </div>
            <div className="edCopy">
              <strong>{item.title}</strong>
              {item.subtitle && <p>{item.subtitle}</p>}
            </div>
            <div className="edChart">{item.chart}</div>
          </Tag>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Tinted Bento KPI Cards + Tall Feature Card (Screenshot 2)
 * ------------------------------------------------------------------ */

export function TintedBentoGrid({ cards = [], feature = null }) {
  return (
    <div className={"tbGrid " + (feature ? "has-feature" : "")}>
      <div className="tbLeft">
        {cards.map((card) => {
          const Icon = card.icon;
          const Tag = card.onClick ? "button" : "div";
          return (
            <Tag
              key={card.id || card.label}
              type={card.onClick ? "button" : undefined}
              className={`tbCard tint-${card.tint || "blue"} ${card.onClick ? "is-clickable" : ""}`}
              onClick={card.onClick}
            >
              <div className="tbCardTop">
                {Icon && <Icon size={22} className="tbIcon" />}
                {card.badge && <span className="tbBadge">{card.badge}</span>}
              </div>
              <div className="tbMetric">
                {card.value}
                {card.unit && <small>{card.unit}</small>}
              </div>
              <div className="tbLabel">{card.label}</div>
              {card.hint && <div className="tbHint">{card.hint}</div>}
            </Tag>
          );
        })}
      </div>

      {feature && (
        <div className={`tbCard tbFeature tint-${feature.tint || "red"}`}>
          <div className="tbCardTop">
            {feature.icon && <feature.icon size={22} className="tbIcon" />}
            {feature.eyebrow && <span className="tbBadge">{feature.eyebrow}</span>}
          </div>
          <div className="tbMetric">{feature.value}</div>
          <div className="tbLabel">{feature.label}</div>
          {feature.description && <p className="tbFeatureDesc">{feature.description}</p>}
          {feature.actions && <div className="tbFeatureActions">{feature.actions}</div>}
          {/* Subtle rising-bars vector motif matching Screenshot 2's atmospheric bottom art */}
          <svg className="tbFeatureArt" viewBox="0 0 240 120" fill="none" aria-hidden="true">
            <path
              d="M16 118 V86 H56 V66 H98 V48 H144 V30 H192 V12"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.32"
            />
            <circle cx="56" cy="66" r="3" fill="currentColor" opacity="0.45" />
            <circle cx="98" cy="48" r="3" fill="currentColor" opacity="0.55" />
            <circle cx="144" cy="30" r="3.5" fill="currentColor" opacity="0.65" />
            <circle cx="192" cy="12" r="5" fill="currentColor" opacity="0.88" />
            <rect x="40" y="86" width="16" height="32" rx="3" fill="currentColor" opacity="0.1" />
            <rect x="82" y="68" width="16" height="50" rx="3" fill="currentColor" opacity="0.13" />
            <rect x="128" y="48" width="16" height="70" rx="3" fill="currentColor" opacity="0.16" />
            <rect x="176" y="28" width="16" height="90" rx="3" fill="currentColor" opacity="0.2" />
          </svg>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Finance Bento Widgets (adapted strictly to real WingOS telemetry)
 * ------------------------------------------------------------------ */

export function SegmentedPills({ options = [], value, onChange, ariaLabel = "Range" }) {
  return (
    <div className="fbSegmented" role="tablist" aria-label={ariaLabel} data-no-drag="true">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          className={value === opt.value ? "active" : ""}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function WidgetHeader({ title, subtitle, icon: Icon, right = null }) {
  return (
    <div className="dwgHeader">
      <div className="dwgTitleWrap">
        <div className="dwgTitleRow">
          {Icon && <Icon size={15} className="dwgHeaderIcon" />}
          <h3>{title}</h3>
        </div>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="dwgHeaderRight">
        {right}
        <span className="dwgGrip" aria-hidden="true" title="Drag to reorder">
          <GripVertical size={14} />
        </span>
      </div>
    </div>
  );
}

/** Radial half-gauge tick allocation meter inspired by Finance Bento */
export function HalfGaugeTicks({
  percent = null,
  label = "Healthy ratio",
  sublabel = "",
  color = "#34d399",
  warnColor = "#f97316",
  totalTicks = 30,
}) {
  const safePct = percent == null || !Number.isFinite(percent) ? null : Math.max(0, Math.min(100, percent));
  const filledTicks = safePct == null ? 0 : Math.round((safePct / 100) * totalTicks);
  const cx = 100;
  const cy = 92;
  const rInner = 64;
  const rOuter = 78;

  const ticks = useMemo(() => {
    return Array.from({ length: totalTicks }, (_, i) => {
      const t = i / (totalTicks - 1);
      const angle = Math.PI + t * Math.PI;
      return {
        x1: cx + Math.cos(angle) * rInner,
        y1: cy + Math.sin(angle) * rInner,
        x2: cx + Math.cos(angle) * rOuter,
        y2: cy + Math.sin(angle) * rOuter,
        active: safePct != null && i < filledTicks,
        isFail: safePct != null && i >= filledTicks,
      };
    });
  }, [totalTicks, safePct, filledTicks]);

  return (
    <div className="fbGaugeWrap">
      <svg viewBox="0 0 200 104" className="fbGaugeSvg" aria-label={`${label}: ${safePct == null ? "Not measured" : `${safePct}%`}`}>
        {ticks.map((tk, i) => (
          <line
            key={i}
            x1={tk.x1}
            y1={tk.y1}
            x2={tk.x2}
            y2={tk.y2}
            stroke={tk.active ? color : safePct != null && tk.isFail ? warnColor : "var(--line)"}
            strokeOpacity={tk.active ? 0.95 : safePct != null && tk.isFail ? 0.32 : 0.7}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        ))}
      </svg>
      <div className="fbGaugeCenter">
        <strong>{safePct == null ? "—" : `${safePct}%`}</strong>
        <small>{sublabel || label}</small>
      </div>
    </div>
  );
}

/** Smooth SVG area wave chart with hover tooltip (real daily report activity) */
export function AreaWaveChart({ points = [], accent = "var(--copper)", emptyText = "No saved snapshots in this window yet." }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 420;
  const h = 112;
  const padX = 12;
  const padY = 14;
  const hasAny = points.some((p) => (Number(p.value) || 0) > 0);
  const max = Math.max(...points.map((p) => Number(p.value) || 0), 1);

  const coords = useMemo(() => {
    if (!points.length) return [];
    return points.map((p, i) => {
      const x =
        points.length === 1
          ? w / 2
          : padX + (i / (points.length - 1)) * (w - padX * 2);
      const y = h - padY - ((Number(p.value) || 0) / max) * (h - padY * 2);
      return { ...p, x, y, value: Number(p.value) || 0 };
    });
  }, [points, max]);

  if (!points.length || !hasAny) {
    return (
      <div className="fbEmptyInline">
        <span>{emptyText}</span>
      </div>
    );
  }

  const line = coords
    .map((c, i) => `${i ? "L" : "M"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${coords.at(-1).x.toFixed(1)},${h - padY} L${coords[0].x.toFixed(1)},${h - padY} Z`;
  const active = hoverIdx != null ? coords[hoverIdx] : null;

  return (
    <div className="fbWaveWrap" data-no-drag="true">
      {active && (
        <div className="fbTooltip" style={{ left: `${(active.x / w) * 100}%` }}>
          <strong>{active.value}</strong>
          <span>{active.detail || active.label}</span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="fbWaveSvg"
        preserveAspectRatio="none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="wingWaveGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.3" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={padX} y1={padY} x2={w - padX} y2={padY} stroke="var(--line)" strokeDasharray="3 4" strokeWidth="1" />
        <line x1={padX} y1={(h - padY + padY) / 2} x2={w - padX} y2={(h - padY + padY) / 2} stroke="var(--line)" strokeDasharray="3 4" strokeWidth="1" />
        <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="var(--line)" strokeWidth="1" />
        <path d={area} fill="url(#wingWaveGrad)" />
        <path d={line} fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {active && (
          <>
            <line x1={active.x} y1={padY} x2={active.x} y2={h - padY} stroke={accent} strokeOpacity="0.4" strokeDasharray="2 3" />
            <circle cx={active.x} cy={active.y} r="4.2" fill={accent} stroke="var(--tile)" strokeWidth="2" />
          </>
        )}
        {coords.map((c, i) => (
          <rect
            key={c.detail || i}
            x={c.x - Math.max(10, (w - padX * 2) / (coords.length * 2))}
            y={0}
            width={Math.max(20, (w - padX * 2) / coords.length)}
            height={h}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
          />
        ))}
      </svg>
      <div className="fbWaveAxis">
        <span>{points[0]?.label}</span>
        <span>{points[Math.floor(points.length / 2)]?.label}</span>
        <span>{points.at(-1)?.label}</span>
      </div>
    </div>
  );
}

/** Capsule vertical bar chart (real failed requests across latest saved reports) */
export function CapsuleBarChart({ bars = [], color = "#f87171", emptyText = "No failures recorded." }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!bars.length) {
    return (
      <div className="fbEmptyInline">
        <span>{emptyText}</span>
      </div>
    );
  }
  const max = Math.max(...bars.map((b) => Number(b.value) || 0), 1);
  const allZero = bars.every((b) => !Number(b.value));

  return (
    <div className="fbCapsulesWrap" data-no-drag="true">
      {hoverIdx != null && bars[hoverIdx] && (
        <div className="fbCapTip">
          <strong>{bars[hoverIdx].value}</strong> {bars[hoverIdx].detail}
        </div>
      )}
      <div className="fbCapsules">
        {bars.map((b, i) => {
          const val = Number(b.value) || 0;
          const pct = val > 0 ? Math.max(18, Math.round((val / max) * 100)) : 8;
          return (
            <button
              key={b.id || i}
              type="button"
              className="fbCapCol"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              onFocus={() => setHoverIdx(i)}
              onBlur={() => setHoverIdx(null)}
              aria-label={`${b.detail}: ${val}`}
            >
              <span className="fbCapTrack">
                <i
                  style={{
                    height: `${pct}%`,
                    background: val > 0 ? color : "var(--line)",
                    opacity: hoverIdx === null || hoverIdx === i ? 1 : 0.45,
                  }}
                />
              </span>
              <small>{b.label}</small>
            </button>
          );
        })}
      </div>
      {allZero && <span className="fbZeroNote">All sampled snapshots report 0 failures.</span>}
    </div>
  );
}

/** Horizontal tick readiness strip (live service availability) */
export function ReadinessTickStrip({ rows = [] }) {
  return (
    <div className="fbReadyList">
      {rows.map((r) => (
        <div key={r.id} className="fbReadyRow">
          <div className="fbReadyMeta">
            <span className="fbReadyDot" data-state={r.state} />
            <strong>{r.label}</strong>
            <small>{r.statusText}</small>
          </div>
          <div className="fbReadyTicks" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} data-state={r.state} data-on={r.state === "ok" ? "1" : r.state === "warn" && i < 6 ? "1" : "0"} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BentoOpenLink({ label = "Open", onClick }) {
  return (
    <button type="button" className="dwgActionLink" onClick={onClick} data-no-drag="true">
      {label} <ArrowUpRight size={13} />
    </button>
  );
}
