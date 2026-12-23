"use client";
import { useState } from "react";
import {
  Box,
  Compass,
  MonitorPlay,
  Plug,
  LogOut,
  LogIn,
} from "lucide-react";
import { Brand } from "./Brand";
import { api } from "../lib/api.mjs";

const navItems = [
  { href: "/workspace", label: "Studio", icon: Box },
  { href: "/browser", label: "Browser", icon: Compass },
  { href: "/youtube", label: "YouTube", icon: MonitorPlay },
  { href: "/integrations", label: "Integrations", icon: Plug },
];

export function TopNav({ active = "", user = null, right = null }) {
  const [busy, setBusy] = useState(false);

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
        <nav className="branchNav" aria-label="WingOS branches">
          {navItems.map(({ href, label, icon: Icon }) => (
            <a
              key={href}
              href={href}
              className={active === label.toLowerCase() ? "active" : ""}
            >
              <Icon size={15} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="topNavRight">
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
