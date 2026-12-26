"use client";
import { Info } from "lucide-react";
import { useId, useState } from "react";

export default function MetricInfo({ label, children }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();

  return (
    <span
      className="miWrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <button
        type="button"
        className="miBtn"
        aria-describedby={open ? tipId : undefined}
        aria-label={"About " + label}
        tabIndex={0}
      >
        <Info size={14} />
      </button>
      {open && (
        <span id={tipId} role="tooltip" className="miTip">
          <strong>{label}</strong>
          <span>{children}</span>
        </span>
      )}
    </span>
  );
}
