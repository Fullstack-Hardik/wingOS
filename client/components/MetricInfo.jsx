"use client";
import { Info } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function MetricInfo({ label, children }) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, side: "top", arrowOffset: 0 });
  const [mounted, setMounted] = useState(false);
  const btnRef = useRef(null);
  const hideTimer = useRef(null);
  const tipId = useId();

  useEffect(() => {
    setMounted(true);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  const updatePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tipWidth = Math.min(280, window.innerWidth - 24);
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(12 + tipWidth / 2, Math.min(window.innerWidth - 12 - tipWidth / 2, centerX));
    const side = rect.top < 110 ? "bottom" : "top";
    const top = side === "top" ? rect.top - 10 : rect.bottom + 10;
    setPos({
      top,
      left: clampedLeft,
      side,
      arrowOffset: centerX - clampedLeft,
    });
  }, []);

  const show = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    updatePos();
    setOpen(true);
    requestAnimationFrame(() => setVisible(true));
  }, [updatePos]);

  const hide = useCallback(() => {
    setVisible(false);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setOpen(false), 180);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handle = () => updatePos();
    window.addEventListener("scroll", handle, true);
    window.addEventListener("resize", handle);
    return () => {
      window.removeEventListener("scroll", handle, true);
      window.removeEventListener("resize", handle);
    };
  }, [open, updatePos]);

  return (
    <span
      className="miWrap"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      <button
        ref={btnRef}
        type="button"
        className={"miBtn " + (visible ? "is-active" : "")}
        aria-describedby={open ? tipId : undefined}
        aria-label={"About " + label}
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          if (visible) hide();
          else show();
        }}
      >
        <Info size={14} />
      </button>
      {mounted &&
        open &&
        createPortal(
          <span
            id={tipId}
            role="tooltip"
            data-side={pos.side}
            data-visible={visible ? "true" : "false"}
            className="miTip miPortal"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              "--mi-arrow": `${Math.max(-96, Math.min(96, pos.arrowOffset))}px`,
            }}
          >
            <strong>{label}</strong>
            <span>{children}</span>
          </span>,
          document.body,
        )}
    </span>
  );
}
