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
} from "lucide-react";
import { Backdrop } from "../../components/Brand";
import { TopNav } from "../../components/TopNav";
import { api } from "../../lib/api.mjs";
import { target } from "../../lib/inspect.mjs";
import { Spotlight } from "../../components/Spotlight";
import Workspace from "../../components/Workspace";

export default function ProjectsPage() {
  const [data, setData] = useState(null);
  const [active, setActive] = useState(null);
  const [editing, setEditing] = useState(null);
  const [filterText, setFilterText] = useState("");
  const [envFilter, setEnvFilter] = useState("all");
  const [searchMeta, setSearchMeta] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [repoFirst, setRepoFirst] = useState(false);
  const modal = useRef(null);

  useEffect(() => {
    api("projects")
      .then((res) => {
        setData(res);
        const pid = new URLSearchParams(location.search).get("project");
        if (pid) {
          const found = res.projects.find((p) => p.id === pid);
          if (found) setActive(found);
        }
      })
      .catch((e) => {
        if (e.status === 401 || /sign in/i.test(e.message)) {
          location.replace("/login?next=/workspace");
        } else {
          setMsg(e.message);
        }
      });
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

  function openProject(p) {
    setActive(p);
    const u = new URL(location.href);
    u.searchParams.set("project", p.id);
    history.replaceState({}, "", u.pathname + u.search);
  }

  function exitProject() {
    setActive(null);
    const u = new URL(location.href);
    u.searchParams.delete("project");
    history.replaceState({}, "", u.pathname);
  }

  function openCreateModal(repo = false) {
    setRepoFirst(repo);
    setEditing(null);
    setMsg("");
    modal.current.showModal();
  }

  function openEditModal(p) {
    setRepoFirst(!p.url);
    setEditing(p);
    setMsg("");
    modal.current.showModal();
  }

  async function saveProject(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg("");
    try {
      const fields = new FormData(form);
      const raw = fields.get("url").trim();
      const url = raw ? target(raw) : "";
      if (!url && !fields.get("repo").trim()) throw Error("Enter a URL or public GitHub repository.");
      if (url && new URL(url).origin === location.origin) {
        throw Error("Use a separate app or port from WingOS itself.");
      }
      const payload = {
        name: String(fields.get("name") || "").trim(),
        url,
        repo: String(fields.get("repo") || "").trim(),
        envType: String(fields.get("envType") || "local"),
        description: String(fields.get("description") || "").trim(),
        authorized: editing ? true : fields.has("allowed"),
      };
      if (editing) {
        const updated = await api(`projects/${editing.id}`, payload, "PATCH");
        setData((prev) => ({
          ...prev,
          projects: prev.projects.map((x) => (x.id === updated.id ? updated : x)),
        }));
        modal.current.close();
      } else {
        const created = await api("projects", payload, "POST");
        setData((prev) => ({ ...prev, projects: [created, ...prev.projects] }));
        form.reset();
        modal.current.close();
        openProject(created);
      }
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(p) {
    if (!confirm(`Delete project “${p.name}” and its saved snapshots?`)) return;
    try {
      await api("projects/" + p.id, null, "DELETE");
      setData((prev) => ({
        ...prev,
        projects: prev.projects.filter((x) => x.id !== p.id),
      }));
    } catch (err) {
      setMsg(err.message);
    }
  }

  if (active && data) {
    return (
      <Workspace
        key={active.id}
        project={active}
        onExit={exitProject}
        providers={data.providers || {}}
      />
    );
  }

  const urlField = (<label>
            Website or localhost URL
            <input
              name="url"
              required={!editing && !repoFirst}
              maxLength={1800}
              defaultValue={editing?.url || ""}
              placeholder="http://localhost:5173"
            />
          </label>);
  const repoField = (<label>
            Public GitHub repository
            <input
              name="repo" required={!editing && repoFirst}
              maxLength={160}
              defaultValue={editing?.repo || ""}
              placeholder="owner/repository"
            />
          </label>);
  const filtered =
    searchMeta?.projects ??
    (data?.projects || []).filter((p) => {
      const matchEnv = envFilter === "all" || (p.envType || "local") === envFilter;
      const q = filterText.toLowerCase();
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.url.toLowerCase().includes(q) ||
        (p.repo || "").toLowerCase().includes(q);
      return matchEnv && matchQ;
    });

  return (
    <main className="projectList">
      <Backdrop />
      <TopNav active="studio" user={data?.user} />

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
                <button className="btn secondary" onClick={() => openCreateModal(true)}>
                  <FolderCode size={17} /> Import repo
                </button>
                <button className="btn" onClick={() => openCreateModal()}>
                  <Plus size={17} /> Add URL
                </button>
              </div>
            </div>

            {data.projects.length > 0 && (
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

            {!data.projects.length ? (
              <div className="empty">
                <Globe size={38} className="orange" />
                <h2>Start with a URL or a repository</h2>
                <p>Inspect a running app or map routes in public GitHub code. You can connect both to one project.</p>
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
                    <button className="openProject" onClick={() => openProject(p)}>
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
                        onClick={() => openEditModal(p)}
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
          </>
        )}
      </section>

      <dialog
        className="newProject"
        ref={modal}
        onClose={() => setMsg("")}
        aria-label={editing ? "Edit project" : repoFirst ? "Import repository" : "Add URL"}
      >
        <div className="row spread">
          <h2>{editing ? "Edit project" : repoFirst ? "Import repository" : "Add URL"}</h2>
          <button
            className="icon"
            aria-label="Close"
            onClick={() => modal.current.close()}
          >
            <X />
          </button>
        </div>
        <p>Add one or both sources. Only inspect projects you own or have permission to test.</p>
        <form key={editing?.id || String(repoFirst)} onSubmit={saveProject}>
          <label>
            Project name
            <input
              autoFocus
              name="name"
              required
              maxLength={64}
              defaultValue={editing?.name || ""}
              placeholder="Acme API"
            />
          </label>
          {repoFirst ? <>{repoField}{urlField}</> : <>{urlField}{repoField}</>}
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
              <input name="allowed" type="checkbox" required /> I own this app or have
              permission to inspect it.
            </label>
          )}
          {msg && (
            <div className="alert" role="alert">
              {msg}
            </div>
          )}
          <button className="btn full" disabled={busy}>
            {editing ? "Save Changes" : "Create Project"} <ArrowRight size={16} />
          </button>
        </form>
      </dialog>
    </main>
  );
}
