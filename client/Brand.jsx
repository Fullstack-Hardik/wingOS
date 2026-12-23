"use client";
import { useEffect, useState } from "react";
import DarkVeil from "./DarkVeil";
export function Brand() {
  return (
    <a className="brand" href="/" aria-label="WingOS home">
      <span className="wing" aria-hidden="true" />
      <b>
        Wing<span>OS</span>
      </b>
    </a>
  );
}
export function Backdrop() {
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      setMotion(!q.matches);
    }
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);
  return (
    <div className="backdrop" aria-hidden="true">
      {motion && (
        <DarkVeil
          color="#ed662f"
          quality={0.35}
          speed={0.26}
          warp={0.18}
          brightness={1.12}
          grain={0.046}
          intro={false}
          dpr={1}
        />
      )}
    </div>
  );
}
