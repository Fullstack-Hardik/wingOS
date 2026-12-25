"use client";
import { useState } from "react";
import {
  Box,
  Compass,
  LogOut,
  LogIn,
  Sun,
  Moon,
  Command,
} from "lucide-react";
import { Brand } from "./Brand";
import { api } from "../lib/api.mjs";
import { useTheme } from "./ThemeProvider";

export function TopNav({ active = "", user = null, right = null, onOpenCommand = null }) {
  const [busy, setBusy] = useState(false);
  const { theme, toggleTheme } = useTheme();

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await api("auth/sign-out", {});
      location.assign("/");
    } catch {
      setBusy(false);
    }
  }

  return (
    <header className="topNav">
      <div className="topNavInner">
        <Brand />
        <nav className="branchNav" aria-label="Navigation">
          <a href="/workspace" className={active === "studio" ? "active" : ""}>
            <Box size={15} />
            <span>Projects</span>
          </a>
          <a href="/tools" className={active === "tools" ? "active" : ""} aria-label="Tools">
            <Compass size={15} />
            <span>Tools</span>
          </a>
        </nav>
        <div className="topNavRight">
          {onOpenCommand && (
            <button
              type="button"
              className="cmdTrigger"
              onClick={onOpenCommand}
              aria-label="Open command palette"
            >
              <Command size={13} />
              <span>Command</span>
              <kbd>⌘K</kbd>
            </button>
          )}
          <button
            type="button"
            className="icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          {right}
          {user ? (
            <div className="userChip">
              {user.image ? (
                <img src={user.image} alt="" className="avatar" />
              ) : (
                <span className="avatarFallback">
                  {(user.name || user.email || "U")[0].toUpperCase()}
                </span>
              )}
              <span className="userMeta">
                <strong>{user.name || "Developer"}</strong>
                <small>{user.email}</small>
              </span>
              <button
                className="icon"
                aria-label="Log out"
                title="Log out"
                disabled={busy}
                onClick={logout}
              >
                <LogOut />
              </button>
            </div>
          ) : (
            <a className="btn small secondary" href="/login">
              <LogIn size={14} /> Log in
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
