"use client";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  MonitorCheck,
  Waypoints,
  SquareTerminal,
  Gauge,
  Search,
  Send,
  FolderCode,
  ShieldCheck,
  LineChart,
  FileJson,
  PlugZap,
  ArrowLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Command,
  Loader2,
  Upload,
  Save,
  Download,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  Play,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Box,
} from "lucide-react";
import { Brand } from "./Brand";
import Assistant from "./Assistant";
import { useTheme } from "./ThemeProvider";
import CommandPalette from "./CommandPalette";
import DataTable from "./DataTable";
import DomTreeInspector from "./DomTreeInspector";
import AiSuggestionsPanel, { FindingItem } from "./AiSuggestionsPanel";
import ProjectConnectionView from "./ProjectConnectionView";
import { api, analysisJob } from "../lib/api.mjs";
import { insights, eventRow, requestRow, readReport, apiTarget } from "../lib/inspect.mjs";
import { computeAudits } from "../lib/outcomes.mjs";
import {
  buildCentralFindings,
  buildPerformanceMetricsGuide,
  buildOverviewAnswers,
} from "../lib/findings.mjs";
import { fromFolder } from "../lib/source.mjs";

// Lazy-load heavy visualizations & editors on demand.
const CodeViewer = dynamic(() => import("./CodeViewer"), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading CodeMirror 6 editor…</div>,
});
const RepoMindmap = dynamic(() => import("./RepoMindmap"), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading repository mindmap…</div>,
});
const ChartCard = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ChartCard), { ssr: false });
const CdpNetworkWaterfall = dynamic(() => import("./charts/ChartsSuite").then((m) => m.CdpNetworkWaterfall), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading network waterfall…</div>,
});
const ResourceSizeChart = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ResourceSizeChart), { ssr: false });
const JsExecutionTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.JsExecutionTimeline), { ssr: false });
const PageLoadingTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.PageLoadingTimeline), { ssr: false });
const MonitorHistoryCharts = dynamic(() => import("./charts/ChartsSuite").then((m) => m.MonitorHistoryCharts), { ssr: false });
const LoadTestChart = dynamic(() => import("./charts/ChartsSuite").then((m) => m.LoadTestChart), { ssr: false });
const StatusDistributionChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.StatusDistributionChart), { ssr: false });
const SeverityChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.SeverityChart), { ssr: false });

export const PROJECT_SECTIONS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "inspector", label: "Website Inspector", icon: MonitorCheck },
  { id: "network", label: "Network", icon: Waypoints },
  { id: "console", label: "Console", icon: SquareTerminal },
  { id: "performance", label: "Performance", icon: Gauge },
  { id: "seo", label: "SEO", icon: Search },
  { id: "api-testing", label: "API Testing", icon: Send },
  { id: "source-code", label: "Source Code", icon: FolderCode },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "monitoring", label: "Monitoring", icon: LineChart },
  { id: "reports", label: "Reports", icon: FileJson },
  { id: "connection", label: "Project Connection", icon: PlugZap },
];

const emptyCode = { files: 0, available: 0, routes: [], notes: [], packages: [], imports: [] };

function ScoreRing({ label, score, detail }) {
  const valid = typeof score === "number" && Number.isFinite(score);
  const value = valid ? Math.max(0, Math.min(100, score)) : 0;
  const tone = !valid ? "#9ca3af" : value >= 90 ? "#22c55e" : value >= 50 ? "#e59a38" : "#ef4444";
  return <div className="surface auditScore" title={detail}>
    <svg width="86" height="86" viewBox="0 0 86 86" role="img" aria-label={label + ": " + (valid ? Math.round(value) : "not measured")}>
      <circle cx="43" cy="43" r="35" fill="none" stroke="var(--line)" strokeWidth="5" />
      {valid && <circle cx="43" cy="43" r="35" fill="none" stroke={tone} strokeWidth="5" strokeLinecap="round" strokeDasharray={2 * Math.PI * 35} strokeDashoffset={2 * Math.PI * 35 * (1 - value / 100)} transform="rotate(-90 43 43)" />}
      <text x="43" y="49" fill={tone} fontSize="22" textAnchor="middle" fontWeight="600">{valid ? Math.round(value) : "—"}</text>
    </svg>
    <strong>{label}</strong><small className="hint">{detail}</small>
  </div>;
}

