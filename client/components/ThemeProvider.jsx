"use client";
import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext({
  theme: "dark",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState("dark");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("wingos_theme");
      const initial = saved === "light" || saved === "dark" ? saved : "dark";
      setThemeState(initial);
      document.documentElement.setAttribute("data-theme", initial);
    } catch {}
  }, []);

  useEffect(() => {
    function highlight(event) {
      const button = event.target.closest?.(".btn, .wingButton");
      if (!button || button.disabled || event.pointerType === "touch" ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rect = button.getBoundingClientRect();
      button.style.setProperty("--shine", (event.clientX - rect.left) + "px");
    }
    document.addEventListener("pointermove", highlight, { passive: true });
    return () => document.removeEventListener("pointermove", highlight);
  }, []);

  function setTheme(next) {
    const val = next === "light" ? "light" : "dark";
    setThemeState(val);
    document.documentElement.setAttribute("data-theme", val);
    try {
      localStorage.setItem("wingos_theme", val);
    } catch {}
  }

  function toggleTheme() {
    setTheme(theme === "dark" ? "light" : "dark");
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
