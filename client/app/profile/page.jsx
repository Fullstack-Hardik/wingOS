"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  Link2,
  Compass,
  MonitorPlay,
} from "lucide-react";
import { Brand } from "../../components/Brand";
import { useTheme } from "../../components/ThemeProvider";
import AdminApiHealthCenter from "../../features/admin/AdminApiHealthCenter";
import { api } from "../../lib/api.mjs";

export default function ProfilePage() {
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("profile")
      .then(setProfile)
      .catch((e) => {
        if (e.status === 401) location.replace("/login?next=/profile");
        else setError(e.message || "Could not load profile.");
      });
  }, []);

  async function linkGithub() {
    setBusy(true);
    setError("");
    try {
      const { url } = await api("auth/link-social", { privateAccess: false });
      if (new URL(url).origin === "https://github.com") location.assign(url);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    await api("auth/sign-out", {}).catch(() => {});
    location.replace("/");
  }

  const user = profile?.user;
  const connectedIds = new Set((profile?.connectedAccounts || []).map((a) => a.provider));

  return (
    <main className="flatShell">
      <header className="workHeader">
        <Brand />
        <div className="row gap push">
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <a href="/workspace" className="btn small secondary">
            <ArrowLeft size={14} /> Workspace
          </a>
        </div>
      </header>

      <div className="profileContainer">
        {error && <div className="alert" role="alert">{error}</div>}
        {!profile && !error ? (
          <p className="dim">Loading account profile…</p>
        ) : user ? (
          <>
            <section className="flatSection profileHero">
              <div className="row gap">
                {user.image ? (
                  <img src={user.image} alt="" className="profileAvatar" />
                ) : (
                  <span className="profileAvatarFallback">
                    {(user.name || user.email || "U")[0].toUpperCase()}
                  </span>
                )}
                <div>
                  <div className="row gap wrap">
                    <h1 style={{ fontSize: 22 }}>{user.name || "Developer"}</h1>
                    {user.isAdmin && <span className="statusPill ok">Admin</span>}
                  </div>
                  <p className="mono dim" style={{ fontSize: 12 }}>{user.email}</p>
                </div>
              </div>
              <button type="button" className="btn small secondary" disabled={busy} onClick={signOut}>
                <LogOut size={14} /> Sign Out
              </button>
            </section>

            {/* Real workspace statistics */}
            <section className="flatSection">
              <h2 className="sectionHeading">Workspace Statistics</h2>
              <div className="statStrip">
                <div><small>Projects</small><strong>{profile.stats.projects}</strong></div>
                <div><small>Saved Reports</small><strong>{profile.stats.reports}</strong></div>
                <div><small>Traffic Tests</small><strong>{profile.stats.trafficTests}</strong></div>
                <div><small>Verified Targets</small><strong>{profile.stats.verifiedTargets}</strong></div>
                <div><small>Database</small><strong className="mono" style={{ fontSize: 14 }}>{profile.dbMode}</strong></div>
              </div>
            </section>

            {/* Connected OAuth Accounts */}
            <section className="flatSection">
              <h2 className="sectionHeading">Connected Accounts</h2>
              <div className="flatList">
                <div className="flatListRow">
                  <div className="row gap">
                    <ShieldCheck size={16} className={connectedIds.has("google") ? "green" : "dim"} />
                    <div>
                      <strong>Google</strong>
                      <div className="dim" style={{ fontSize: 12 }}>OAuth 2.0 sign-in provider</div>
                    </div>
                  </div>
                  <span className={"statusPill " + (connectedIds.has("google") ? "ok" : "neutral")}>
                    {connectedIds.has("google") ? "Connected" : "Not linked"}
                  </span>
                </div>
                <div className="flatListRow">
                  <div className="row gap">
                    <Link2 size={16} className={connectedIds.has("github") ? "green" : "dim"} />
                    <div>
                      <strong>GitHub</strong>
                      <div className="dim" style={{ fontSize: 12 }}>OAuth sign-in &amp; authorized repository import</div>
                    </div>
                  </div>
                  {connectedIds.has("github") ? (
                    <span className="statusPill ok">Connected</span>
                  ) : (
                    <button type="button" className="btn small secondary" disabled={busy || !profile.providers?.github} onClick={linkGithub}>
                      Connect GitHub
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Preferences & Separate Branches */}
            <section className="flatSection">
              <h2 className="sectionHeading">Preferences</h2>
              <div className="flatList">
                <div className="flatListRow">
                  <div>
                    <strong>Appearance</strong>
                    <div className="dim" style={{ fontSize: 12 }}>Current theme: {theme}</div>
                  </div>
                  <button type="button" className="btn small secondary" onClick={toggleTheme}>
                    {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
                    Switch to {theme === "dark" ? "Light" : "Dark"}
                  </button>
                </div>
                <div className="flatListRow">
                  <div>
                    <strong>Utility Branches</strong>
                    <div className="dim" style={{ fontSize: 12 }}>Independent tools separated from debugging workspace</div>
                  </div>
                  <div className="row gap">
                    <a href="/browser" className="btn small secondary"><Compass size={13} /> Browser</a>
                    <a href="/youtube" className="btn small secondary"><MonitorPlay size={13} /> YouTube</a>
                  </div>
                </div>
              </div>
            </section>

            {/* Private Admin API Health Center (strictly verified server-side!) */}
            {user.isAdmin && (
              <section className="flatSection">
                <AdminApiHealthCenter />
              </section>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
