"use client";

/**
 * Sixpence-inspired Sliding Navigation Rail (JS/JSX adaptation for WingOS)
 * Adapted from @renderloop's 21st.dev Sixpence Dashboard rail & sliding pill.
 *
 * Uses one persistent pill indicator that smoothly glides between active items
 * vertically on desktop (expanded or collapsed icon rail) and horizontally
 * on mobile viewports, using WingOS CSS variables and reduced-motion support.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export function SlidingNavRail({
  items = [],
  activeId,
  onSelect,
  ariaLabel = "Navigation",
  className = "",
  footer = null,
}) {
  const navRef = useRef(null);
  const btnRefs = useRef(new Map());
  const [pill, setPill] = useState(null);
  const [ready, setReady] = useState(false);

  useIsoLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const measure = () => {
      const btn = btnRefs.current.get(activeId);
      if (!btn) {
        setPill(null);
        return;
      }
      setPill({
        x: btn.offsetLeft,
        y: btn.offsetTop,
        w: btn.offsetWidth,
        h: btn.offsetHeight,
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    for (const el of btnRefs.current.values()) {
      if (el) ro.observe(el);
    }
    const raf = requestAnimationFrame(() => setReady(true));
    document.fonts?.ready?.then(measure);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [activeId, items.length]);

  return (
    <aside
      className={"wsSidebar sxpRail " + className}
      aria-label={ariaLabel}
    >
      <nav ref={navRef} className="sxpRailNav">
        {pill && (
          <span
            aria-hidden="true"
            className={"sxpNavPill " + (ready ? "is-ready" : "")}
            style={{
              width: `${pill.w}px`,
              height: `${pill.h}px`,
              transform: `translate3d(${pill.x}px, ${pill.y}px, 0)`,
            }}
          />
        )}
        {items.map(({ id, label, icon: Icon, badge = 0 }) => {
          const active = id === activeId;
          return (
            <button
              key={id}
              ref={(el) => {
                if (el) btnRefs.current.set(id, el);
                else btnRefs.current.delete(id);
              }}
              type="button"
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
              className={"wsNavItem sxpRailItem " + (active ? "active" : "")}
              onClick={() => onSelect(id)}
            >
              <Icon size={17} strokeWidth={active ? 2.25 : 1.75} />
              <span className="wsNavLabel">{label}</span>
              {badge > 0 && <em className="badgeCount">{badge}</em>}
            </button>
          );
        })}
      </nav>
      {footer && <div className="sxpRailFooter">{footer}</div>}
    </aside>
  );
}
