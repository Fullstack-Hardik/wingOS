"use client";
import { useState, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  Layers,
  Compass,
  Settings,
  Plus,
  Box,
  Trash2,
  X,
  Globe,
  Pencil,
  Search,
  FolderCode,
  FolderOpen,
  ArrowRight,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  LogOut,
  MonitorPlay,
  Newspaper,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { Brand } from "../../components/Brand";
import { Plot } from "../../components/Diagnostics";
import { useTheme } from "../../components/ThemeProvider";
import { api } from "../../lib/api.mjs";
import { target } from "../../lib/inspect.mjs";
import { fromFolder } from "../../lib/source.mjs";
import AdminApiHealthCenter from "../../features/admin/AdminApiHealthCenter";
import Workspace from "../../components/Workspace";

const dayKey = (d) => new Date(d).toDateString();

const MAIN_NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "projects", label: "Projects", icon: Layers },
  { id: "tools", label: "Other Tools", icon: Compass },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function WorkspaceHubPage() {
  const { theme, toggleTheme } = useTheme();
  const [nav, setNav] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [data, setData] = useState(null);
  const [reports, setReports] = useState([]);
  const [active, setActive] = useState(null);
  const [editing, setEditing] = useState(null);
  const [urlInput, setUrlInput] = useState("");
  const [filterText, setFilterText] = useState("");
  const [envFilter, setEnvFilter] = useState("all");
  const [searchMeta, setSearchMeta] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [repos, setRepos] = useState(null);
  const [repoFilter, setRepoFilter] = useState("");
  const [mode, setMode] = useState("");

  // Settings & Tools state
  const [aiHealth, setAiHealth] = useState(null);
  const [browserStatus, setBrowserStatus] = useState(null);
  const [newsArticles, setNewsArticles] = useState([]);
  const [newsBusy, setNewsBusy] = useState(false);

  const modal = useRef(null);
  const folderRef = useRef(null);

  const loadHistory = () =>
    api("history")
      .then((x) => setReports(x.reports || []))
      .catch(() => {});

  const refreshHealth = (force = false) => {
    api(`agents${force ? "?force=1" : ""}`)
      .then(setAiHealth)
      .catch(() => setAiHealth({ planner: "Unavailable", executor: "Unavailable" }));
    api("browser/status")
      .then(setBrowserStatus)
      .catch(() => setBrowserStatus({ available: false, label: "Unavailable" }));
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    api("projects")
      .then((res) => {
        setData(res);
        const pid = params.get("project");
        if (pid) {
          const found = res.projects.find((p) => p.id === pid);
          if (found) setActive(found);
        }
        if (params.get("connection") === "failed") {
          setMsg("GitHub connection failed. Use the same verified email as your WingOS account.");
        }
        if (params.get("import") === "github") {
          const pending = sessionStorage.getItem("wing.import");
          sessionStorage.removeItem("wing.import");
          history.replaceState({}, "", "/workspace");
          const selected = res.projects.find((p) => p.id === pending);
          if (selected) openModal("repo", selected);
        }
      })
      .catch((e) => {
        if (e.status === 401 || /sign in/i.test(e.message)) {
          location.replace("/login?next=/workspace");
        } else {
          setMsg(e.message);
        }
      });
    loadHistory();
    refreshHealth(false);
  }, []);

  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => {
      if (!filterText && envFilter === "all") {
        setSearchMeta(null);
        return;
      }
      api(`search?q=${encodeURIComponent(filterText)}&env=${encodeURIComponent(envFilter)}`)
        .then(setSearchMeta)
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [filterText, envFilter, data]);

  async function runTask(fn) {
    setMsg("");
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      if (err.status === 401) location.replace("/login?next=/workspace");
      else setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  function enterProject(p, tab, report) {
    setActive({ ...p, tab, report });
    if (!p.localOnly) {
      const u = new URL(location.href);
      u.searchParams.set("project", p.id);
      history.replaceState({}, "", u.pathname + u.search);
    }
  }

  function exitProject() {
    setActive(null);
    setMsg("");
    const u = new URL(location.href);
    u.searchParams.delete("project");
    history.replaceState({}, "", u.pathname);
    loadHistory();
  }

  async function listRepos(page = 1) {
    const x = await api("github/repos?page=" + page);
    setRepos((old) => ({
      ...x,
      page,
      repos: [...(page === 1 ? [] : old?.repos || []), ...(x.repos || [])],
    }));
  }

  function openModal(nextMode = "new", p = null) {
    modal.current?.querySelector("form")?.reset();
    setRepoFilter("");
    setEditing(p);
    setMode(nextMode);
    setMsg("");
    setRepos(null);
    modal.current?.showModal();
    if (nextMode === "repo") runTask(() => listRepos());
  }

  function connectGitHub(privateAccess = false) {
    runTask(async () => {
      const { url } = await api("auth/link-social", { privateAccess });
      if (new URL(url).origin !== "https://github.com") {
        throw Error("Could not connect to GitHub.");
      }
      if (editing?.id) sessionStorage.setItem("wing.import", editing.id);
      location.assign(url);
    });
  }

  function saveProject(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    runTask(async () => {
      const rawUrl = String(f.url || "").trim();
      const cleanUrl = rawUrl ? target(rawUrl) : "";
      if (cleanUrl && new URL(cleanUrl).origin === location.origin) {
        throw Error("Use a separate app or port from WingOS itself.");
      }
      const repoVal = String(f.repo || "").trim();
      if (!cleanUrl && !repoVal && !String(f.name || "").trim()) {
        throw Error("Enter a project name, URL, or GitHub repository.");
      }
      const payload = {
        name:
          String(f.name || "").trim() ||
          repoVal.split("/").filter(Boolean).pop() ||
          new URL(cleanUrl).hostname,
        url: cleanUrl,
        repo: repoVal,
        envType: String(f.envType || "local"),
        description: String(f.description || "").trim(),
        authorized: true,
      };
      const initialCode =
        mode === "repo" && payload.repo
          ? await api("github/repo", { repo: payload.repo })
          : null;
      const result = await api(
        editing ? `projects/${editing.id}` : "projects",
        payload,
        editing ? "PATCH" : "POST",
      );
      setData((prev) => ({
        ...prev,
        projects: [result, ...(prev?.projects || []).filter((x) => x.id !== result.id)],
      }));
      modal.current?.close();
      setUrlInput("");
      if (!editing || mode === "repo") {
        enterProject({ ...result, initialCode }, result.repo && !result.url ? "Source Code" : "Overview");
      }
    });
  }

  function remove(p) {
    if (!confirm(`Delete project “${p.name}” and its saved snapshots?`)) return;
    runTask(async () => {
      await api("projects/" + p.id, null, "DELETE");
      setData((prev) => ({
        ...prev,
        projects: prev.projects.filter((x) => x.id !== p.id),
      }));
      loadHistory();
    });
  }

  function importLocalFolder(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    runTask(async () => {
      enterProject(
        {
          id: crypto.randomUUID(),
          localOnly: true,
          name: files[0].webkitRelativePath.split("/")[0] || "Local Folder",
          url: "",
          repo: "",
          envType: "local",
          initialCode: await fromFolder(files),
        },
        "Source Code",
      );
    });
  }

  async function loadNews() {
    setNewsBusy(true);
    try {
      const res = await api("news?q=technology&limit=6");
      setNewsArticles(res.articles || []);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setNewsBusy(false);
    }
  }

  if (active && data) {
    return (
      <Workspace
        key={`${active.id}:${active.updated || ""}:${active.repo || ""}:${active.initialCode ? "loaded" : "start"}`}
        onImport={() => openModal("repo", active)}
        project={active}
        user={data.user}
        onExit={exitProject}
        providers={data.providers || {}}
      />
    );
  }

  const projects = data?.projects || [];
  const filtered =
    searchMeta?.projects ??
    projects.filter((p) => {
      const matchEnv = envFilter === "all" || (p.envType || "local") === envFilter;
      const q = filterText.toLowerCase();
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.url || "").toLowerCase().includes(q) ||
        (p.repo || "").toLowerCase().includes(q);
      return matchEnv && matchQ;
    });

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return {
      label: d.toLocaleDateString("en", { weekday: "short" }),
      detail: dayKey(d),
      value: reports.filter((r) => dayKey(r.created) === dayKey(d)).length,
    };
  });
  const totalMetric = (key) => reports.reduce((n, r) => n + (Number(r.summary?.[key]) || 0), 0);

  return (
    <main className={"wsShell " + (sidebarOpen ? "" : "is-collapsed")}>
      <header className="workHeader">
        <button
          type="button"
          className="icon"
          onClick={() => setSidebarOpen((o) => !o)}
          aria-label="Toggle sidebar"
        >
          {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
        </button>
        <Brand />
        <div className="row gap push">
          {aiHealth && (
            <span className="aiHealthChip"><i data-state={aiHealth.planner === "Available" && (aiHealth.executor || aiHealth.manager) === "Available" ? "Available" : "Unavailable"} /> AI {aiHealth.planner === "Available" && (aiHealth.executor || aiHealth.manager) === "Available" ? "Available" : "Unavailable"}</span>
          )}
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          {data?.user && (
            <a href="/profile" className="userChip" title={data.user.email || "Account profile"} aria-label="Account profile">
              {data.user.image ? (
                <img src={data.user.image} alt="" className="avatar" />
              ) : (
                <span className="avatarFallback">
                  {(data.user.name || data.user.email || "U")[0].toUpperCase()}
                </span>
              )}
              <span className="userMeta wideOnly">
                <strong>{data.user.name || "Developer"}</strong>
                <small>{data.user.email}</small>
              </span>
            </a>
          )}
        </div>
      </header>

      <div className="wsBody">
        <aside className="wsSidebar" aria-label="Main navigation">
          {MAIN_NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={"wsNavItem " + (nav === id ? "active" : "")}
              onClick={() => setNav(id)}
            >
              <Icon size={16} />
              <span className="wsNavLabel">{label}</span>
            </button>
          ))}
        </aside>

        <section className="wsContent flow">
          {msg && !modal.current?.open && (
            <div className="alert" role="alert">{msg}</div>
          )}

          {!data ? (
            <div className="surface pad dim">Loading your WingOS workspace…</div>
          ) : (
            <>
              {/* OVERVIEW */}
              {nav === "overview" && (
                <div className="flow">
                  <div className="row spread wrap gap">
                    <div>
                      <h1>Overview</h1>
                      <p className="hint" style={{ marginTop: 2 }}>
                        Select a project to inspect DOM, network waterfall, Core Web Vitals, SEO, source code, and SDK monitoring.
                      </p>
                    </div>
                    <div className="row gap">
                      <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}>
                        <FolderOpen size={15} /> Inspect Folder
                      </button>
                      <button type="button" className="btn small" onClick={() => openModal("new")}>
                        <Plus size={15} /> New Project
                      </button>
                    </div>
                  </div>

                  <form
                    className="urlLine"
                    onSubmit={(e) => {
                      e.preventDefault();
                      openModal("url");
                    }}
                  >
                    <Globe size={18} />
                    <input
                      aria-label="Website URL"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      maxLength={1800}
                      placeholder="Quick inspect: enter an HTTPS or localhost URL…"
                      required
                    />
                    <button type="submit" disabled={busy}>
                      Analyze <ArrowRight size={15} />
                    </button>
                  </form>

                  <div className="steps">
                    {[
                      ["Projects", projects.length],
                      ["Saved Reports", reports.length],
                      ["Recorded Requests", totalMetric("requests")],
                      ["Failed Requests", totalMetric("failed")],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <small>{k}</small>
                        <strong>{v}</strong>
                      </div>
                    ))}
                  </div>

                  {reports.length > 0 && (
                    <div className="plotPair">
                      <Plot
                        title="Saved reports"
                        unit="7 days"
                        rows={days}
                        empty={!days.some((d) => d.value) ? "No reports saved this week." : ""}
                      />
                      <Plot
                        title="Request failures"
                        unit="latest reports"
                        rows={reports.slice(0, 8).reverse().map((r, i) => ({
                          label: i + 1,
                          detail: r.label,
                          value: Number(r.summary?.failed) || 0,
                          bad: true,
                        }))}
                        empty=""
                      />
                    </div>
                  )}

                  <div className="row spread">
                    <h2>Recent Projects</h2>
                    <button type="button" className="textLink" onClick={() => setNav("projects")}>
                      View all ({projects.length}) <ArrowRight size={14} />
                    </button>
                  </div>

                  {projects.length ? (
                    <div className="libraryGrid">
                      {projects.slice(0, 4).map((p) => (
                        <article key={p.id}>
                          <button type="button" className="openProject" onClick={() => enterProject(p)}>
                            <div className="row gap">
                              <Box className="orange" size={20} />
                              <span className={"envBadge " + (p.envType || "local")}>{p.envType || "local"}</span>
                            </div>
                            <h3>{p.name}</h3>
                          {p.updated && <small>Updated {new Date(p.updated).toLocaleString()}</small>}
                          <span className="wingActivity">{days.map(d => {
                            const count = reports.filter(r => r.projectId === p.id && dayKey(r.created) === d.detail).length;
                            return <i key={d.detail} data-active={count > 0} title={d.detail + " · " + count + " saved reports"} />;
                          })}</span>
                          <small>Saved report activity · last 7 days</small>
                            {p.url && <p className="mono dim">{p.url}</p>}
                            {p.repo && <p className="mono dim" style={{ fontSize: 11 }}>{p.repo}</p>}
                            <span className="textLink">Open workspace <ArrowRight size={14} /></span>
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty">
                      <Globe size={34} className="orange" />
                      <h2>Create your first project</h2>
                      <p>Attach a URL, GitHub repository, or local folder to run real inspections.</p>
                    </div>
                  )}
                </div>
              )}

              {/* PROJECTS */}
              {nav === "projects" && (
                <div className="flow">
                  <div className="row spread wrap gap">
                    <h1>Projects</h1>
                    <div className="row gap wrap">
                      <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}>
                        <FolderOpen size={15} /> Inspect Folder
                      </button>
                      <button type="button" className="btn small secondary" onClick={() => openModal("repo")}>
                        <FolderCode size={15} /> Import Repo
                      </button>
                      <button type="button" className="btn small" onClick={() => openModal("new")}>
                        <Plus size={15} /> Add Project
                      </button>
                    </div>
                  </div>

                  {projects.length > 0 && (
                    <>
                      <div className="projectFilters row spread gap wrap">
                        <div className="searchBox">
                          <Search size={15} className="dim" />
                          <input
                            placeholder="Search projects, URLs, or repos…"
                            value={filterText}
                            onChange={(e) => setFilterText(e.target.value)}
                          />
                        </div>
                        <div className="row gap wrap">
                          {["all", "local", "staging", "production"].map((env) => (
                            <button
                              key={env}
                              type="button"
                              className={"pillBtn " + (envFilter === env ? "active" : "")}
                              onClick={() => setEnvFilter(env)}
                            >
                              {env === "all" ? "All" : env}
                            </button>
                          ))}
                        </div>
                      </div>
                      {searchMeta && (
                        <div className="row spread wrap gap mono dim" style={{ fontSize: 11 }}>
                          <span>
                            {filtered.length} project{filtered.length === 1 ? "" : "s"}
                            {searchMeta.reports?.length ? ` · ${searchMeta.reports.length} matching report(s)` : ""}
                          </span>
                          <span>
                            {typeof searchMeta.timingMs === "number" ? `${searchMeta.timingMs} ms` : ""}
                            {searchMeta.usesIndex ? " · Indexed query" : ""}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="libraryGrid">
                    {filtered.map((p) => (
                      <article key={p.id}>
                        <button type="button" className="openProject" onClick={() => enterProject(p)}>
                          <div className="row gap">
                            <Box className="orange" size={20} />
                            <span className={"envBadge " + (p.envType || "local")}>{p.envType || "local"}</span>
                          </div>
                          <h3>{p.name}</h3>
                          {p.updated && <small>Updated {new Date(p.updated).toLocaleString()}</small>}
                          <span className="wingActivity">{days.map(d => {
                            const count = reports.filter(r => r.projectId === p.id && dayKey(r.created) === d.detail).length;
                            return <i key={d.detail} data-active={count > 0} title={d.detail + " · " + count + " saved reports"} />;
                          })}</span>
                          <small>Saved report activity · last 7 days</small>
                          {p.url && <p className="mono dim">{p.url}</p>}
                          {p.repo && <p className="mono dim" style={{ fontSize: 11 }}>{p.repo}</p>}
                          <span className="textLink">Open workspace <ArrowRight size={14} /></span>
                        </button>
                        <div className="cardActions">
                          <button type="button" className="icon" aria-label={`Edit ${p.name}`} onClick={() => openModal("edit", p)}>
                            <Pencil size={14} />
                          </button>
                          <button type="button" className="icon" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* OTHER TOOLS */}
              {nav === "tools" && (
                <div className="flow">
                  <div>
                    <h1>Other Tools</h1>
                    <p className="hint">Independent utility branches separated from the main project debugging dashboard.</p>
                  </div>
                  <div className="branchCards">
                    <a href="/browser" className="surface branchCard">
                      <Compass size={26} className="orange" />
                      <h3>Fullscreen Browser</h3>
                      <p>Google Programmable Search paired with live Chromium streaming (no iframe for websites), suggestions, history, and AI chat.</p>
                      <span className="textLink">Open Browser <ArrowRight size={15} /></span>
                    </a>
                    <a href="/youtube" className="surface branchCard">
                      <MonitorPlay size={26} className="orange" />
                      <h3>YouTube Hub</h3>
                      <p>Search embeddable tutorials and videos, watch in theater mode, manage a persistent watch queue, and run configured downloads.</p>
                      <span className="textLink">Open YouTube Hub <ArrowRight size={15} /></span>
                    </a>
                  </div>

                  <section className="surface pad flow">
                    <div className="row spread">
                      <h3 className="row gap"><Newspaper size={16} className="orange" /> Tech &amp; World News Feed</h3>
                      <button type="button" className="btn small secondary" disabled={newsBusy || !data.providers?.news} onClick={loadNews}>
                        {newsBusy ? "Loading…" : "Fetch Latest News"}
                      </button>
                    </div>
                    {newsArticles.length > 0 ? (
                      <div className="newsMiniList">
                        {newsArticles.map((a, i) => (
                          <a key={i} href={a.link} target="_blank" rel="noreferrer" className="newsMiniItem">
                            <strong>{a.title}</strong>
                            <span className="mono dim">{a.source}</span>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="hint">Fetch live headlines on demand (server-side proxy; no keys exposed).</p>
                    )}
                  </section>
                </div>
              )}

              {/* SETTINGS */}
              {nav === "settings" && (
                <div className="flow">
                  <h1>Settings</h1>
                  <div className="twoColCharts">
                    <section className="surface pad flow">
                      <h3>Appearance</h3>
                      <p className="hint">Switch between dark developer workspace and clean light mode.</p>
                      <button type="button" className="btn small secondary" onClick={toggleTheme} style={{ width: "fit-content" }}>
                        {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                        Switch to {theme === "dark" ? "Light" : "Dark"} Theme
                      </button>
                    </section>

                    <section className="surface pad flow">
                      <h3>Account</h3>
                      <p className="mono">{data.user?.name} ({data.user?.email})</p>
                      <button
                        type="button"
                        className="btn small secondary"
                        style={{ width: "fit-content" }}
                        onClick={async () => {
                          await api("auth/sign-out", {});
                          location.replace("/");
                        }}
                      >
                        <LogOut size={14} /> Sign Out
                      </button>
                    </section>
                  </div>

                  <section className="surface pad flow">
                    <div className="row spread wrap gap">
                      <h3 className="row gap"><Sparkles size={16} className="orange" /> AI Planner &amp; Executor Health</h3>
                      <button type="button" className="btn small secondary" onClick={() => refreshHealth(true)}>
                        <RefreshCw size={13} /> Re-check Live Health
                      </button>
                    </div>
                    <div className="kvGrid mono">
                      <div>
                        <span>AI Planner</span>
                        <strong>{aiHealth?.planner || "Checking…"}</strong>
                        <small className="dim">{aiHealth?.details?.planner?.model || ""} {aiHealth?.details?.planner?.reason || ""}</small>
                      </div>
                      <div>
                        <span>AI Executor</span>
                        <strong>{aiHealth?.executor || aiHealth?.manager || "Checking…"}</strong>
                        <small className="dim">{aiHealth?.details?.executor?.model || ""} {aiHealth?.details?.executor?.reason || ""}</small>
                      </div>
                      <div>
                        <span>Browser Worker (CDP)</span>
                        <strong>{browserStatus?.available ? "Available" : "Unavailable"}</strong>
                        <small className="dim">{browserStatus?.label || ""}</small>
                      </div>
                    </div>
                  </section>

                  {data.user?.isAdmin && <AdminApiHealthCenter />}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <input hidden ref={folderRef} type="file" multiple webkitdirectory="" onChange={importLocalFolder} />

      <dialog
        className="newProject"
        ref={modal}
        onClose={() => { setMsg(""); setMode(""); }}
        aria-label={mode === "repo" ? "Import repository" : "Project dialog"}
      >
        <div className="row spread">
          <h2>
            {mode === "repo"
              ? editing ? `Import into ${editing.name}` : "Import repository"
              : mode === "url" ? "Analyze URL" : editing ? "Edit project" : "New project"}
          </h2>
          <button type="button" className="icon" aria-label="Close" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </div>

        {mode === "repo" && (
          <>
            <p>Select a connected GitHub repository or paste a repository slug.</p>
            {repos && !repos.connected && (
              <button type="button" className="btn full secondary" disabled={busy} onClick={() => connectGitHub()}>
                Connect GitHub
              </button>
            )}
            {repos?.connected && (
              <>
                {!repos.privateAccess && (
                  <details>
                    <summary>Include private repositories</summary>
                    <p className="hint">GitHub OAuth grants repo access for reading private code. Use Inspect Folder to keep code local.</p>
                    <button type="button" className="btn small secondary" disabled={busy} onClick={() => connectGitHub(true)}>
                      Review permissions on GitHub
                    </button>
                  </details>
                )}
                <input type="search" placeholder="Filter repositories" value={repoFilter} onChange={(e) => setRepoFilter(e.target.value)} />
                <div className="repoList">
                  {(repos.repos || [])
                    .filter((r) => r.name.toLowerCase().includes(repoFilter.trim().toLowerCase()))
                    .map((r) => (
                      <button
                        type="button"
                        key={r.name}
                        onClick={() => {
                          const f = modal.current?.querySelector("form");
                          if (f?.elements?.repo) { f.elements.repo.value = r.name; f.elements.repo.focus(); }
                        }}
                      >
                        {r.name} · {r.branch}{r.private ? " · Private" : ""}
                      </button>
                    ))}
                </div>
              </>
            )}
          </>
        )}

        <form key={mode + (editing?.id || "") + urlInput} onSubmit={saveProject}>
          <label hidden={mode === "url"}>
            GitHub repository {mode !== "repo" && "(optional)"}
            <input name="repo" required={mode === "repo"} maxLength={160} defaultValue={editing?.repo || ""} placeholder="owner/repository" />
          </label>
          <label>
            Website or localhost URL {mode !== "url" && "(optional)"}
            <input name="url" required={mode === "url"} maxLength={1800} defaultValue={editing?.url ?? (mode === "url" ? urlInput : "")} placeholder="http://localhost:5173 or https://example.com" />
          </label>
          <label>
            Project name
            <input autoFocus={mode === "new"} name="name" required={mode === "new"} maxLength={64} defaultValue={editing?.name || ""} placeholder="Acme App" />
          </label>
          <label>
            Environment
            <select name="envType" defaultValue={editing?.envType || "local"}>
              <option value="local">Local (localhost / dev server)</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </label>
          <label>
            Description (optional)
            <input name="description" maxLength={240} defaultValue={editing?.description || ""} placeholder="Short description" />
          </label>
          {!editing && (
            <label className="check">
              <input name="allowed" type="checkbox" required /> I own this app or have permission to inspect it.
            </label>
          )}
          {msg && <div className="alert" role="alert">{msg}</div>}
          <button type="submit" className="btn full" disabled={busy}>
            {mode === "new" ? "Create project" : mode === "repo" ? "Import and analyze" : editing ? "Save changes" : "Create and analyze"}
          </button>
        </form>
      </dialog>
    </main>
  );
}
