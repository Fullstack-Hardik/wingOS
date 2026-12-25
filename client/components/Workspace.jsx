"use client";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  Waypoints,
  Send,
  GitBranch,
  Network,
  FolderCode,
  SquareTerminal,
  Gauge,
  ShieldCheck,
  Search,
  FileJson,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Box,
  ChevronRight,
  Upload,
  Save,
  Download,
  Loader2,
  Sun,
  Moon,
  Command,
  LayoutGrid,
} from "lucide-react";
import "dockview-react/dist/styles/dockview.css";
import Assistant from "./Assistant";
import { Brand } from "./Brand";
import { Agents, checksFor } from "./Diagnostics";
import { useTheme } from "./ThemeProvider";
import CommandPalette from "./CommandPalette";
import { api } from "../lib/api.mjs";
import {
  insights,
  eventRow,
  requestRow,
  readReport,
  apiTarget,
} from "../lib/inspect.mjs";
import {
  aggregateEndpoints,
  computeAudits,
  buildOutcomeFindings,
} from "../lib/outcomes.mjs";
import { fromFolder } from "../lib/source.mjs";
import {
  WorkspaceContext,
  OverviewPanel,
  NetworkPanel,
  ApiClientPanel,
  RoutesPanel,
  ArchitecturePanel,
  SourceCodePanel,
  ConsolePanel,
  PerformancePanel,
  SecurityPanel,
  SeoPanel,
  ReportsPanel,
  InspectorSidebarPanel,
} from "./WorkspacePanels";

// Lazy-load Dockview client-side only for zero SSR hydration mismatch.
const DockviewReact = dynamic(
  () => import("dockview-react").then((m) => m.DockviewReact),
  { ssr: false, loading: () => <div className="panelPad dim">Loading workspace panels…</div> },
);

export const MODULES = [
  { id: "overview", title: "Overview", icon: Activity, component: "overview" },
  { id: "network", title: "Network", icon: Waypoints, component: "network" },
  { id: "api-client", title: "API Client", icon: Send, component: "apiClient" },
  { id: "routes", title: "Routes", icon: GitBranch, component: "routes" },
  { id: "architecture", title: "Architecture", icon: Network, component: "architecture" },
  { id: "source-code", title: "Source Code", icon: FolderCode, component: "sourceCode" },
  { id: "console", title: "Console", icon: SquareTerminal, component: "console" },
  { id: "performance", title: "Performance", icon: Gauge, component: "performance" },
  { id: "security", title: "Security", icon: ShieldCheck, component: "security" },
  { id: "seo", title: "SEO", icon: Search, component: "seo" },
  { id: "reports", title: "Reports", icon: FileJson, component: "reports" },
];

const PANEL_COMPONENTS = {
  overview: OverviewPanel,
  network: NetworkPanel,
  apiClient: ApiClientPanel,
  routes: RoutesPanel,
  architecture: ArchitecturePanel,
  sourceCode: SourceCodePanel,
  console: ConsolePanel,
  performance: PerformancePanel,
  security: SecurityPanel,
  seo: SeoPanel,
  reports: ReportsPanel,
  aiFindings: InspectorSidebarPanel,
};

const emptyCode = { files: 0, available: 0, routes: [], notes: [], packages: [], imports: [] };

