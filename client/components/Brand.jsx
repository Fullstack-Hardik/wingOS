"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "./ThemeProvider";

// Lazy-load the heavy WebGL shader so initial route hydration stays lightweight.
const DarkVeil = dynamic(() => import("./DarkVeil"), { ssr: false });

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
  const { theme } = useTheme();

  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setMotion(!q.matches);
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
          brightness={theme === "light" ? 0.8 : 1.12}
          grain={0.04}
          intro={false}
          lightMode={theme === "light"}
          dpr={1}
        />
      )}
    </div>
  );
}
