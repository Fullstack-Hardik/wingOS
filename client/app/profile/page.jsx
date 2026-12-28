"use client";
import ProjectActivity from "../../components/ProjectActivity";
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
  Layers,
  FileText,
  Activity,
  GitBranch,
  Database,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  UserCheck,
  Mail,
  Globe,
} from "lucide-react";
import { Brand } from "../../components/Brand";
import GithubCommitPill from "../../components/GithubCommitPill";
import { useTheme } from "../../components/ThemeProvider";
import {
  ActivityFeed,
  BreadcrumbNav,
  InlineErrorPill,
  StatusDot,
  TintedAlertBanner,
} from "../../components/ui/DesignPrimitives";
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
  const recentItems = (profile?.recentActivity || []).map((r) => ({
    id: r.id,
    icon: r.failed > 0 ? AlertTriangle : FileText,
    tone: r.failed > 0 ? "orange" : "blue",
    title: r.label,
    meta: `${new Date(r.created).toLocaleString()} · ${r.failed > 0 ? `${r.failed} failed request(s)` : "All recorded requests healthy"}`,
    action: r.projectId ? (
      <a href={`/workspace?project=${encodeURIComponent(r.projectId)}`} className="dpActivityLink">
        Open
      </a>
    ) : null,
  }));

  return (
    <main className="flatShell">
      <header className="workHeader">
        <Brand />
        <BreadcrumbNav
          items={[
            { label: "Home", href: "/" },
            { label: "Workspace", href: "/workspace" },
            { label: "Profile" },
          ]}
        />
        <div className="row gap push">
          <GithubCommitPill compact className="wideOnly" />
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <a href="/workspace" className="btn small secondary">
            <ArrowLeft size={14} /> Workspace
          </a>
        </div>
      </header>

      <div className="profileContainer">
        {error && <InlineErrorPill message={error} onDismiss={() => setError("")} />}

        {!profile && !error ? (
          <div className="flatSection dim">Loading account profile…</div>
        ) : user ? (
          <>
            {/* Profile Hero Card */}
            <section className="profileHeroCard">
              <div className="profileHeroIdentity">
                {user.image ? (
                  <img src={user.image} alt="" className="profileAvatar" />
                ) : (
                  <span className="profileAvatarFallback">
                    {(user.name || user.email || "U")[0].toUpperCase()}
                  </span>
                )}
                <div className="profileHeroText">
                  <div className="row gap wrap">
                    <h1>{user.name || "Developer"}</h1>
                    <StatusDot state="ready" label={user.isAdmin ? "Admin Access" : "Active Account"} />
                  </div>
                  <div className="profileMetaRow">
                    <span className="profileMetaChip">
                      <Mail size={13} /> {user.email}
                    </span>
                    <span className="profileMetaChip">
                      <UserCheck size={13} /> ID: {String(user.id || "").slice(0, 8)}
                    </span>
                    <span className="profileMetaChip">
                      <Database size={13} /> {profile.dbMode || "connected"}
                    </span>
                  </div>
                </div>
              </div>
              <button type="button" className="btn small secondary" disabled={busy} onClick={signOut}>
                <LogOut size={14} /> Sign Out
              </button>
            </section>

            {/* Tinted Workspace Statistics Grid */}
            <section className="profileStatGrid" aria-label="Account statistics">
              <div className="tbCard tint-blue profileStatCard">
                <div className="tbCardTop">
                  <Layers size={18} className="tbIcon" />
                  <span className="tbBadge">Total</span>
                </div>
                <div className="tbMetric">{profile.stats.projects}</div>
                <div className="tbLabel">Projects</div>
              </div>
              <div className="tbCard tint-green profileStatCard">
                <div className="tbCardTop">
                  <Globe size={18} className="tbIcon" />
                  <span className="tbBadge">Live</span>
                </div>
                <div className="tbMetric">{profile.stats.productionProjects ?? 0}</div>
                <div className="tbLabel">Production apps</div>
              </div>
              <div className="tbCard tint-amber profileStatCard">
                <div className="tbCardTop">
                  <FileText size={18} className="tbIcon" />
                  <span className="tbBadge">History</span>
                </div>
                <div className="tbMetric">{profile.stats.reports}</div>
                <div className="tbLabel">Saved reports</div>
              </div>
              <div className="tbCard tint-violet profileStatCard">
                <div className="tbCardTop">
                  <GitBranch size={18} className="tbIcon" />
                  <span className="tbBadge">Code</span>
                </div>
                <div className="tbMetric">{profile.stats.linkedRepos ?? 0}</div>
                <div className="tbLabel">Linked repos</div>
              </div>
              <div className="tbCard tint-copper profileStatCard">
                <div className="tbCardTop">
                  <Activity size={18} className="tbIcon" />
                  <span className="tbBadge">Load</span>
                </div>
                <div className="tbMetric">{profile.stats.trafficTests}</div>
                <div className="tbLabel">Traffic tests</div>
              </div>
              <div className="tbCard tint-green profileStatCard">
                <div className="tbCardTop">
                  <CheckCircle2 size={18} className="tbIcon" />
                  <span className="tbBadge">Auth</span>
                </div>
                <div className="tbMetric">{profile.stats.verifiedTargets}</div>
                <div className="tbLabel">Verified targets</div>
              </div>
            </section>

            {/* Quick alert banner if GitHub is not connected */}
            {profile.projects?.length>0&&<section className="flow"><h2>Recent projects</h2><div className="libraryGrid">
              {profile.projects.map(p=><article key={p.id}><a className="openProject" href={"/workspace?project="+encodeURIComponent(p.id)}><strong>{p.name} ↗</strong><ProjectActivity user={profile.user} project={p}/></a></article>)}
            </div></section>}
            {!connectedIds.has("github") && profile.providers?.github && (
              <TintedAlertBanner
                tone="info"
                title="Connect your GitHub account"
                description="Link GitHub to browse and import your repositories, branches, and route handlers directly."
                actionLabel="Connect GitHub"
                onAction={linkGithub}
              />
            )}

            <div className="profileTwoCol">
              {/* Connected Accounts */}
              <section className="flatSection flow">
                <div className="row spread">
                  <h2 className="sectionHeading">Connected Accounts</h2>
                  <span className="dim mono" style={{ fontSize: 11 }}>
                    {connectedIds.size} linked
                  </span>
                </div>
                <div className="flatList">
                  <div className="flatListRow">
                    <div className="row gap">
                      <ShieldCheck size={16} className={connectedIds.has("google") ? "green" : "dim"} />
                      <div>
                        <strong>Google</strong>
                        <div className="dim" style={{ fontSize: 12 }}>OAuth 2.0 sign-in provider</div>
                      </div>
                    </div>
                    <StatusDot
                      state={connectedIds.has("google") ? "ready" : "queued"}
                      label={connectedIds.has("google") ? "Connected" : "Not linked"}
                    />
                  </div>
                  <div className="flatListRow">
                    <div className="row gap">
                      <Link2 size={16} className={connectedIds.has("github") ? "green" : "dim"} />
                      <div>
                        <strong>GitHub</strong>
                        <div className="dim" style={{ fontSize: 12 }}>Repository import &amp; source inspection</div>
                      </div>
                    </div>
                    {connectedIds.has("github") ? (
                      <StatusDot state="ready" label="Connected" />
                    ) : (
                      <button
                        type="button"
                        className="btn small secondary"
                        disabled={busy || !profile.providers?.github}
                        onClick={linkGithub}
                      >
                        Connect
                      </button>
                    )}
                  </div>
                  <div className="flatListRow">
                    <div className="row gap">
                      <Sparkles size={16} className={profile.providers?.ai ? "orange" : "dim"} />
                      <div>
                        <strong>Wing AI Engine</strong>
                        <div className="dim" style={{ fontSize: 12 }}>Assisted diagnostics &amp; fix plans</div>
                      </div>
                    </div>
                    <StatusDot
                      state={profile.providers?.ai ? "live" : "queued"}
                      label={profile.providers?.ai ? "Configured" : "Not set"}
                    />
                  </div>
                </div>
              </section>

              {/* Recent Activity Feed */}
              <ActivityFeed
                title="Recent Activity"
                items={recentItems}
                emptyText="No saved snapshots yet. Run an analysis inside any project to see your history here."
              />
            </div>

            {/* Preferences & Utility Branches */}
            <section className="flatSection flow">
              <h2 className="sectionHeading">Preferences &amp; Tools</h2>
              <div className="flatList">
                <div className="flatListRow">
                  <div>
                    <strong>Appearance</strong>
                    <div className="dim" style={{ fontSize: 12 }}>Currently using {theme} mode</div>
                  </div>
                  <button type="button" className="btn small secondary" onClick={toggleTheme}>
                    {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
                    Switch to {theme === "dark" ? "Light" : "Dark"}
                  </button>
                </div>
                <div className="flatListRow">
                  <div>
                    <strong>Utility Branches</strong>
                    <div className="dim" style={{ fontSize: 12 }}>Independent tools separated from the debugging workspace</div>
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