function loadProjectState(projectId) {
  try {
    const raw = sessionStorage.getItem(`wingos_proj_${projectId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function Workspace({ onImport, project, onExit, providers = {} }) {
  const { theme, toggleTheme } = useTheme();
  const dockApiRef = useRef(null);
  const harRef = useRef(null);
  const folderRef = useRef(null);

  const initial = useMemo(
    () => (project.localOnly ? null : loadProjectState(project.id)),
    [project.id, project.localOnly],
  );
  const initialModule =
    project.tab === "Source Code"
      ? "source-code"
      : project.tab === "Overview"
        ? "overview"
        : project.url
          ? "overview"
          : "source-code";
  const [activeId, setActiveId] = useState(initialModule);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [network, setNetwork] = useState(initial?.network || []);
  const [events, setEvents] = useState(initial?.events || []);
  const [code, setCode] = useState(project.initialCode || initial?.code || emptyCode);
  const [page, setPage] = useState(initial?.page || null);
  const [messages, setMessages] = useState(initial?.messages || []);
  const [bridgePerf, setBridgePerf] = useState([]);

  // API Client state
  const [reqMethod, setReqMethod] = useState("GET");
  const [reqUrl, setReqUrl] = useState(project.url || "");
  const [reqHeaders, setReqHeaders] = useState('{\n  "Accept": "application/json"\n}');
  const [reqBody, setReqBody] = useState("{}");
  const [reqMode, setReqMode] = useState("server");
  const [reply, setReply] = useState(null);
  const [pmPath, setPmPath] = useState("/");
  const [pmMethod, setPmMethod] = useState("GET");
  const [pmResult, setPmResult] = useState(null);

  const [repoInput, setRepoInput] = useState(project.repo || "");
  const [prompt, setPrompt] = useState("");
  const [includeNews, setIncludeNews] = useState(false);
  const [newsData, setNewsData] = useState(null);
  const [savedReports, setSavedReports] = useState([]);
  const [reportLabel, setReportLabel] = useState("");
  const [notice, setNotice] = useState(
    project.localOnly
      ? "Local folder · Only the analysis is available for export. No files are uploaded."
      : "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  // Persist per-project analysis state cleanly across reloads / project switches.
  useEffect(() => {
    if (project.localOnly) return;
    try {
      sessionStorage.setItem(
        `wingos_proj_${project.id}`,
        JSON.stringify({
          network: network.slice(-200),
          events: events.slice(-100),
          code,
          page,
          messages: messages.slice(-12),
        }),
      );
    } catch {}
  }, [project.id, project.localOnly, network, events, code, page, messages]);

  const { summary, findings: rawFindings } = useMemo(
    () => insights(network, events, code),
    [network, events, code],
  );
  const endpoints = useMemo(() => aggregateEndpoints(network), [network]);
  const audits = useMemo(() => computeAudits(page, network, events), [page, network, events]);
  const outcomes = useMemo(
    () => buildOutcomeFindings({ page, network, events, code }),
    [page, network, events, code],
  );
  const has = network.length + events.length + code.files > 0 || Boolean(page);

  const run = useCallback(
    async (task, fn) => {
      if (busy) return;
      setError("");
      if (!project.localOnly) setNotice("");
      setBusy(task);
      try {
        await fn();
      } catch (e) {
        setError(e.message || "Request failed. Check your configuration and try again.");
      } finally {
        setBusy("");
      }
    },
    [busy, project.localOnly],
  );

  const openPanel = useCallback((id) => {
    setActiveId(id);
    const dApi = dockApiRef.current;
    if (!dApi) return;
    const existing = dApi.getPanel(id);
    if (existing) {
      existing.api.setActive();
      return;
    }
    const mod = MODULES.find((m) => m.id === id);
    if (!mod) return;
    const refPanel =
      dApi.getPanel("overview") || dApi.panels.find((p) => p.id !== "ai-findings");
    dApi.addPanel({
      id: mod.id,
      component: mod.component,
      title: mod.title,
      ...(refPanel ? { position: { referencePanel: refPanel.id, direction: "within" } } : {}),
    });
  }, []);

  const loadReports = useCallback(async () => {
    if (project.localOnly) return;
    try {
      const data = await api(`projects/${project.id}/reports`);
      setSavedReports(data.reports || []);
    } catch (e) {
      setError(e.message);
    }
  }, [project.id, project.localOnly]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const loadSnapshot = useCallback(
    (r) => {
      const payload = r.payload || {};
      if (Array.isArray(payload.network)) setNetwork(payload.network);
      if (Array.isArray(payload.events)) setEvents(payload.events);
      if (payload.page) setPage(payload.page);
      if (payload.code) setCode(payload.code);
      if (Array.isArray(payload.messages)) setMessages(payload.messages);
      setNotice("Loaded report · " + r.label);
      openPanel("overview");
    },
    [openPanel],
  );

  const openedReport = useRef(false);
  useEffect(() => {
    if (project.report && !openedReport.current && savedReports.length) {
      const selected = savedReports.find((r) => r.id === project.report);
      if (selected) loadSnapshot(selected);
      openedReport.current = true;
    }
  }, [savedReports, project.report, loadSnapshot]);

  useEffect(() => {
    if (project.report || project.localOnly) return;
    if (project.repo && !project.initialCode && !code.files) {
      api("github/repo", { repo: project.repo })
        .then(setCode)
        .catch(() => {});
    }
    if (project.url && !page && !network.length) {
      api("analyze/url", { url: project.url })
        .then((data) => {
          setPage(data);
          setNetwork((n) =>
            n.length
              ? n
              : [
                  {
                    ...requestRow({
                      url: data.url,
                      method: "GET",
                      status: data.status,
                      ms: data.ms,
                    }),
                    source: "Auto Inspect",
                  },
                ],
          );
        })
        .catch((e) => setError(e.message));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const buildDefaultLayout = useCallback(
    (dApi) => {
      dApi.clear();
      const initialMod = MODULES.find((m) => m.id === initialModule) || MODULES[0];
      dApi.addPanel({
        id: initialMod.id,
        component: initialMod.component,
        title: initialMod.title,
      });
      for (const extraId of ["network", "api-client", "architecture"]) {
        if (extraId === initialMod.id) continue;
        const m = MODULES.find((x) => x.id === extraId);
        dApi.addPanel({
          id: m.id,
          component: m.component,
          title: m.title,
          position: { referencePanel: initialMod.id, direction: "within" },
        });
      }
      dApi.getPanel(initialMod.id)?.api.setActive();
      dApi.addPanel({
        id: "ai-findings",
        component: "aiFindings",
        title: "Outcomes & AI",
        position: { referencePanel: initialMod.id, direction: "right" },
        initialWidth: 360,
      });
    },
    [initialModule],
  );

  const onDockReady = useCallback(
    (event) => {
      dockApiRef.current = event.api;
      try {
        const savedLayout = localStorage.getItem(`wingos_dock_${project.id}`);
        if (savedLayout) {
          event.api.fromJSON(JSON.parse(savedLayout));
        } else {
          buildDefaultLayout(event.api);
        }
      } catch {
        buildDefaultLayout(event.api);
      }
      event.api.onDidLayoutChange(() => {
        try {
          localStorage.setItem(
            `wingos_dock_${project.id}`,
            JSON.stringify(event.api.toJSON()),
          );
        } catch {}
      });
      event.api.onDidActivePanelChange((p) => {
        if (p?.id && MODULES.some((m) => m.id === p.id)) setActiveId(p.id);
      });
    },
    [project.id, buildDefaultLayout],
  );

  function resetLayout() {
    if (!dockApiRef.current) return;
    try {
      localStorage.removeItem(`wingos_dock_${project.id}`);
    } catch {}
    buildDefaultLayout(dockApiRef.current);
  }

  function analyzeServerUrl() {
    if (!project.url) return;
    return run("Inspecting URL", async () => {
      const data = await api("analyze/url", { url: project.url });
      setPage(data);
      setNetwork((n) =>
        [
          ...n,
          {
            ...requestRow({
              url: data.url,
              method: "GET",
              status: data.status,
              ms: data.ms,
            }),
            source: "Analyze",
          },
        ].slice(-500),
      );
    });
  }

  function sendApiRequest(e) {
    e.preventDefault();
    return run("Sending request", async () => {
      const cleanUrl = apiTarget(reqUrl, project.url);
      let headersObj = {};
      if (reqHeaders.trim()) {
        try {
          headersObj = JSON.parse(reqHeaders);
        } catch {
          throw Error("Headers must be valid JSON.");
        }
      }
      if (
        !headersObj ||
        typeof headersObj !== "object" ||
        Array.isArray(headersObj) ||
        Object.values(headersObj).some((v) => typeof v !== "string")
      ) {
        throw Error("Headers must contain string values.");
      }
      setReply(null);
      if (reqMode === "server") {
        const bodyVal = !["GET", "HEAD"].includes(reqMethod) && reqBody.trim() ? reqBody : undefined;
        const data = await api("proxy-request", {
          url: cleanUrl,
          method: reqMethod,
          headers: headersObj,
          body: bodyVal,
        });
        setReply(data);
        setNetwork((n) =>
          [
            ...n,
            {
              ...requestRow({ url: data.url, method: data.method, status: data.status, ms: data.ms }),
              source: "API Client",
            },
          ].slice(-500),
        );
      } else {
        const start = performance.now();
        let res;
        try {
          res = await fetch(cleanUrl, {
            method: reqMethod,
            credentials: "omit",
            cache: "no-store",
            mode: "cors",
            redirect: "manual",
            headers: headersObj,
            body: !["GET", "HEAD"].includes(reqMethod) && reqBody.trim() ? reqBody : undefined,
            signal: AbortSignal.timeout(15000),
          });
        } catch {
          const ms = Math.round(performance.now() - start);
          setNetwork((n) =>
            [...n, { ...requestRow({ url: cleanUrl, method: reqMethod, status: 0, ms }), source: "Browser" }].slice(-500),
          );
          throw Error("Browser blocked response (CORS or network error). Switch to Server Proxy.");
        }
        const ms = Math.round(performance.now() - start);
        const type = res.headers.get("content-type") || "";
        const text = /text\/|json|xml/i.test(type) ? (await res.text()).slice(0, 32768) : "Binary body omitted.";
        setReply({ url: cleanUrl, method: reqMethod, status: res.status, ms, contentType: type, body: text });
        setNetwork((n) =>
          [...n, { ...requestRow({ url: cleanUrl, method: reqMethod, status: res.status, ms }), source: "Browser" }].slice(-500),
        );
      }
    });
  }

  function runRapidPostman(e) {
    e.preventDefault();
    return run("Calling API Collection Proxy", async () => {
      setPmResult(await api("postman/rapid", { path: pmPath, method: pmMethod }));
    });
  }

  function importReport(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run("Importing HAR / JSON", async () => {
      if (file.size > 10 * 1024 * 1024) throw Error("File limit is 10 MB.");
      const report = readReport(await file.text());
      setNetwork((n) => [...n, ...report.network.map((x) => ({ ...x, source: report.source }))].slice(-500));
      setEvents((l) => [...l, ...report.events].slice(-200));
      openPanel("network");
    });
  }

  function saveSnapshot() {
    if (project.localOnly) return;
    return run("Saving snapshot", async () => {
      const label = reportLabel.trim() || `${project.name} · ${new Date().toLocaleString()}`;
      const created = await api(`projects/${project.id}/reports`, {
        label,
        summary,
        payload: {
          network: network.slice(-150).map((r) => ({
            method: String(r.method || "GET"),
            path: String(r.path || "/"),
            status: Number(r.status) || 0,
            ms: typeof r.ms === "number" ? r.ms : null,
            source: String(r.source || "Request").slice(0, 40),
          })),
          events: events.slice(-80).map((ev) => ({
            kind: String(ev.kind || "log"),
            message: String(ev.message || ""),
          })),
        },
      });
      setSavedReports((prev) => [created, ...prev]);
      setReportLabel("");
      setNotice("Saved · " + label);
    });
  }

  function exportReport() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            project: { name: project.name, url: project.url, repo: project.repo, envType: project.envType },
            messages,
            exportedAt: new Date().toISOString(),
            network,
            events,
            summary,
            outcomes,
            audits,
            page,
            code,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "wingos"}-report.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function askGroqAI(e) {
    e.preventDefault();
    const q = prompt.trim();
    if (!q) return;
    return run("Running Planner → Manager pipeline", async () => {
      const data = await api("explain", {
        question: q,
        summary,
        checks: checksFor(page, summary, rawFindings),
        statusGroups: network
          .filter((r) => !r.status || r.status >= 400)
          .slice(0, 12)
          .map((r) => ({ status: r.status, method: r.method, ms: r.ms })),
        includeNews,
      });
      setMessages((h) => [...h, { question: q, ...data }]);
      setPrompt("");
    });
  }

  const ctxValue = {
    project,
    onImport,
    providers,
    network,
    events,
    code,
    page,
    summary,
    endpoints,
    audits,
    outcomes,
    bridgePerf,
    has,
    busy,
    reqMethod,
    setReqMethod,
    reqUrl,
    setReqUrl,
    reqHeaders,
    setReqHeaders,
    reqBody,
    setReqBody,
    reqMode,
    setReqMode,
    reply,
    pmPath,
    setPmPath,
    pmMethod,
    setPmMethod,
    pmResult,
    repoInput,
    setRepoInput,
    messages,
    prompt,
    setPrompt,
    includeNews,
    setIncludeNews,
    newsData,
    savedReports,
    reportLabel,
    setReportLabel,
    openPanel,
    analyzeServerUrl,
    sendApiRequest,
    runRapidPostman,
    triggerHarImport: () => harRef.current?.click(),
    triggerFolderPick: () => folderRef.current?.click(),
    clearNetwork: () => setNetwork([]),
    clearEvents: () => setEvents([]),
    ingestBridgeEvent: (d) => {
      if (d.kind === "performance") {
        setBridgePerf(
          ["dns", "connect", "firstByte", "domReady", "load", "paint", "resources"]
            .filter((k) => Number.isFinite(d[k]) && d[k] >= 0)
            .map((k) => [k, Math.round(d[k])]),
        );
      } else if (d.kind === "request" && typeof d.url === "string") {
        setNetwork((rows) => [...rows, { ...requestRow(d), source: "Dev bridge" }].slice(-500));
      } else if (["warn", "error", "rejection"].includes(d.kind) && typeof d.message === "string") {
        setEvents((rows) => [...rows, eventRow(d)].slice(-200));
      }
    },
    addRawConsoleLines: (txt) => {
      const lines = String(txt || "")
        .split("\n")
        .filter((s) => s.trim())
        .map((message) => eventRow({ message, kind: /error|failed|exception/i.test(message) ? "error" : "log" }));
      setEvents((l) => [...l, ...lines].slice(-200));
    },
    analyzeGitHubRepo: () =>
      run("Analyzing GitHub repository", async () => {
        setCode(await api("github/repo", { repo: repoInput }));
        openPanel("routes");
      }),
    prepareRouteInClient: (r) => {
      if (!project.url) return;
      const endpoint = new URL(r.path, project.url);
      if (endpoint.origin !== new URL(project.url).origin) return;
      setReqMethod(r.method === "ANY" ? "GET" : r.method);
      setReqUrl(endpoint.href);
      setReply(null);
      openPanel("api-client");
    },
    askGroqAI,
    loadNews: (q = "technology") =>
      run("Fetching tech news", async () => setNewsData(await api(`news?q=${encodeURIComponent(q)}&limit=6`))),
    saveSnapshot,
    exportReport,
    loadSnapshot,
    deleteSnapshot: async (id) => {
      await api(`projects/${project.id}/reports/${id}`, null, "DELETE").catch((e) => setError(e.message));
      loadReports();
    },
  };

  const cmdActions = [
    ...(project.url
      ? [{ id: "analyze", label: "Analyze URL", icon: ArrowRight, run: analyzeServerUrl }]
      : []),
    ...(repoInput.trim()
      ? [{ id: "analyze-repo", label: "Scan GitHub Repository", icon: FolderCode, run: ctxValue.analyzeGitHubRepo }]
      : []),
    { id: "har", label: "Import HAR / JSON", icon: Upload, run: () => harRef.current?.click() },
    ...(!project.localOnly
      ? [{ id: "save", label: "Save Snapshot", icon: Save, run: saveSnapshot }]
      : []),
    { id: "export", label: "Export JSON Report", icon: Download, run: exportReport },
    { id: "ai-panel", label: "Focus Outcomes & AI", icon: Sparkles, run: () => openPanel("ai-findings") },
    { id: "reset-dock", label: "Reset Panel Layout", icon: LayoutGrid, run: resetLayout },
  ];

  return (
    <WorkspaceContext.Provider value={ctxValue}>
      <main className="studioShell">
        <header className="workHeader">
          <Brand />
          <div className="crumb row gap">
            <ChevronRight size={15} />
            <Box size={15} className="orange" />
            <strong>{project.name}</strong>
            <span className={"envBadge " + (project.envType || "local")}>
              {project.envType || "local"}
            </span>
            <span className="mono dim wideOnly" style={{ fontSize: 11 }}>
              {project.url || project.repo || "Local workspace"}
            </span>
          </div>

          <div className="row gap push">
            <Assistant />
            <div className="wideOnly">
              <Agents />
            </div>
            {project.url && (
              <button className="btn small" disabled={!!busy} onClick={analyzeServerUrl}>
                {busy ? <Loader2 size={13} className="spin" /> : "Analyze URL"}
              </button>
            )}
            <button
              className="cmdTrigger"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette"
            >
              <Command size={13} />
              <span>Command</span>
              <kbd>⌘K</kbd>
            </button>
            <button
              className="icon"
              onClick={resetLayout}
              title="Reset panel layout"
              aria-label="Reset panel layout"
            >
              <LayoutGrid size={16} />
            </button>
            <button
              className="icon"
              onClick={toggleTheme}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button className="btn small secondary" onClick={onExit}>
              <ArrowLeft size={14} /> Projects
            </button>
          </div>
        </header>

        <div className="studioBody">
          <aside className="rail" aria-label="Workspace modules">
            <div className="railTop label">Modules</div>
            {MODULES.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                className={activeId === id ? "active" : ""}
                onClick={() => openPanel(id)}
              >
                <Icon size={16} />
                <span>{title}</span>
                {id === "console" && summary.errors > 0 && (
                  <em className="badgeCount">{summary.errors}</em>
                )}
              </button>
            ))}
          </aside>

          <section className="dockContainer">
            {notice && !error && (
              <div role="status" className="busyBar dockBanner">
                {notice}
              </div>
            )}
            {error && (
              <div role="alert" className="alert dockBanner">
                {error}
              </div>
            )}
            {busy && (
              <div role="status" className="busyBar dockBanner">
                <Loader2 size={14} className="spin orange" /> {busy}…
              </div>
            )}
            <div className="dockviewHost">
              <DockviewReact
                className={theme === "light" ? "dockview-theme-light wingosDock" : "dockview-theme-dark wingosDock"}
                components={PANEL_COMPONENTS}
                onReady={onDockReady}
              />
            </div>
          </section>
        </div>

        <input hidden type="file" accept=".har,.json" ref={harRef} onChange={importReport} />
        <input
          hidden
          type="file"
          multiple
          webkitdirectory=""
          ref={folderRef}
          onChange={(e) => {
            const files = [...e.target.files];
            e.target.value = "";
            if (files.length) {
              run("Scanning local folder", async () => {
                setCode(await fromFolder(files));
                openPanel("routes");
              });
            }
          }}
        />

        <CommandPalette
          open={cmdOpen}
          onOpenChange={setCmdOpen}
          modules={MODULES}
          actions={cmdActions}
          onSelectModule={openPanel}
        />
      </main>
    </WorkspaceContext.Provider>
  );
}