function loadState(projectId) {
  try {
    const raw = sessionStorage.getItem(`wingos_v2_${projectId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function ProjectWorkspace({ onImport, project, onExit, providers = {} }) {
  const { theme, toggleTheme } = useTheme();
  const harRef = useRef(null);
  const folderRef = useRef(null);

  const initial = useMemo(() => (project.localOnly ? null : loadState(project.id)), [project.id, project.localOnly]);
  const defaultTab =
    project.tab === "Source Code" ? "source-code" : project.url ? "overview" : project.repo || project.initialCode ? "source-code" : "overview";

  const [section, setSection] = useState(defaultTab);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [cmdOpen, setCmdOpen] = useState(false);

  // Core Telemetry State (strictly real observed data!)
  const [page, setPage] = useState(initial?.page || null);
  const [deep, setDeep] = useState(initial?.deep || null);
  const [seo, setSeo] = useState(initial?.seo || null);
  const [lighthouse, setLighthouse] = useState(null);
  const [device, setDevice] = useState("desktop");
  const [throttle, setThrottle] = useState("none");
  const [disableCache, setDisableCache] = useState(false);
  const [keepLog, setKeepLog] = useState(false);
  const [consoleQuery, setConsoleQuery] = useState("");
  const [consoleLevel, setConsoleLevel] = useState("all");
  const [network, setNetwork] = useState(initial?.network || []);
  const [events, setEvents] = useState(initial?.events || []);
  const [code, setCode] = useState(project.initialCode || initial?.code || emptyCode);
  const [bridgePerf, setBridgePerf] = useState([]);
  const [monitors, setMonitors] = useState([]);
  const [loadTestResult, setLoadTestResult] = useState(null);
  const [selectedNetReq, setSelectedNetReq] = useState(null);

  // Source Code & Mindmap State
  const [sourceSubTab, setSourceSubTab] = useState("mindmap"); // "mindmap" | "editor"
  const [branches, setBranches] = useState([]);
  const [activeBranch, setActiveBranch] = useState("HEAD");
  const [treeFiles, setTreeFiles] = useState([]);
  const [localFileObjs, setLocalFileObjs] = useState([]);
  const [localContents, setLocalContents] = useState({});
  const [openTabs, setOpenTabs] = useState([]);
  const [activeFile, setActiveFile] = useState(null);
  const [highlightLines, setHighlightLines] = useState([]);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const [repoInput, setRepoInput] = useState(project.repo || "");

  // AI State
  const [aiStatus, setAiStatus] = useState({});
  const [planResult, setPlanResult] = useState(initial?.planResult || null);
  const [execResult, setExecResult] = useState(initial?.execResult || null);
  const [aiBusy, setAiBusy] = useState("");

  // API Testing State
  const [reqMethod, setReqMethod] = useState("GET");
  const [reqUrl, setReqUrl] = useState(project.url || "");
  const [reqHeaders, setReqHeaders] = useState('{\n  "Accept": "application/json"\n}');
  const [reqBody, setReqBody] = useState("{}");
  const [reqMode, setReqMode] = useState("server");
  const [reply, setReply] = useState(null);
  const [pmPath, setPmPath] = useState("/");
  const [pmMethod, setPmMethod] = useState("GET");
  const [pmResult, setPmResult] = useState(null);

  // Console dev bridge state (preserved intact!)
  const [bridgeTag, setBridgeTag] = useState("");
  const [bridgeCopied, setBridgeCopied] = useState(false);
  const [bridgeRunning, setBridgeRunning] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const frameRef = useRef(null);

  // Load Test form state
  const [ltRequests, setLtRequests] = useState(8);
  const [ltConcurrency, setLtConcurrency] = useState(2);
  const [ltAuthorized, setLtAuthorized] = useState(false);

  // Reports & Status
  const [savedReports, setSavedReports] = useState([]);
  const [reportLabel, setReportLabel] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setBridgeTag(`<script src="${location.origin}/wingos-bridge.js"></script>`);
    api("agents").then(setAiStatus).catch(() => setAiStatus({ planner: "Unavailable", executor: "Unavailable" }));
  }, []);

  useEffect(() => {
    if (project.localOnly) return;
    try {
      sessionStorage.setItem(
        `wingos_v2_${project.id}`,
        JSON.stringify({
          page,
          deep: null, // Keep deep inspect lightweight in sessionStorage; keep full object in memory.
          seo,
          network: network.slice(-150),
          events: events.slice(-80),
          code,
          planResult,
          execResult,
        }),
      );
    } catch {}
  }, [project.id, project.localOnly, page, seo, network, events, code, planResult, execResult]);

  // Listen for optional local dev bridge events
  useEffect(() => {
    if (!bridgeRunning || !project.url) return;
    const targetOrigin = new URL(project.url).origin;
    function receive(e) {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow || e.origin !== targetOrigin || e.data?.wing !== "wingos-v1") return;
      if (e.data.kind === "ready") setBridgeConnected(true);
      else if (e.data.kind === "performance") {
        setBridgePerf(
          ["dns", "connect", "firstByte", "domReady", "load", "paint", "resources"]
            .filter((k) => Number.isFinite(e.data[k]) && e.data[k] >= 0)
            .map((k) => [k, Math.round(e.data[k])]),
        );
      } else if (e.data.kind === "request" && typeof e.data.url === "string") {
        setNetwork((rows) => [...rows, { ...requestRow(e.data), source: "Dev bridge" }].slice(-500));
      } else if (["warn", "error", "rejection"].includes(e.data.kind) && typeof e.data.message === "string") {
        setEvents((rows) => [...rows, eventRow(e.data)].slice(-200));
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [bridgeRunning, project.url]);

  const runTask = useCallback(async (label, fn) => {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError(e.message || "Operation failed.");
    } finally {
      setBusy("");
    }
  }, [busy]);

  const loadReports = useCallback(async () => {
    if (project.localOnly) return;
    try {
      const r = await api(`projects/${project.id}/reports`);
      setSavedReports(r.reports || []);
    } catch {}
  }, [project.id, project.localOnly]);

  const loadMonitors = useCallback(async () => {
    if (project.localOnly) return;
    try {
      const m = await api(`projects/${project.id}/monitors`);
      setMonitors(m.samples || []);
    } catch {}
  }, [project.id, project.localOnly]);

  const loadGitHubMetadata = useCallback(
    async (slug, ref = "HEAD") => {
      if (!slug) return;
      try {
        const [br, tr] = await Promise.all([
          api(`github/branches?repo=${encodeURIComponent(slug)}`).catch(() => ({ branches: [] })),
          api("github/tree", { repo: slug, ref }).catch(() => ({ files: [] })),
        ]);
        if (br.branches?.length) setBranches(br.branches);
        if (tr.files?.length) setTreeFiles(tr.files);
      } catch {}
    },
    [],
  );

  useEffect(() => {
    loadReports();
    loadMonitors();
    if (!project.localOnly && project.url && !page && !network.length) {
      api("analyze/url", { url: project.url })
        .then((d) => {
          setPage(d);
          setNetwork([{ ...requestRow({ url: d.url, method: "GET", status: d.status, ms: d.ms }), source: "Auto Inspect" }]);
        })
        .catch(() => {});
    }
    if (!project.localOnly && project.repo) {
      loadGitHubMetadata(project.repo, activeBranch);
      if (!project.initialCode && !code.files) {
        api("github/repo", { repo: project.repo }).then(setCode).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Computed real intelligence
  const { summary } = useMemo(() => insights(network, events, code), [network, events, code]);
  const audits = useMemo(() => computeAudits(page, network, events), [page, network, events]);
  const findings = useMemo(
    () => buildCentralFindings({ project, page, deep, seo, network, events, code }),
    [project, page, deep, seo, network, events, code],
  );
  const perfGuide = useMemo(
    () => buildPerformanceMetricsGuide(deep, page, network),
    [deep, page, network],
  );
  const overviewAnswers = useMemo(
    () => buildOverviewAnswers({ page, deep, seo, network, events, findings }),
    [page, deep, seo, network, events, findings],
  );
  const hasAny = Boolean(page || deep || seo || network.length || events.length || code.files);

  // Actions
  const runDeepInspect = () =>
    runTask("Running Playwright + CDP deep inspection", async () => {
      if (!project.url) throw Error("Add a URL to run Website Inspector.");
      const result = await analysisJob("deep", project.url, { device, throttle, disableCache });
      if (keepLog && deep?.console?.length) setEvents(prev => [...prev, ...deep.console].slice(-500));
      setDeep(result);
      setNotice(`Deep inspection finished in ${(result.durationMs / 1000).toFixed(1)}s (${result.network.length} requests, ${result.dom.totalNodes} DOM nodes).`);
      loadMonitors();
    });

  const runSeoInspect = () =>
    runTask("Running technical SEO analysis", async () => {
      if (!project.url) throw Error("Add a URL to run SEO analysis.");
      const result = await analysisJob("seo", project.url);
      setSeo(result);
      setNotice(`SEO scan complete — technical score ${result.score}%.`);
      loadMonitors();
    });

  const runLighthouse = () => runTask("Running official Lighthouse navigation audit", async () => {
    if (!project.url) throw Error("Add a public website URL first.");
    setLighthouse(await analysisJob("lighthouse", project.url, { device }));
    setNotice("Lighthouse audit completed.");
  });

  const runQuickAnalyze = () =>
    runTask("Inspecting HTTP & headers", async () => {
      if (!project.url) return;
      const d = await api("analyze/url", { url: project.url });
      setPage(d);
      setNetwork((n) => [...n, { ...requestRow({ url: d.url, method: "GET", status: d.status, ms: d.ms }), source: "Analyze" }].slice(-500));
    });

  const runAvailabilityCheck = () =>
    runTask("Checking availability", async () => {
      const res = await api(`projects/${project.id}/monitors/check`, {});
      setMonitors((prev) => [res.sample, ...prev]);
      setNotice(res.sample.available ? `Site responded HTTP ${res.sample.httpStatus} (${res.sample.ttfbMs} ms).` : `Check failed: ${res.error || "unreachable"}`);
    });

  const runLoadTest = (e) => {
    e.preventDefault();
    runTask("Running authorized load test", async () => {
      const res = await api("inspect/load-test", {
        url: project.url,
        requests: ltRequests,
        concurrency: ltConcurrency,
        authorized: ltAuthorized,
      });
      setLoadTestResult(res);
      setNotice(`Load test complete: ${res.successRate}% success, avg ${res.avgMs} ms, p95 ${res.p95Ms} ms.`);
    });
  };

  async function runAiPlanner() {
    setAiBusy("plan");
    setError("");
    try {
      const missingInfo = [
        !deep && "Playwright deep DOM/CDP/Performance capture not run yet",
        !seo && "Deep technical SEO scan (robots.txt/sitemap.xml) not run yet",
        !code.files && "Source code repository not imported yet",
      ].filter(Boolean);
      const res = await api("ai/plan", {
        project: { name: project.name, envType: project.envType, url: project.url, repo: project.repo },
        telemetrySummary: { requests: network.length, failed: summary.failed, consoleErrors: summary.errors, status: page?.status || deep?.status || 0 },
        findings,
        missingInfo,
      });
      setPlanResult(res);
      api("agents").then(setAiStatus).catch(() => {});
    } catch (e) {
      setError(e.message);
    } finally {
      setAiBusy("");
    }
  }

  async function runAiExecutor(customQ = "") {
    setAiBusy("exec");
    setError("");
    try {
      const plan = await api("ai/plan", {
        project: { name: project.name, envType: project.envType, url: project.url, repo: project.repo },
        telemetrySummary: { requests: deep?.network?.length ?? network.length, failed: summary.failed, consoleErrors: allConsoleEvents.filter((e) => ["error", "exception", "rejection"].includes(e.kind)).length, status: deep?.status || page?.status || 0 },
        findings,
        missingInfo: [!deep && "Browser capture unavailable", !seo && "SEO scan not run", !code.files && "Source not imported"].filter(Boolean),
      });
      setPlanResult(plan);
      const res = await api("ai/execute", {
        project: { name: project.name, envType: project.envType },
        plan: plan.plan || "",
        findings,
        sourceContext: (code.routes || []).slice(0, 8).map((r) => `${r.method} ${r.path} -> ${r.file}:${r.line}`),
        question: "Produce a coding-agent repair prompt with exact evidence, affected files or URLs, prioritized steps, and acceptance tests. Do not invent root causes or files. " + customQ,
      });
      setExecResult(res);
      api("agents").then(setAiStatus).catch(() => {});
    } catch (e) {
      setError(e.message);
    } finally {
      setAiBusy("");
    }
  }

  const openFileInEditor = useCallback(
    async (filePath, lineNum = null) => {
      setSection("source-code");
      setSourceSubTab("editor");
      setFileError("");
      setHighlightLines(lineNum ? [Number(lineNum)] : []);
      setOpenTabs((tabs) => (tabs.includes(filePath) ? tabs : [...tabs.slice(-8), filePath]));

      if (localContents[filePath] != null) {
        setActiveFile({ path: filePath, content: localContents[filePath] });
        return;
      }
      const slug = repoInput.trim() || project.repo;
      if (!slug) {
        setFileError("Connect a GitHub repo or scan a local folder to view file source.");
        return;
      }
      setFileBusy(true);
      try {
        const res = await api("github/file", { repo: slug, path: filePath, ref: activeBranch });
        setActiveFile(res);
      } catch (e) {
        setFileError(e.message);
      } finally {
        setFileBusy(false);
      }
    },
    [localContents, repoInput, project.repo, activeBranch],
  );

  async function handleFolderScan(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    runTask("Scanning local folder", async () => {
      const scanned = await fromFolder(files);
      setCode(scanned);
      setLocalFileObjs(files.slice(0, 260));
      const contents = {};
      for (const f of files.slice(0, 60)) {
        if (f.size < 120000 && !/(\.env|\.pem|\.key|node_modules)/i.test(f.webkitRelativePath || f.name)) {
          const clean = (f.webkitRelativePath || f.name).replace(/^[^/]+\//, "");
          contents[clean] = await f.text().catch(() => "");
        }
      }
      setLocalContents(contents);
      setTreeFiles(
        files
          .filter((f) => !/node_modules|\.git|\.next/i.test(f.webkitRelativePath || f.name))
          .slice(0, 260)
          .map((f) => ({
            path: (f.webkitRelativePath || f.name).replace(/^[^/]+\//, ""),
            size: f.size || 0,
            sensitive: /(\.env|\.pem|\.key)/i.test(f.name),
          })),
      );
      setSection("source-code");
      setSourceSubTab("mindmap");
      setNotice(`Mapped ${files.length} local files (${scanned.routes.length} routes).`);
    });
  }

  function sendApiReq(e) {
    e.preventDefault();
    runTask("Sending API request", async () => {
      const cleanUrl = apiTarget(reqUrl, project.url);
      let headersObj = {};
      if (reqHeaders.trim()) {
        headersObj = JSON.parse(reqHeaders);
      }
      setReply(null);
      if (reqMode === "server") {
        const bodyVal = !["GET", "HEAD"].includes(reqMethod) && reqBody.trim() ? reqBody : undefined;
        const data = await api("proxy-request", { url: cleanUrl, method: reqMethod, headers: headersObj, body: bodyVal });
        setReply(data);
        setNetwork((n) => [...n, { ...requestRow({ url: data.url, method: data.method, status: data.status, ms: data.ms }), source: "API Testing" }].slice(-500));
      } else {
        const t0 = performance.now();
        const res = await fetch(cleanUrl, {
          method: reqMethod,
          headers: headersObj,
          body: !["GET", "HEAD"].includes(reqMethod) && reqBody.trim() ? reqBody : undefined,
          credentials: "omit",
          mode: "cors",
          signal: AbortSignal.timeout(15000),
        });
        const ms = Math.round(performance.now() - t0);
        const ct = res.headers.get("content-type") || "";
        const body = /json|text|xml/i.test(ct) ? (await res.text()).slice(0, 32768) : "Binary body omitted.";
        setReply({ url: cleanUrl, method: reqMethod, status: res.status, ms, contentType: ct, body });
        setNetwork((n) => [...n, { ...requestRow({ url: cleanUrl, method: reqMethod, status: res.status, ms }), source: "Direct from browser" }].slice(-500));
      }
    });
  }

  function saveSnapshot() {
    if (project.localOnly) return;
    runTask("Saving snapshot", async () => {
      const label = reportLabel.trim() || `${project.name} · ${new Date().toLocaleString()}`;
      const netSource = deep?.network?.length ? deep.network.map((r) => ({ method: r.method, path: r.url, status: Number(r.status) || 0, ms: r.durationMs ?? null, source: "CDP" })) : network.map((r) => ({ method: String(r.method || "GET"), path: String(r.path || "/"), status: Number(r.status) || 0, ms: typeof r.ms === "number" ? r.ms : null, source: String(r.source || "Request").slice(0, 40) }));
      const evSource = deep?.console?.length ? deep.console.map((c) => ({ kind: String(c.kind || "log"), message: String(c.message || "") })) : events.map((ev) => ({ kind: String(ev.kind || "log"), message: String(ev.message || "") }));
      const created = await api(`projects/${project.id}/reports`, {
        label,
        summary,
        payload: { network: netSource.slice(-150), events: evSource.slice(-80) },
      });
      setSavedReports((prev) => [created, ...prev]);
      setReportLabel("");
      setNotice("Snapshot saved.");
    });
  }

  async function exportPdf(snapshot = null) {
    try {
      const { downloadProjectPdf } = await import("../lib/project-pdf.mjs");
      downloadProjectPdf({
        name: project.name, url: project.url,
        date: snapshot?.created ?? Date.now(),
        label: snapshot?.label || "Current project analysis",
        summary: snapshot?.summary || summary,
        network: snapshot ? snapshot.payload?.network : (deep?.network?.length ? deep.network : network),
        events: snapshot ? snapshot.payload?.events : allConsoleEvents,
        findings: snapshot ? [] : findings,
        seo: snapshot ? null : seo,
        performance: snapshot ? null : deep?.performance,
        loadTest: snapshot ? null : loadTestResult,
      });
    } catch (e) { setError(e.message || "PDF export failed"); }
  }

  function exportJson() {
    const blob = new Blob(
      [JSON.stringify({ project: { name: project.name, url: project.url, repo: project.repo }, exportedAt: new Date().toISOString(), page, deep, seo, findings, code, monitors }, null, 2)],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-wingos-report.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const allConsoleEvents = useMemo(
    () => [...(deep?.console || []), ...events],
    [deep, events],
  );
  const explorerFiles = useMemo(() => {
    if (treeFiles.length) return treeFiles;
    const set = new Set([
      ...(code.routes || []).map((r) => r.file),
      ...(code.notes || []).map((n) => n.file),
      ...(code.imports || []).map((i) => i.from),
    ]);
    return [...set].sort().map((p) => ({ path: p, size: 0, sensitive: false }));
  }, [treeFiles, code]);

  const cmdActions = [
    ...(project.url ? [{ id: "deep", label: "Run Deep Website Inspector (Playwright + CDP)", icon: MonitorCheck, run: runDeepInspect }] : []),
    ...(project.url ? [{ id: "seo", label: "Run Technical SEO Scan", icon: Search, run: runSeoInspect }] : []),
    { id: "ai-plan", label: "Generate repair prompt", icon: Play, run: () => runAiExecutor() },
    { id: "har", label: "Import HAR / JSON", icon: Upload, run: () => harRef.current?.click() },
    { id: "export", label: "Export JSON Report", icon: Download, run: exportJson },
  ];

  const sectionFindings = useMemo(() => {
    const catMap = {
      inspector: ["Website Inspector", "Accessibility", "Responsive UI"],
      network: ["API / Network", "CORS / Network"],
      console: ["Console"],
      performance: ["Performance"],
      seo: ["SEO"],
      security: ["Security"],
      "source-code": ["Source Code"],
    };
    const allowed = catMap[section];
    return allowed ? findings.filter((f) => allowed.includes(f.category)) : findings;
  }, [section, findings]);

  return (
    <main className={"wsShell devWorkspace " + (sidebarOpen ? "" : "is-collapsed")}>
      <header className="workHeader devTitlebar">
        <button className="icon" type="button" onClick={onExit} title="Back to projects" aria-label="Back to projects"><ArrowLeft size={16}/></button>
        <button className="icon" type="button" onClick={() => setSidebarOpen(v => !v)} title="Toggle explorer" aria-label="Toggle explorer">{sidebarOpen ? <PanelLeftClose size={16}/> : <PanelLeftOpen size={16}/>}</button>
        <strong className="devProjectName">{project.name}</strong>
        <button type="button" className="devCommand" onClick={() => setCmdOpen(true)}><Search size={13}/> <span>Search commands</span><kbd>Ctrl K</kbd></button>
        <span className="aiHealthChip"><i data-state={aiStatus?.planner === "Available" && (aiStatus?.executor || aiStatus?.manager) === "Available" ? "Available" : "Unavailable"}/> AI</span>
        <button className="icon" type="button" onClick={toggleTheme} aria-label="Toggle theme">{theme === "dark" ? <Sun size={15}/> : <Moon size={15}/>}</button>
      </header>

      <div className="wsBody">
        <aside className="wsSidebar" aria-label="Project sections">
          {PROJECT_SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={"wsNavItem " + (section === id ? "active" : "")}
              onClick={() => setSection(id)}
              title={label}
            >
              <Icon size={16} />
              <span className="wsNavLabel">{label}</span>
              {id === "console" && allConsoleEvents.filter((c) => ["error", "exception", "rejection"].includes(c.kind)).length > 0 && (
                <em className="badgeCount">
                  {allConsoleEvents.filter((c) => ["error", "exception", "rejection"].includes(c.kind)).length}
                </em>
              )}
            </button>
          ))}
        </aside>

        <section className="wsContent flow">
          <nav className="devTabBar" aria-label="Current workspace"><strong>{PROJECT_SECTIONS.find(s => s.id === section)?.label}</strong><span>{project.url || "Local source project"}</span></nav>
          {error && <div role="alert" className="alert">{error}</div>}
          {notice && !error && <div role="status" className="busyBar">{notice}</div>}
          {busy && (
            <div role="status" className="busyBar">
              <Loader2 size={14} className="spin orange" /> {busy}…
            </div>
          )}

          {/* 1. OVERVIEW */}
          {section === "overview" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Project overview</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    {project.url || project.repo || "Standalone workspace"} — actionable answers first, detailed evidence below.
                  </p>
                </div>
                <div className="row gap wrap">
                  {project.url && (
                    <>
                      <button type="button" className="btn small secondary" disabled={Boolean(busy)} onClick={runQuickAnalyze}>
                        <RefreshCw size={13} /> HTTP &amp; headers
                      </button>
                      <button type="button" className="btn small secondary" disabled={Boolean(busy)} onClick={runSeoInspect}>
                        <Search size={13} /> SEO Scan
                      </button>
                      <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runDeepInspect}>
                        <MonitorCheck size={14} /> Browser analysis
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="auditScoreGrid">
                <ScoreRing label="Technical SEO" score={seo?.score} detail="WingOS SEO audit · not Google ranking" />
                <ScoreRing label="Security headers" score={audits.security?.score} detail="Header checks only · not a penetration test" />
                <ScoreRing label="Lighthouse performance" score={lighthouse?.scores?.performance} detail="Official Google Lighthouse navigation audit" />
              </div>
              <div className="answerGrid">
                {overviewAnswers.map((item) => (
                  <div key={item.q} className={"surface answerTile tone-" + item.tone}>
                    <span>{item.q}</span>
                    <strong>{item.a}</strong>
                  </div>
                ))}
              </div>

              {findings.length > 0 && (
                <section className="flow">
                  <div className="row spread">
                    <h2>Priority Issues to Fix First ({findings.length})</h2>
                    <span className="mono dim" style={{ fontSize: 11 }}>Sorted by actual impact</span>
                  </div>
                  {findings.slice(0, 5).map((f) => (
                    <FindingItem key={f.id} f={f} onViewSource={openFileInEditor} />
                  ))}
                </section>
              )}

              {(deep?.network?.length > 0 || network.length > 0) && (
                <div className="twoColCharts">
                  <ChartCard
                    title="HTTP Status Distribution"
                    unit="requests"
                    source={deep ? "Playwright CDP" : "API / HAR"}
                    updatedAt={deep?.observedAt || page?.observedAt}
                    explanation="Breakdown of observed HTTP status classes across all captured requests."
                    finding={`${(deep?.network || network).filter((r) => r.failed || !r.status || r.status >= 400).length} failed/blocked requests.`}
                    action="Inspect any 4xx, 5xx, or 0-status request inside Network or API Testing."
                  >
                    <StatusDistributionChart
                      network={
                        deep?.network?.length
                          ? deep.network.map((r) => ({ status: r.status, method: r.method, path: r.url, ms: r.durationMs }))
                          : network
                      }
                    />
                  </ChartCard>

                  <ChartCard
                    title="Resource Size Distribution"
                    unit="KB transferred"
                    source="Chrome DevTools Protocol"
                    updatedAt={deep?.observedAt}
                    explanation="Total bytes downloaded per resource type during page load."
                    finding={deep ? `${(deep.performance.totalTransferBytes / 1024).toFixed(1)} KB total transfer.` : "Run Full Inspect (CDP) for exact transfer sizes."}
                    action="Compress oversized Images and lazy-load heavy JavaScript bundles."
                  >
                    <ResourceSizeChart requests={deep?.network || []} />
                  </ChartCard>
                </div>
              )}

              
            </div>
          )}

          {/* 2. WEBSITE INSPECTOR */}
          {section === "inspector" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Website analysis</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Open the page in an isolated browser and capture its rendered HTML, CSS, network activity, console messages, accessibility and screen layout.
                  </p>
                </div>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runDeepInspect}>
                  <MonitorCheck size={14} /> Run website analysis
                </button>
              </div>
              <div className="devToolbar"><label>Device <select value={device} onChange={e => setDevice(e.target.value)}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label><label>Network <select value={throttle} onChange={e => setThrottle(e.target.value)}><option value="none">No throttling</option><option value="fast4g">Fast 4G</option><option value="slow4g">Slow 4G</option><option value="offline">Offline</option></select></label><label><input type="checkbox" checked={disableCache} onChange={e => setDisableCache(e.target.checked)}/> Disable cache</label></div>
              <DomTreeInspector deep={deep} />
              
            </div>
          )}

          {/* 3. NETWORK */}
          {section === "network" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <h1>Network Inspector</h1>
                <div className="row gap">
                  <button type="button" className="btn small secondary" onClick={() => harRef.current?.click()}>
                    <Upload size={14} /> Import HAR
                  </button>
                  <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runDeepInspect}>
                    <RefreshCw size={14} /> Capture Live (CDP)
                  </button>
                </div>
              </div>

              <ChartCard
                title="Network Request Waterfall"
                unit="ms"
                source={deep ? "Chrome DevTools Protocol" : "API / HAR"}
                updatedAt={deep?.observedAt}
                explanation="Shows DNS, TCP Connect, SSL, TTFB, and Download timing phases for every captured browser request."
                finding={`${(deep?.network || []).filter((r) => r.corsError).length} CORS errors · ${(deep?.network || []).filter((r) => r.failed || r.status >= 400).length} failed.`}
                action="Click any request row to inspect redacted request/response headers."
              >
                <CdpNetworkWaterfall
                  requests={
                    deep?.network?.length
                      ? deep.network
                      : network.map((r, i) => ({
                          id: String(i),
                          url: r.path,
                          method: r.method,
                          status: r.status,
                          resourceType: "Other",
                          startOffsetMs: null,
                          durationMs: r.ms,
                          failed: !r.status || r.status >= 400,
                          timings: {},
                        }))
                  }
                  onSelectRequest={setSelectedNetReq}
                />
              </ChartCard>

              {selectedNetReq && (
                <div className="surface pad flow">
                  <div className="row spread">
                    <h4 className="mono">{selectedNetReq.method} {selectedNetReq.url}</h4>
                    <button type="button" className="textLink" onClick={() => setSelectedNetReq(null)}>Close</button>
                  </div>
                  <div className="twoColCharts">
                    <div>
                      <span className="label">Request Headers (Redacted)</span>
                      <pre className="response" style={{ marginTop: 6 }}>{JSON.stringify(selectedNetReq.requestHeaders || {}, null, 2)}</pre>
                    </div>
                    <div>
                      <span className="label">Response Headers (Redacted)</span>
                      <pre className="response" style={{ marginTop: 6 }}>{JSON.stringify(selectedNetReq.responseHeaders || {}, null, 2)}</pre>
                    </div>
                  </div>
                </div>
              )}

              
            </div>
          )}

          {/* 4. CONSOLE */}
          {section === "console" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <h1>Browser console</h1>
                <button type="button" className="btn small secondary" disabled={!project.url || Boolean(busy)} onClick={runDeepInspect}>Capture console</button>
                <button type="button" className="icon" onClick={() => setEvents([])} title="Clear imported and manual console events">
                  <Trash2 size={15} />
                </button>
              </div>

              <div className="surface pad flow">
                <div className="devToolbar"><input aria-label="Search console" placeholder="Filter messages" value={consoleQuery} onChange={e=>setConsoleQuery(e.target.value)}/><select aria-label="Console level" value={consoleLevel} onChange={e=>setConsoleLevel(e.target.value)}>{["all","error","warn","info","log","verbose","exception","rejection"].map(x=><option key={x}>{x}</option>)}</select><label><input type="checkbox" checked={keepLog} onChange={e=>setKeepLog(e.target.checked)}/> Preserve log</label></div><h3>Observed Console Events ({allConsoleEvents.length})</h3>
                {allConsoleEvents.length ? (
                  allConsoleEvents.filter(ev => (consoleLevel === "all" || ev.kind === consoleLevel) && (ev.message || "").toLowerCase().includes(consoleQuery.toLowerCase())).map((ev, i) => (
                    <div key={i} className={"event mono consoleEntry level-" + ev.kind} style={{ flexDirection: "column", gap: 4 }}>
                      <div className="row gap wrap">
                        <span className={ev.kind === "error" || ev.kind === "exception" || ev.kind === "rejection" ? "sevTag high" : "sevTag low"}>
                          {ev.kind}
                        </span>
                        {ev.url && <span className="dim" style={{ fontSize: 11 }}>{ev.url}{ev.line ? `:${ev.line}:${ev.column || 1}` : ""}</span>}
                      </div>
                      <div>{ev.message}</div>
                      {ev.stack && <pre className="response" style={{ marginTop: 6, fontSize: 11 }}>{ev.stack}</pre>}
                    </div>
                  ))
                ) : (
                  <p className="hint">{deep ? "Capture completed; no console events were observed during this session." : "No browser capture yet. Run Capture console to collect real events."}</p>
                )}
              </div>

              <details className="surface pad localBridgePanel">
                <summary>Local app connection (optional)</summary>
                <button className="btn small secondary" type="button" onClick={async () => { try { await navigator.clipboard.writeText(`Add ${bridgeTag} before the application scripts in development only. Do not add it to production. Preserve CSP and frame security; if embedding is blocked, use HAR export instead. Verify network and console events in WingOS.`); } catch { setError("Clipboard unavailable"); } }}>Copy setup prompt</button>
                <p className="hint">Connect an app running on your own computer to observe its browser events. Add this script before app scripts in local development only; remove before production. A hosted scan cannot reach your computer’s localhost.</p>
                <div className="snippet">
                  <code>{bridgeTag}</code>
                  <button
                    type="button"
                    className="icon"
                    onClick={async () => {
                      await navigator.clipboard.writeText(bridgeTag).catch(() => {});
                      setBridgeCopied(true);
                      setTimeout(() => setBridgeCopied(false), 1500);
                    }}
                  >
                    {bridgeCopied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
                {project.url && ["localhost", "127.0.0.1"].includes(new URL(project.url).hostname) && (
                  <div style={{ marginTop: 10 }}>
                    <button type="button" className="btn small secondary" onClick={() => { setBridgeRunning(!bridgeRunning); setBridgeConnected(false); }}>
                      {bridgeRunning ? "Stop Local Preview" : "Open Local Dev Bridge"}
                    </button>
                    {bridgeRunning && (
                      <div style={{ marginTop: 10 }}>
                        <p className="mono dim">{bridgeConnected ? "Bridge connected" : "Waiting for bridge script…"}</p>
                        {bridgePerf.length > 0 && (
                          <div className="kvGrid mono" style={{ margin: "8px 0" }}>
                            {bridgePerf.map(([k, v]) => (
                              <div key={k}><span>{k}</span><strong>{v}{k !== "resources" ? " ms" : ""}</strong></div>
                            ))}
                          </div>
                        )}
                        <iframe title="Local dev bridge" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" width="100%" height="260" ref={frameRef} src={project.url} />
                      </div>
                    )}
                  </div>
                )}
              </details>

              <form
                className="surface pad flow"
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = String(new FormData(e.currentTarget).get("logs") || "");
                  const lines = txt.split("\n").filter((s) => s.trim()).map((message) => eventRow({ message, kind: /error|exception|failed/i.test(message) ? "error" : "log" }));
                  setEvents((prev) => [...prev, ...lines].slice(-200));
                  e.currentTarget.reset();
                }}
              >
                <textarea name="logs" rows={3} placeholder="Paste stack traces or runtime console output…" required />
                <button type="submit" className="btn small" style={{ width: "fit-content" }}>Add Console Output</button>
              </form>

              
            </div>
          )}

          {/* 5. PERFORMANCE */}
          {section === "performance" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Performance Analysis</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Clearly distinguishes <strong>Laboratory Measurements</strong> (Playwright/CDP) from <strong>Real-User Field Data</strong>.
                  </p>
                </div>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runDeepInspect}>
                  <Gauge size={14} /> Run Lab Measurement
                </button>
              </div>

              <ChartCard
                title="Page Loading Timeline"
                unit="ms"
                source="Browser Navigation & Paint APIs (Laboratory)"
                updatedAt={deep?.observedAt}
                explanation="Plots TTFB, FCP, LCP, DOMContentLoaded, and Load milestones from real headless Chrome."
                finding={deep?.performance?.lcpMs ? `LCP reached at ${deep.performance.lcpMs} ms.` : "Run Lab Measurement to populate timings."}
                action="Prioritize lowering TTFB first, then optimize hero LCP element and blocking scripts."
              >
                <PageLoadingTimeline perf={deep?.performance} />
              </ChartCard>

              <ChartCard
                title="JavaScript Main-Thread Execution (Long Tasks)"
                unit="ms"
                source="PerformanceObserver (longtask)"
                updatedAt={deep?.observedAt}
                explanation="Blocks longer than 50 ms that freeze scrolling, clicking, and input handling."
                finding={deep ? `${deep.performance.longTasks.length} long task(s), TBT = ${deep.performance.tbtMs} ms.` : "No long-task trace yet."}
                action="Code-split heavy dependencies and lazy-load charts or dialogs."
              >
                <JsExecutionTimeline longTasks={deep?.performance?.longTasks || []} />
              </ChartCard>

              {deep?.performance && (
                <div className="twoColCharts">
                  <div className="surface pad flow">
                    <h3>Unused JS &amp; CSS Estimates (CDP Coverage)</h3>
                    <div className="kvGrid mono">
                      <div><span>Unused JS</span><strong>{deep.performance.unusedJs?.unusedPct != null ? `${deep.performance.unusedJs.unusedPct}% (${Math.round(deep.performance.unusedJs.unusedBytes / 1024)} KB)` : "—"}</strong></div>
                      <div><span>Unused CSS Rules</span><strong>{deep.performance.unusedCss?.unusedPct != null ? `${deep.performance.unusedCss.unusedPct}% (${deep.performance.unusedCss.unusedRules}/${deep.performance.unusedCss.totalRules})` : "—"}</strong></div>
                    </div>
                  </div>
                  <div className="surface pad flow">
                    <h3>Third-Party Script Impact</h3>
                    <p className="mono dim" style={{ fontSize: 12 }}>
                      {deep.performance.thirdParty.count} external resource(s) · {(deep.performance.thirdParty.transferBytes / 1024).toFixed(1)} KB
                    </p>
                    {deep.performance.thirdParty.topHosts.map((h) => (
                      <div key={h.host} className="row spread mono" style={{ fontSize: 11 }}>
                        <span>{h.host}</span>
                        <span>{(h.bytes / 1024).toFixed(1)} KB</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <section className="flow">
                <h2>7-Point Metric Breakdown</h2>
                <div className="metricGuideGrid">
                  {perfGuide.map((m) => (
                    <article key={m.id} className="surface pad flow">
                      <div className="row spread wrap gap">
                        <strong>{m.label}</strong>
                        <span className="pillBadge" style={{ fontSize: 10 }}>{m.type}</span>
                      </div>
                      <div className="row spread">
                        <span className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{m.measured}</span>
                        <span className={"statusPill " + (m.status === "good" ? "ok" : m.status === "unavailable" ? "warn" : "bad")}>
                          {m.verdict}
                        </span>
                      </div>
                      <dl className="outcomeGrid">
                        <div><dt>1. Meaning</dt><dd>{m.meaning}</dd></div>
                        <div><dt>2. Cause</dt><dd>{m.cause}</dd></div>
                        <div><dt>3. Resource / Code</dt><dd className="mono">{m.resource}</dd></div>
                        <div><dt>4. How to improve</dt><dd className="orange">{m.improve}</dd></div>
                        <div><dt>5. Expected gain</dt><dd>{m.expected}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
              </section>

              
            </div>
          )}

          {/* 6. SEO */}
          {section === "seo" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>SEO &amp; Lighthouse</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Powered by cheerio — checks metadata, headings, Open Graph, JSON-LD, robots.txt, sitemap.xml, and broken links.
                  </p>
                </div>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runSeoInspect}>
                  <Search size={14} /> Run Deep SEO Scan
                </button>
              </div>

              <section className="surface pad flow"><div className="row spread wrap"><h3>Lighthouse navigation audit</h3><button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runLighthouse}>Run Lighthouse</button></div><div className="devToolbar"><label>Device <select value={device} onChange={e=>setDevice(e.target.value)}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label><span>Mode: Navigation · Public URLs only</span></div>{lighthouse ? <><div className="auditScoreGrid">{Object.entries(lighthouse.scores).map(([key,value]) => <ScoreRing key={key} label={key} score={value} detail="Google Lighthouse"/>)}</div><div className="flow">{lighthouse.audits.map(a => <details key={a.id}><summary>{a.title} {a.displayValue || ""}</summary><p>{a.description}</p><small>Score: {a.score == null ? "Not scored" : Math.round(a.score*100)}</small></details>)}</div></> : <p className="hint">Run to collect actual performance, accessibility, best practices and SEO audits. No estimated scores.</p>}</section>
              {seo ? (
                <>
                  <ScoreRing label="Technical SEO" score={seo.score} detail="WingOS audit score, not official Lighthouse" />
                  <div className="kvGrid mono">
                    <div><span>Technical SEO score</span><strong>{seo.score}%</strong></div>
                    <div><span>Technical Indexability</span><strong>{seo.indexability.technicalStatus}</strong></div>
                    <div><span>robots.txt</span><strong>HTTP {seo.crawlFiles.robotsTxt.status} {seo.crawlFiles.robotsTxt.blocksAll ? "(Blocks All!)" : ""}</strong></div>
                    <div><span>sitemap.xml</span><strong>HTTP {seo.crawlFiles.sitemapXml.status} ({seo.crawlFiles.sitemapXml.urlCount} URLs)</strong></div>
                    <div><span>Links</span><strong>{seo.links.internalCount} internal · {seo.links.externalCount} external</strong></div>
                    <div><span>Broken Sampled</span><strong>{seo.links.sampledBroken.length}</strong></div>
                  </div>
                  <div className="surface pad">
                    <span className="label">Google Search Console Status</span>
                    <p className="hint" style={{ marginTop: 4 }}>{seo.indexability.googleSearchConsole}</p>
                  </div>
                  <div className="twoColCharts">
                    <div className="surface pad flow">
                      <h3>Heading Outline ({seo.headings.count})</h3>
                      {seo.headings.outline.slice(0, 15).map((h, i) => (
                        <div key={i} className="mono" style={{ fontSize: 12, paddingLeft: (h.level - 1) * 12 }}>
                          <span className="orange">H{h.level}</span> {h.text}
                        </div>
                      ))}
                    </div>
                    <div className="surface pad flow">
                      <h3>Structured Data &amp; Social Tags</h3>
                      <div className="mono dim" style={{ fontSize: 11 }}>
                        OG Title: {seo.social.og.title || "Missing"} · OG Image: {seo.social.og.image ? "Present" : "Missing"}
                      </div>
                      <div className="mono dim" style={{ fontSize: 11 }}>
                        Twitter Card: {seo.social.twitter.card || "Missing"}
                      </div>
                      <div className="mono dim" style={{ fontSize: 11 }}>
                        JSON-LD: {seo.structuredData.length ? seo.structuredData.map((s) => s.type).join(", ") : "None detected"}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="chartEmpty">Click <strong>Run Deep SEO Scan</strong> to inspect metadata, robots.txt, sitemap.xml, headings, structured data, and broken links.</div>
              )}

              
            </div>
          )}

          {/* 7. API TESTING */}
          {section === "api-testing" && (
            <div className="flow">
              <h1>API Testing</h1>
              <section className="surface pad flow"><h3>Discovered API endpoints</h3><p className="hint">Observed browser Fetch/XHR requests and routes found in imported code. This is not a complete server route inventory.</p>{[...new Map([...(deep?.network || []).filter(n=>n.resourceType === "Fetch/XHR").map(n=>({method:n.method,path:n.url,source:"Observed browser",status:n.status})), ...(code.routes || []).map(n=>({...n,source:"Imported source"}))].map(n=>[n.method+" "+n.path,n])).values()].slice(0,80).map(n=><div className="row spread wrap" key={n.method+" "+n.path}><span className="mono">{n.method} {n.path}</span><small>{n.source} {n.status || ""}</small><button className="btn small secondary" type="button" onClick={()=>{try { setReqUrl(new URL(n.path, project.url || undefined).href); } catch { setReqUrl(n.path); }if(["GET","HEAD","POST","PUT","PATCH","DELETE","OPTIONS"].includes(n.method))setReqMethod(n.method);}}>Open request</button></div>)}{!deep?.network?.some(n=>n.resourceType === "Fetch/XHR") && !code.routes?.length && <p className="hint">Capture the website or import source to discover endpoints.</p>}</section>
              <form onSubmit={sendApiReq} className="surface pad flow">
                <div className="row spread wrap gap">
                  <h3>Send an API request</h3>
                  <div className="modeToggle">
                    <button type="button" className={reqMode === "server" ? "active" : ""} onClick={() => setReqMode("server")}>Via WingOS server</button>
                    <button type="button" className={reqMode === "browser" ? "active" : ""} onClick={() => setReqMode("browser")}>Browser Direct</button>
                  </div>
                </div>
                <p className="hint">Choose the HTTP method and endpoint. Server mode measures the request from WingOS; browser mode is subject to the target’s CORS policy.</p>
                <div className="row gap requestBar">
                  <select value={reqMethod} onChange={(e) => setReqMethod(e.target.value)}>
                    {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].map((m) => <option key={m}>{m}</option>)}
                  </select>
                  <input value={reqUrl} onChange={(e) => setReqUrl(e.target.value)} placeholder="https://api.example.com/health" required />
                  <button type="submit" className="btn small" disabled={Boolean(busy)}><Play size={13} /> Send</button>
                </div>
                <div className="twoColForm">
                  <label>Headers (JSON)<textarea rows={4} className="mono" value={reqHeaders} onChange={(e) => setReqHeaders(e.target.value)} /></label>
                  {!["GET", "HEAD"].includes(reqMethod) && (
                    <label>Body<textarea rows={4} className="mono" value={reqBody} onChange={(e) => setReqBody(e.target.value)} /></label>
                  )}
                </div>
                {reply && (
                  <div className="flow">
                    <span className="mono orange">HTTP {reply.status} · {reply.ms} ms · {reply.contentType}</span>
                    <pre className="response">{reply.body || "(empty)"}</pre>
                  </div>
                )}
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runTask("Calling Collection Proxy", async () => setPmResult(await api("postman/rapid", { path: pmPath, method: pmMethod })));
                }}
                className="surface pad flow"
              >
                <div className="row spread">
                  <h3>API Collection Proxy</h3>
                  <span className={"statusPill " + (providers.postman ? "ok" : "warn")}>{providers.postman ? "Configured" : "Unavailable"}</span>
                </div>
                <div className="row gap requestBar">
                  <select value={pmMethod} onChange={(e) => setPmMethod(e.target.value)}>
                    {["GET", "POST", "PUT", "DELETE"].map((m) => <option key={m}>{m}</option>)}
                  </select>
                  <input value={pmPath} onChange={(e) => setPmPath(e.target.value)} placeholder="/collections" />
                  <button type="submit" className="btn small secondary" disabled={!providers.postman || Boolean(busy)}>Send</button>
                </div>
                {pmResult && <pre className="response">{typeof pmResult.data === "string" ? pmResult.data : JSON.stringify(pmResult.data, null, 2)}</pre>}
              </form>
            </div>
          )}

          {/* 8. SOURCE CODE (CodeMirror 6 + Full Repo Mindmap!) */}
          {section === "source-code" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Source Code &amp; Repo Mindmap</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Explore the complete repository file mindmap (Overview + every file, purpose &amp; connections) or read source code in CodeMirror 6.
                  </p>
                </div>
                <div className="modeToggle">
                  <button type="button" className={sourceSubTab === "mindmap" ? "active" : ""} onClick={() => setSourceSubTab("mindmap")}>
                    Full Repo Mindmap ({explorerFiles.length})
                  </button>
                  <button type="button" className={sourceSubTab === "editor" ? "active" : ""} onClick={() => setSourceSubTab("editor")}>
                    CodeMirror 6 Editor
                  </button>
                </div>
              </div>

              <div className="surface pad row spread wrap gap">
                <form
                  className="row gap wrap"
                  style={{ flex: 1 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    runTask("Loading repository tree & routes", async () => {
                      await loadGitHubMetadata(repoInput, activeBranch);
                      setCode(await api("github/repo", { repo: repoInput }));
                    });
                  }}
                >
                  <input value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/repository" style={{ maxWidth: 260 }} />
                  {branches.length > 0 && (
                    <select
                      value={activeBranch}
                      onChange={(e) => {
                        setActiveBranch(e.target.value);
                        loadGitHubMetadata(repoInput, e.target.value);
                      }}
                      style={{ maxWidth: 160 }}
                      aria-label="Branch selector"
                    >
                      {branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                    </select>
                  )}
                  <button type="submit" className="btn small" disabled={!repoInput.trim() || Boolean(busy)}>Load Repo</button>
                </form>
                <div className="row gap">
                  {onImport && !project.localOnly && (
                    <button type="button" className="btn small secondary" onClick={onImport}>Connect GitHub</button>
                  )}
                  <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}>
                    <FolderCode size={14} /> Scan Local Folder
                  </button>
                </div>
              </div>

              {sourceSubTab === "mindmap" ? (
                <RepoMindmap
                  repoName={repoInput || project.name}
                  treeFiles={explorerFiles}
                  code={code}
                  localFiles={localFileObjs}
                  onOpenFile={(filePath) => openFileInEditor(filePath)}
                />
              ) : (
                <CodeViewer
                  files={explorerFiles}
                  activeFile={activeFile}
                  openTabs={openTabs}
                  highlightLines={highlightLines}
                  loadingFile={fileBusy}
                  error={fileError}
                  repo={repoInput || project.repo}
                  branch={activeBranch}
                  onSelectFile={(p) => openFileInEditor(p)}
                  onCloseTab={(p) => {
                    setOpenTabs((tabs) => tabs.filter((t) => t !== p));
                    if (activeFile?.path === p) setActiveFile(null);
                  }}
                />
              )}

              {code.routes?.length > 0 && (
                <div className="surface pad flow">
                  <h3>Detected Route Handlers ({code.routes.length})</h3>
                  <DataTable
                    data={code.routes}
                    columns={[
                      { accessorKey: "method", header: "Method", cell: (c) => <span className="orange mono">{c.getValue()}</span> },
                      { accessorKey: "path", header: "Path", cell: (c) => <span className="mono">{c.getValue()}</span> },
                      {
                        accessorKey: "file",
                        header: "File",
                        cell: (c) => (
                          <button type="button" className="textLink mono" onClick={() => openFileInEditor(c.getValue(), c.row.original.line)}>
                            {c.getValue()}:{c.row.original.line}
                          </button>
                        ),
                      },
                    ]}
                    searchPlaceholder="Filter routes…"
                  />
                </div>
              )}
            </div>
          )}

          {/* 9. SECURITY */}
          {section === "security" && (
            <div className="flow">
              <h1>Security Audit</h1>
              <div className="twoColCharts">
                <div className="surface pad flow">
                  <div className="row spread">
                    <h3>HTTP Security Headers</h3>
                    {audits.security && <span className="pillBadge">{audits.security.score}%</span>}
                  </div>
                  {audits.security ? (
                    audits.security.checks.map((c) => (
                      <div key={c.id} className="checkRow" title={`${c.label}: ${c.detail || (c.pass ? "Passed" : "Needs review")}`}>
                        {c.pass ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className="orange" />}
                        <div><strong>{c.label}</strong><div className="mono dim" style={{ fontSize: 11 }}>{c.detail}</div></div>
                      </div>
                    ))
                  ) : (
                    <p className="hint">Run HTTP & headers to verify response security headers.</p>
                  )}
                </div>
                <ChartCard
                  title="Findings by Severity"
                  unit="issues"
                  source="WingOS Central Findings Engine"
                  explanation="Counts all active verified findings grouped by impact level."
                >
                  <SeverityChart findings={findings} />
                </ChartCard>
              </div>
              
            </div>
          )}

          {/* 10. MONITORING */}
          {section === "monitoring" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Monitoring &amp; Historical Metrics</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Only real stored measurements appear in historical charts — zero synthetic baselines.
                  </p>
                </div>
                {!project.localOnly && project.url && (
                  <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runAvailabilityCheck}>
                    <RefreshCw size={14} /> Run Availability Check
                  </button>
                )}
              </div>

              <MonitorHistoryCharts samples={monitors} />

              {project.url && (
                <form onSubmit={runLoadTest} className="surface pad flow">
                  <h3>Light traffic test</h3>
                  <p className="hint">Sends real GET requests to an endpoint you own or have permission to test. Keep the number low on production; every request uses server resources.</p>
                  <div className="row gap wrap">
                    <label style={{ margin: 0, width: 120 }}>Total requests<input type="number" min={2} max={20} value={ltRequests} onChange={(e) => setLtRequests(Number(e.target.value))} /></label>
                    <label style={{ margin: 0, width: 120 }}>Parallel requests<input type="number" min={1} max={5} value={ltConcurrency} onChange={(e) => setLtConcurrency(Number(e.target.value))} /></label>
                    <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={ltAuthorized} onChange={(e) => setLtAuthorized(e.target.checked)} required /> I own / have permission to test this URL</label>
                    <button type="submit" className="btn small" disabled={Boolean(busy) || !ltAuthorized}>Start traffic test</button>
                  </div>
                  {loadTestResult && (
                    <div className="flow">
                      <div className="kvGrid mono">
                        <div><span>Requests completed</span><strong>{loadTestResult.requests}</strong></div>
                        <div><span>Succeeded</span><strong>{loadTestResult.succeeded ?? "—"}</strong></div>
                        <div><span>Failed</span><strong>{loadTestResult.failed ?? "—"}</strong></div>
                        <div><span>Requests / second</span><strong>{loadTestResult.requestsPerSecond ?? "—"}</strong></div>
                        <div><span>Success Rate</span><strong>{loadTestResult.successRate}%</strong></div>
                        <div><span>Average response time</span><strong>{loadTestResult.avgMs} ms</strong></div>
                        <div title="95% of measured requests finished within this time"><span>95th percentile latency</span><strong>{loadTestResult.p95Ms} ms</strong></div>
                        <div><span>Total Duration</span><strong>{loadTestResult.totalDurationMs} ms</strong></div>
                      </div>
                      <LoadTestChart result={loadTestResult} />
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* 11. REPORTS */}
          {section === "reports" && (
            <div className="flow">
              <h1>Reports &amp; Snapshots</h1>
              <div className="surface pad row spread wrap gap">
                <input value={reportLabel} onChange={(e) => setReportLabel(e.target.value)} placeholder="Snapshot label…" style={{ maxWidth: 320 }} />
                <div className="row gap">
                  <button type="button" className="btn small" disabled={!hasAny || Boolean(busy) || project.localOnly} onClick={saveSnapshot}>
                    <Save size={14} /> Save Snapshot
                  </button>
                  <button type="button" className="btn small secondary" disabled={!hasAny} onClick={() => exportPdf()}><Download size={14} /> Download PDF</button>
                  <button type="button" className="btn small secondary" disabled={!hasAny} onClick={exportJson}>
                    <Download size={14} /> Export JSON
                  </button>
                </div>
              </div>
              <div className="surface pad flow">
                <h3>Saved History ({savedReports.length})</h3>
                {savedReports.length ? (
                  savedReports.map((r) => (
                    <article key={r.id} className="finding row spread gap wrap">
                      <div>
                        <strong>{r.label}</strong>
                        <p className="mono dim">{new Date(r.created).toLocaleString()} · {r.summary?.requests ?? 0} req · {r.summary?.failed ?? 0} failed</p>
                      </div>
                      <div className="row gap">
                        <button type="button" className="btn small secondary" onClick={() => exportPdf(r)}><Download size={14} /> PDF</button>
                        <button
                          type="button"
                          className="btn small secondary"
                          onClick={() => {
                            if (Array.isArray(r.payload?.network)) setNetwork(r.payload.network);
                            if (Array.isArray(r.payload?.events)) setEvents(r.payload.events);
                            setSection("overview");
                            setNotice("Loaded snapshot: " + r.label);
                          }}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="icon"
                          onClick={async () => {
                            await api(`projects/${project.id}/reports/${r.id}`, null, "DELETE").catch(() => {});
                            loadReports();
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="hint">No saved reports yet for this project.</p>
                )}
              </div>
            </div>
          )}

          {/* 12. PROJECT CONNECTION */}
          {section === "connection" && <ProjectConnectionView project={project} />}
        </section>
      </div>

      <input hidden type="file" accept=".har,.json" ref={harRef} onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        runTask("Importing HAR", async () => {
          const parsed = readReport(await f.text());
          setNetwork((n) => [...n, ...parsed.network.map((x) => ({ ...x, source: parsed.source }))].slice(-500));
          setEvents((ev) => [...ev, ...parsed.events].slice(-200));
          setSection("network");
        });
      }} />
      <input hidden type="file" multiple webkitdirectory="" ref={folderRef} onChange={handleFolderScan} />

      <AiSuggestionsPanel section={section} findings={findings} execResult={execResult} aiBusy={aiBusy} onRunExecutor={runAiExecutor} onViewSource={openFileInEditor} />

      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        modules={PROJECT_SECTIONS.map((s) => ({ id: s.id, title: s.label, icon: s.icon }))}
        actions={cmdActions}
        onSelectModule={setSection}
      />
    </main>
  );
}
