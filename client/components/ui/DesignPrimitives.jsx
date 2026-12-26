"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Info,
  Plus,
  XCircle,
} from "lucide-react";

/**
 * 1. Glowing pill CTA button (Image 1)
 * Dark translucent pill with warm copper/amber radial glow, halftone dots & rim light.
 */
export function GlowPillButton({
  href = "",
  onClick,
  children,
  className = "",
  type = "button",
  disabled = false,
}) {
  if (href) {
    return (
      <a href={href} className={"dpGlowBtn " + className}>
        <span className="dpGlowBtnText">{children}</span>
      </a>
    );
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={"dpGlowBtn " + className}
    >
      <span className="dpGlowBtnText">{children}</span>
    </button>
  );
}

/**
 * 2. Status indicator dot with halo (Image 2)
 * state: "building" | "ready" | "error" | "queued" | "live"
 */
export function StatusDot({ state = "ready", label = "", className = "" }) {
  return (
    <span className={`dpStatus dpStatus-${state} ${className}`}>
      <i className="dpStatusDot" aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  );
}

/**
 * 3. Accordion / FAQ card with count pill & smooth + toggle (Image 3)
 */
export function FaqAccordion({ title = "Questions about WingOS", items = [] }) {
  const [openIdx, setOpenIdx] = useState(-1);
  if (!items.length) return null;

  return (
    <div className="dpFaqCard">
      <div className="dpFaqHead">
        <h3>{title}</h3>
        <span className="dpFaqCount">{items.length}</span>
      </div>
      <div className="dpFaqList">
        {items.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={item.q} className={"dpFaqItem " + (isOpen ? "is-open" : "")}>
              <button
                type="button"
                className="dpFaqTrigger"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? -1 : idx)}
              >
                <span>{item.q}</span>
                <span className="dpFaqPlus" aria-hidden="true">
                  <Plus size={14} />
                </span>
              </button>
              <div className="dpFaqPanel" aria-hidden={!isOpen}>
                <div className="dpFaqPanelInner">
                  <p>{item.a}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 4. Recent Activity list with tinted circular icon badges (Image 4)
 */
export function ActivityFeed({ title = "Recent Activity", items = [], emptyText = "No activity yet." }) {
  return (
    <div className="dpActivityCard">
      {title && (
        <div className="dpActivityHead">
          <h3>{title}</h3>
        </div>
      )}
      {items.length === 0 ? (
        <p className="dpActivityEmpty">{emptyText}</p>
      ) : (
        <ul className="dpActivityList">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const tone = item.tone || "blue";
            return (
              <li key={item.id || idx} className="dpActivityRow">
                <span className={`dpActivityIcon tone-${tone}`} aria-hidden="true">
                  {Icon ? <Icon size={14} /> : null}
                </span>
                <div className="dpActivityCopy">
                  <div className="dpActivityTitle">{item.title}</div>
                  {item.meta && <small className="dpActivityMeta">{item.meta}</small>}
                </div>
                {item.action}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * 5. Inline pill error alert banner (Image 5)
 */
export function InlineErrorPill({ label = "Action failed!", message = "", onDismiss = null }) {
  if (!message) return null;
  return (
    <div className="dpErrorPill" role="alert">
      <span className="dpErrorBadge">
        <AlertTriangle size={13} />
        {label}
      </span>
      <span className="dpErrorText">{message}</span>
      {onDismiss && (
        <button type="button" className="dpErrorClose" onClick={onDismiss} aria-label="Dismiss error">
          ×
        </button>
      )}
    </div>
  );
}

/**
 * 6. Clean breadcrumb navigation (Image 6)
 */
export function BreadcrumbNav({ items = [] }) {
  if (!items.length) return null;
  return (
    <nav className="dpBreadcrumb" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.label + idx} className="dpCrumbSeg">
            {idx > 0 && <ChevronRight size={13} className="dpCrumbSep" aria-hidden="true" />}
            {isLast || (!item.href && !item.onClick) ? (
              <span className={isLast ? "dpCrumbCurrent" : "dpCrumbLink"}>{item.label}</span>
            ) : item.href ? (
              <a href={item.href} className="dpCrumbLink">{item.label}</a>
            ) : (
              <button type="button" className="dpCrumbLink" onClick={item.onClick}>{item.label}</button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/**
 * 8. Tinted alert banner with right-aligned action button (Image 8)
 * tone: "info" | "warning" | "error"
 */
export function TintedAlertBanner({
  tone = "info",
  title,
  description,
  actionLabel = "",
  onAction = null,
  actionHref = "",
}) {
  const Icon = tone === "warning" ? AlertTriangle : tone === "error" ? XCircle : Info;
  return (
    <div className={`dpBanner dpBanner-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <div className="dpBannerLeft">
        <Icon size={18} className="dpBannerIcon" aria-hidden="true" />
        <div className="dpBannerCopy">
          <strong>{title}</strong>
          {description && <p>{description}</p>}
        </div>
      </div>
      {actionLabel &&
        (actionHref ? (
          <a href={actionHref} className="dpBannerBtn">
            {actionLabel}
          </a>
        ) : (
          <button type="button" className="dpBannerBtn" onClick={onAction}>
            {actionLabel}
          </button>
        ))}
    </div>
  );
}
