"use client";
import { useEffect, useRef, useState } from "react";
import {
  House,
  Layers,
  ChartNoAxesCombined,
  Plug,
  PanelsTopLeft,
  FolderOpen,
  GitBranch,
  ArrowRight,
  LogOut,
  Pencil,
  Trash2,
  X,
  BookOpen,
  Globe,
  Search,
} from "lucide-react";
import { Brand } from "../../components/Brand";
import { Agents, Plot } from "../../components/Diagnostics";
import Workspace from "../../components/Workspace";
import { api } from "../../lib/api.mjs";
import { target } from "../../lib/inspect.mjs";
import { fromFolder } from "../../lib/source.mjs";

const sections = [
  ["Home", House],
  ["Projects", Layers],
  ["Reports", ChartNoAxesCombined],
  ["Integrations", Plug],
];
const integrations = {
  github: "GitHub OAuth",
  google: "Google OAuth",
  groqPlanner: "Groq Planner",
  groqWriter: "Groq Manager",
  postman: "RapidAPI Postman",
  news: "RapidAPI News",
  youtubeData: "YouTube Data",
  youtubeDownloadReady: "YouTube downloads",
};
const dayKey = (d) => new Date(d).toDateString();

export default function Dashboard() {
  const [data, setData] = useState(null),
    [reports, setReports] = useState([]),
    [section, setSection] = useState("Home");
  const [active, setActive] = useState(null),
    [editing, setEditing] = useState(null),
    [url, setUrl] = useState(""),
    [query, setQuery] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [repos, setRepos] = useState(null),
    [mode, setMode] = useState("");
  const modal = useRef(null),
    folder = useRef(null);
  const fail = (e) => {
    if (e.status === 401) location.replace("/login?next=/workspace");
    else setError(e.message);
  };
  const historyList = () =>
    api("history")
      .then((x) => setReports(x.reports))
      .catch(fail);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    api("projects")
      .then((x) => {
        setData(x);
        const found = x.projects.find((p) => p.id === params.get("project"));
        if (found) setActive(found);
        if (params.get("connection") === "failed")
          setError(
            "GitHub connection failed. Use the same verified email as your WingOS account.",
          );
        if (params.get("import") === "github") {
          history.replaceState({}, "", "/workspace");
          open("repo");
        }
      })
      .catch(fail);
    historyList();
  }, []);
  async function run(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  function enter(p, tab, report) {
    setActive({ ...p, tab, report });
    if (!p.localOnly)
      history.replaceState({}, "", "/workspace?project=" + p.id);
  }
  function exit() {
    setActive(null);
    setError("");
    history.replaceState({}, "", "/workspace");
    historyList();
  }
  async function listRepos(page = 1) {
    const x = await api("github/repos?page=" + page);
    setRepos((old) => ({
      ...x,
      page,
      repos: [...(page === 1 ? [] : old.repos), ...(x.repos || [])],
    }));
  }
  function open(type, p = null) {
    modal.current.querySelector("form")?.reset();
    setEditing(p);
    setMode(type);
    setError("");
    setRepos(null);
    modal.current.showModal();
    if (type === "repo") run(() => listRepos());
  }
  function connect() {
    run(async () => {
      const { url } = await api("auth/link-social", {});
      if (new URL(url).origin !== "https://github.com")
        throw Error("Could not connect to GitHub.");
      location.assign(url);
    });
  }
  function save(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const clean = f.url.trim() ? target(f.url) : "";
      if (!clean && !f.repo.trim()) throw Error("Provide a URL or repository.");
      const payload = {
        ...f,
        name:
          f.name.trim() ||
          f.repo.trim().split("/").filter(Boolean).pop() ||
          new URL(clean).hostname,
        url: clean,
        authorized: true,
      };
      const result = await api(
        editing ? "projects/" + editing.id : "projects",
        payload,
        editing ? "PATCH" : "POST",
      );
      setData((prev) => ({
        ...prev,
        projects: [result, ...prev.projects.filter((p) => p.id !== result.id)],
      }));
      modal.current.close();
      setUrl("");
      enter(result);
    });
  }
  function remove(p) {
    if (!confirm("Delete " + p.name + " and its saved reports?")) return;
    run(async () => {
      await api("projects/" + p.id, null, "DELETE");
      setData({
        ...data,
        projects: data.projects.filter((x) => x.id !== p.id),
      });
      historyList();
    });
  }
  function importFiles(e) {
    const files = Array.from(e.target.files);
    e.target.value = "";
    if (!files.length) return;
    run(async () =>
      enter(
        {
          id: crypto.randomUUID(),
          localOnly: true,
          name: files[0].webkitRelativePath.split("/")[0],
          url: "",
          repo: "",
          initialCode: await fromFolder(files),
        },
        "Source Code",
      ),
    );
  }
  if (active && data)
    return (
      <Workspace project={active} providers={data.providers} onExit={exit} />
    );
  const projects = data?.projects || [];
  const filtered = projects.filter((p) =>
    [p.name, p.repo, p.url]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return {
      label: d.toLocaleDateString("en", { weekday: "short" }),
      detail: dayKey(d),
      value: reports.filter((r) => dayKey(r.created) === dayKey(d)).length,
    };
  });
  const totals = (key) =>
    reports.reduce((n, r) => n + (Number(r.summary?.[key]) || 0), 0);
  return (
    <main className="control">
      <header>
        <Brand />
        <span className="trail">/ &nbsp; Workspace</span>
        <div className="push">{data && <Agents />}</div>
      </header>
      <aside>
        <div className="identity">
          <small>Workspace</small>
          <strong>{data?.user?.name || "Personal"}</strong>
        </div>
        {sections.map(([key, I]) => (
          <button
            key={key}
            aria-current={section === key ? "page" : undefined}
            onClick={() => {
              setSection(key);
              setQuery("");
              setError("");
            }}
          >
            <I size={17} />
            {key}
          </button>
        ))}
        <div className="navFoot" />
        <a href="/guide">
          <BookOpen size={17} />
          Guide
        </a>
        <button
          onClick={() =>
            run(async () => {
              await api("auth/sign-out", {});
              location.replace("/");
            })
          }
        >
          <LogOut size={17} />
          Log out
        </button>
        <a href="/tools">
          <PanelsTopLeft size={17} />
          Tools
        </a>
      </aside>
      <section className="controlBody">
        <div className="row spread gap wrap">
          <h1>{section}</h1>
          <div className="row gap wrap">
            <button
              className="btn"
              disabled={!data || busy}
              onClick={() => open("repo")}
            >
              <GitBranch size={16} />
              Import repo
            </button>
            <button
              className="btn secondary"
              disabled={!data || busy}
              onClick={() => folder.current.click()}
            >
              <FolderOpen size={16} />
              Import folder
            </button>
            <input
              hidden
              ref={folder}
              type="file"
              multiple
              webkitdirectory=""
              onChange={importFiles}
            />
          </div>
        </div>
        {error && !modal.current?.open && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        {busy && <p role="status">Working…</p>}
        {!data && !error && <p>Loading workspace…</p>}
        {data && (
          <>
            {["Home", "Projects"].includes(section) && (
              <>
                <form
                  className="urlLine"
                  onSubmit={(e) => {
                    e.preventDefault();
                    open("url");
                  }}
                >
                  <Globe size={18} />
                  <input
                    aria-label="Website URL"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    maxLength={1800}
                    placeholder="Enter a website or API URL"
                    required
                  />
                  <button disabled={busy}>
                    Analyze <ArrowRight size={15} />
                  </button>
                </form>
                {section === "Home" && (
                  <>
                    <div className="steps">
                      {[
                        ["Projects", projects.length],
                        ["Reports", reports.length],
                        ["Recorded requests", totals("requests")],
                        ["Failed requests", totals("failed")],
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
                        empty={
                          !days.some((d) => d.value)
                            ? "No reports saved this week."
                            : ""
                        }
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
                        empty={
                          !reports.length
                            ? "Save a project snapshot to start tracking."
                            : ""
                        }
                      />
                    </div>
                    <p className="hint">
                      Activity uses up to 100 recent saved reports. Repeated
                      snapshots can include the same requests.
                    </p>
                  </>
                )}
                <div className="row spread gap wrap">
                  <h2>
                    {section === "Home" ? "Recent projects" : "All projects"}
                  </h2>
                  <div className="searchBox row gap">
                    <Search size={16} />
                    <input
                      aria-label="Filter projects"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter projects"
                    />
                  </div>
                </div>
                <div className="sheet">
                  {filtered.slice(0, section === "Home" ? 6 : 100).map((p) => (
                    <div key={p.id}>
                      <button className="itemName" onClick={() => enter(p)}>
                        <strong>{p.name}</strong>
                        <small>{p.url || p.repo}</small>
                      </button>
                      <span className="envBadge">{p.envType}</span>
                      <button
                        aria-label={"Edit " + p.name}
                        onClick={() => open("edit", p)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        aria-label={"Delete " + p.name}
                        onClick={() => remove(p)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {!filtered.length && (
                    <p>
                      {query
                        ? "No matching projects."
                        : "Add a URL or import a repository above. Local folders stay in this tab."}
                    </p>
                  )}
                </div>
              </>
            )}
            {section === "Reports" && (
              <div className="sheet">
                {!reports.length && (
                  <p>Open a project and choose Save to keep a report.</p>
                )}
                {reports.map((r) => {
                  const project = projects.find((p) => p.id === r.projectId);
                  return (
                    <div key={r.id}>
                      <button
                        className="itemName"
                        disabled={!project}
                        onClick={() => enter(project, "Overview", r.id)}
                      >
                        <strong>{r.label}</strong>
                        <small>
                          {project?.name} ·{" "}
                          {new Date(r.created).toLocaleString()}
                        </small>
                      </button>
                      <span>{r.summary?.failed || 0} failed</span>
                      <ArrowRight size={16} />
                    </div>
                  );
                })}
              </div>
            )}
            {section === "Integrations" && (
              <>
                <p>
                  Configuration shows which services have server credentials.
                  The top bar checks AI model availability separately.
                </p>
                <div className="sheet">
                  {Object.entries(integrations).map(([key, name]) => (
                    <div key={key}>
                      <strong className="itemName">{name}</strong>
                      {data.providers[key] ? "Configured" : "Not configured"}
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </section>
      <dialog
        className="newProject"
        ref={modal}
        onClose={() => {
          setError("");
          setMode("");
        }}
      >
        <div className="row spread">
          <h2>
            {editing
              ? "Edit project"
              : mode === "repo"
                ? "Import repository"
                : "Analyze URL"}
          </h2>
          <button aria-label="Close" onClick={() => modal.current.close()}>
            <X size={18} />
          </button>
        </div>
        {mode === "repo" && (
          <>
            <p>
              Choose a public GitHub repository or paste its address. For
              private code, use Import folder.
            </p>
            {!repos && busy && <p>Checking GitHub connection…</p>}
            {repos && !repos.connected && (
              <button
                className="btn full secondary"
                disabled={busy}
                onClick={connect}
              >
                Connect GitHub
              </button>
            )}
            {repos?.connected && (
              <div className="repoList">
                {repos.repos.map((r) => (
                  <button
                    key={r.name}
                    onClick={() => {
                      const f = modal.current.querySelector("form");
                      f.elements.repo.value = r.name;
                      f.elements.namedItem("name").value = r.name.split("/")[1];
                    }}
                  >
                    {r.name} · {r.branch}
                  </button>
                ))}
                {!repos.repos.length && <p>No public repositories found.</p>}
                {repos.more && (
                  <button
                    disabled={busy}
                    onClick={() => run(() => listRepos(repos.page + 1))}
                  >
                    Load more
                  </button>
                )}
              </div>
            )}
          </>
        )}
        <form key={mode + (editing?.id || "") + url} onSubmit={save}>
          <label>
            GitHub repository {mode !== "repo" && "(optional)"}
            <input
              name="repo"
              defaultValue={editing?.repo || ""}
              required={mode === "repo"}
              placeholder="owner/repository"
              maxLength={160}
            />
          </label>
          <label>
            Website URL {mode !== "url" && "(optional)"}
            <input
              name="url"
              defaultValue={editing?.url ?? (mode === "url" ? url : "")}
              required={mode === "url"}
              maxLength={1800}
              placeholder="https://example.com"
            />
          </label>
          <label>
            Project name
            <input
              name="name"
              placeholder="Use site or repository name"
              maxLength={64}
              defaultValue={editing?.name || ""}
            />
          </label>
          <label>
            Environment
            <select
              name="envType"
              defaultValue={editing?.envType || "production"}
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="local">Local</option>
            </select>
          </label>
          <label>
            Description
            <input
              name="description"
              maxLength={240}
              defaultValue={editing?.description || ""}
            />
          </label>
          <label className="check">
            <input required type="checkbox" />I have permission to inspect these
            sources.
          </label>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          <button className="btn full" disabled={busy}>
            {editing ? "Save changes" : "Create and analyze"}
          </button>
        </form>
      </dialog>
    </main>
  );
}
