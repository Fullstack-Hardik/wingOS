"use client";
import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  Plus,
  Box,
  Trash2,
  X,
  Globe,
  Pencil,
  Search,
  FolderCode,
  FolderOpen,
} from "lucide-react";
import { Backdrop } from "../../components/Brand";
import { TopNav } from "../../components/TopNav";
import { Agents, Plot } from "../../components/Diagnostics";
import { api } from "../../lib/api.mjs";
import { target } from "../../lib/inspect.mjs";
import { fromFolder } from "../../lib/source.mjs";
import { Spotlight } from "../../components/Spotlight";
import Workspace from "../../components/Workspace";

const dayKey = (d) => new Date(d).toDateString();

export default function ProjectsPage() {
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
  const modal = useRef(null);
  const folderRef = useRef(null);

  const loadHistory = () =>
    api("history")
      .then((x) => setReports(x.reports || []))
      .catch(() => {});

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

  if (active && data) {
    return (
      <Workspace
        key={`${active.id}:${active.updated || ""}:${active.repo || ""}:${active.initialCode ? "loaded" : "start"}`}
        onImport={() => openModal("repo", active)}
        project={active}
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
  const totalMetric = (key) =>
    reports.reduce((n, r) => n + (Number(r.summary?.[key]) || 0), 0);

  return (
    <main className="projectList">
      <Backdrop />
      <TopNav active="studio" user={data?.user} right={data ? <Agents /> : null} />

      <section className="projectPanel">
        {msg && !modal.current?.open && (
          <div className="alert" role="alert">
            {msg}
          </div>
        )}

        {!data ? (
          <p className="dim">{msg ? "" : "Opening your WingOS Studio…"}</p>
        ) : (
          <>
            <div className="row spread gap stack">
              <div>
                <div className="label">
                  <Box size={15} /> WingOS Debug Studio
                </div>
                <h1>Projects</h1>
              </div>
              <div className="row gap wrap">
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => folderRef.current?.click()}
                >
                  <FolderOpen size={17} /> Inspect folder
                </button>
                <button className="btn secondary" onClick={() => openModal("repo")}>
                  <FolderCode size={17} /> Import repo
                </button>
                <button className="btn" onClick={() => openModal("new")}>
                  <Plus size={17} /> Add project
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
              <button disabled={busy}>
                Analyze <ArrowRight size={15} />
              </button>
            </form>

            {projects.length > 0 && (
              <>
                <div className="projectFilters row spread gap stack">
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
                        className={"pillBtn " + (envFilter === env ? "active" : "")}
                        onClick={() => setEnvFilter(env)}
                      >
                        {env === "all" ? "All" : env}
                      </button>
                    ))}
                  </div>
                </div>
                {searchMeta && (
                  <div className="row spread wrap gap mono dim" style={{ fontSize: 11, marginTop: 8 }}>
                    <span>
                      {filtered.length} matching project{filtered.length === 1 ? "" : "s"}
                      {searchMeta.reports?.length
                        ? ` · ${searchMeta.reports.length} matching report${searchMeta.reports.length === 1 ? "" : "s"}`
                        : ""}
                    </span>
                    <span>
                      {typeof searchMeta.timingMs === "number" ? `${searchMeta.timingMs} ms` : ""}
                      {searchMeta.usesIndex ? " · Indexed query" : ""}
                    </span>
                  </div>
                )}
              </>
            )}

            {!projects.length ? (
              <div className="empty">
                <Globe size={38} className="orange" />
                <h2>Start with a URL, GitHub repo, or local folder</h2>
                <p>Inspect a running app or map routes in code. You can attach multiple sources to one project.</p>
              </div>
            ) : !filtered.length ? (
              <p className="hint" style={{ marginTop: 24 }}>
                No projects match your current filter.
              </p>
            ) : (
              <div className="libraryGrid">
                {filtered.map((p) => (
                  <article key={p.id}>
                    <Spotlight size={320} />
                    <button className="openProject" onClick={() => enterProject(p)}>
                      <div className="row gap">
                        <Box className="orange" size={22} />
                        <span className={"envBadge " + (p.envType || "local")}>
                          {p.envType || "local"}
                        </span>
                      </div>
                      <h3>{p.name}</h3>
                      {p.url && <p className="mono dim">{p.url}</p>}
                      {p.repo && <p className="mono dim" style={{ fontSize: 11 }}>{p.repo}</p>}
                      <span className="textLink">
                        Open studio <ArrowRight size={15} />
                      </span>
                    </button>
                    <div className="cardActions">
                      <button
                        className="icon"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => openModal("edit", p)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon"
                        aria-label={`Delete ${p.name}`}
                        onClick={() => remove(p)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {reports.length > 0 && (
              <details className="flow" style={{ marginTop: 28 }}>
                <summary className="label" style={{ cursor: "pointer" }}>
                  Recent Workspace Activity ({reports.length} saved reports · {totalMetric("failed")} failed reqs)
                </summary>
                <div className="steps" style={{ marginTop: 14 }}>
                  {[
                    ["Projects", projects.length],
                    ["Reports", reports.length],
                    ["Recorded requests", totalMetric("requests")],
                    ["Failed requests", totalMetric("failed")],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <small>{k}</small>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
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
                    rows={reports
                      .slice(0, 8)
                      .reverse()
                      .map((r, i) => ({
                        label: i + 1,
                        detail: r.label,
                        value: Number(r.summary?.failed) || 0,
                        bad: true,
                      }))}
                    empty=""
                  />
                </div>
                <div className="sheet">
                  {reports.slice(0, 12).map((r) => {
                    const parent = projects.find((p) => p.id === r.projectId);
                    return (
                      <div key={r.id}>
                        <button
                          className="itemName"
                          disabled={!parent}
                          onClick={() => enterProject(parent, "Overview", r.id)}
                        >
                          <strong>{r.label}</strong>
                          <small>
                            {parent?.name || "Deleted"} · {new Date(r.created).toLocaleString()}
                          </small>
                        </button>
                        <span className="mono dim">{r.summary?.failed || 0} failed</span>
                        <ArrowRight size={15} />
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
          </>
        )}
      </section>

      <input
        hidden
        ref={folderRef}
        type="file"
        multiple
        webkitdirectory=""
        onChange={importLocalFolder}
      />

      <dialog
        className="newProject"
        ref={modal}
        onClose={() => {
          setMsg("");
          setMode("");
        }}
        aria-label={mode === "repo" ? "Import repository" : editing ? "Edit project" : "Project dialog"}
      >
        <div className="row spread">
          <h2>
            {mode === "repo"
              ? editing
                ? `Import into ${editing.name}`
                : "Import repository"
              : mode === "url"
                ? "Analyze URL"
                : editing
                  ? "Edit project"
                  : "New project"}
          </h2>
          <button
            className="icon"
            aria-label="Close"
            onClick={() => modal.current?.close()}
          >
            <X />
          </button>
        </div>

        {mode === "repo" && (
          <>
            <p>Select one of your connected GitHub repositories or paste a public slug.</p>
            {!repos && busy && <p className="hint">Checking GitHub connection…</p>}
            {repos && !repos.connected && (
              <button
                type="button"
                className="btn full secondary"
                disabled={busy}
                onClick={() => connectGitHub()}
              >
                Connect GitHub
              </button>
            )}
            {repos?.connected && (
              <>
                {!repos.privateAccess && (
                  <details>
                    <summary>Include private repositories</summary>
                    <p className="hint">
                      GitHub OAuth grants repo access for reading private code. Prefer Inspect folder to keep code local.
                    </p>
                    <button
                      type="button"
                      className="btn small secondary"
                      disabled={busy}
                      onClick={() => connectGitHub(true)}
                    >
                      Review permissions on GitHub
                    </button>
                  </details>
                )}
                <input
                  type="search"
                  placeholder="Filter loaded repositories"
                  value={repoFilter}
                  onChange={(e) => setRepoFilter(e.target.value)}
                />
                <div className="repoList">
                  {(repos.repos || [])
                    .filter((r) => r.name.toLowerCase().includes(repoFilter.trim().toLowerCase()))
                    .map((r) => (
                      <button
                        type="button"
                        key={r.name}
                        onClick={() => {
                          const f = modal.current?.querySelector("form");
                          if (f?.elements?.repo) {
                            f.elements.repo.value = r.name;
                            f.elements.repo.focus();
                          }
                        }}
                      >
                        {r.name} · {r.branch}
                        {r.private ? " · Private" : ""}
                      </button>
                    ))}
                  {!repos.repos?.length && <p className="hint" style={{ padding: 10 }}>No accessible repositories found.</p>}
                  {repos.more && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTask(() => listRepos((repos.page || 1) + 1))}
                    >
                      Load more
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}

        <form key={mode + (editing?.id || "") + urlInput} onSubmit={saveProject}>
          <label hidden={mode === "url"}>
            GitHub repository {mode !== "repo" && "(optional)"}
            <input
              name="repo"
              required={mode === "repo"}
              maxLength={160}
              defaultValue={editing?.repo || ""}
              placeholder="owner/repository"
            />
          </label>
          <label>
            Website or localhost URL {mode !== "url" && "(optional)"}
            <input
              name="url"
              required={mode === "url"}
              maxLength={1800}
              defaultValue={editing?.url ?? (mode === "url" ? urlInput : "")}
              placeholder="http://localhost:5173 or https://example.com"
            />
          </label>
          <label>
            Project name
            <input
              autoFocus={mode === "new"}
              name="name"
              required={mode === "new"}
              maxLength={64}
              defaultValue={editing?.name || ""}
              placeholder="Acme API"
            />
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
            <input
              name="description"
              maxLength={240}
              defaultValue={editing?.description || ""}
              placeholder="Main storefront frontend & checkout API"
            />
          </label>
          {!editing && (
            <label className="check">
              <input name="allowed" type="checkbox" required /> I own this app or have permission to inspect it.
            </label>
          )}
          {msg && (
            <div className="alert" role="alert">
              {msg}
            </div>
          )}
          <button className="btn full" disabled={busy}>
            {mode === "new"
              ? "Create project"
              : mode === "repo"
                ? "Import and analyze"
                : editing
                  ? "Save changes"
                  : "Create and analyze"}
          </button>
        </form>
      </dialog>
    </main>
  );
}
