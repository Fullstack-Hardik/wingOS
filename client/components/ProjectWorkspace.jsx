"use client";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  Waypoints,
  SquareTerminal,
  Gauge,
  SearchCheck,
  Send,
  Users,
  LineChart,
  FileJson,
  Wrench,
  Settings,
  ArrowLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Command,
  Loader2,
  Save,
  Download,
  Printer,
  Trash2,
  RefreshCw,
  FolderCode,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Box,
  Compass,
  MonitorPlay,
  ExternalLink,
  Lock,
  PlugZap,
} from "lucide-react";
import { Brand } from "./Brand";
import Assistant from "./Assistant";
import { useTheme } from "./ThemeProvider";
import CommandPalette from "./CommandPalette";
import DataTable from "./DataTable";
import AiSuggestionsPanel from "./AiSuggestionsPanel";
import ProjectConnectionView from "./ProjectConnectionView";
import ConsolePanel from "../features/console/ConsolePanel";
import NetworkPanel from "../features/network/NetworkPanel";
import ApiTestingWorkspace from "../features/api-testing/ApiTestingWorkspace";
import TrafficTestingWorkspace from "../features/traffic-testing/TrafficTestingWorkspace";
import AdminApiHealthCenter from "../features/admin/AdminApiHealthCenter";
import { api } from "../lib/api.mjs";
import { insights, eventRow, requestRow, readReport } from "../lib/inspect.mjs";
import { computeAudits } from "../lib/outcomes.mjs";
import { buildCentralFindings, buildPerformanceMetricsGuide } from "../lib/findings.mjs";
import { buildCategorizedRecommendations, RECOMMENDATION_CATEGORIES } from "../lib/recommendations.mjs";
import { fromFolder } from "../lib/source.mjs";

const CodeViewer = dynamic(() => import("./CodeViewer"), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading CodeMirror 6 editor…</div>,
});
const RepoMindmap = dynamic(() => import("./RepoMindmap"), {
  ssr: false,
  loading: () => <div className="chartEmpty">Loading repository mindmap…</div>,
});
const ChartCard = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ChartCard), { ssr: false });
const ResourceSizeChart = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ResourceSizeChart), { ssr: false });
const JsExecutionTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.JsExecutionTimeline), { ssr: false });
const PageLoadingTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.PageLoadingTimeline), { ssr: false });
const MonitorHistoryCharts = dynamic(() => import("./charts/ChartsSuite").then((m) => m.MonitorHistoryCharts), { ssr: false });
const StatusDistributionChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.StatusDistributionChart), { ssr: false });
const SeverityChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.SeverityChart), { ssr: false });

export const PROJECT_SECTIONS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "network", label: "Network", icon: Waypoints },
  { id: "console", label: "Console", icon: SquareTerminal },
  { id: "performance", label: "Performance", icon: Gauge },
  { id: "seo-a11y", label: "SEO & Accessibility", icon: SearchCheck },
  { id: "api-testing", label: "API Testing", icon: Send },
  { id: "traffic-testing", label: "Traffic Testing", icon: Users },
  { id: "monitoring", label: "Monitoring", icon: LineChart },
  { id: "reports", label: "Reports", icon: FileJson },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "settings", label: "Settings", icon: Settings },
];

const REPORT_CATEGORIES = [
  "All",
  "Website Analysis",
  "Performance Audit",
  "SEO Audit",
  "Accessibility Audit",
  "Network Analysis",
  "Console Analysis",
  "Traffic Test",
  "Monitoring Report",
  "Repository Analysis",
];

const emptyCode = { files: 0, available: 0, routes: [], notes: [], packages: [], imports: [] };

function loadState(projectId) {
  try {
    const raw = sessionStorage.getItem(`wingos_v3_${projectId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function ProjectWorkspace({ onImport, project, user = null, onExit, providers = {} }) {
  const { theme, toggleTheme } = useTheme();
  const harRef = useRef(null);
  const folderRef = useRef(null);

  const initial = useMemo(() => (project.localOnly ? null : loadState(project.id)), [project.id, project.localOnly]);
  const defaultTab =
    project.tab === "Source Code" ? "tools" : project.url ? "overview" : project.repo || project.initialCode ? "tools" : "overview";

  const [section, setSection] = useState(defaultTab);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [cmdOpen, setCmdOpen] = useState(false);

  // Real observed telemetry state (zero fake/random defaults!)
  const [page, setPage] = useState(initial?.page || null);
  const [deep, setDeep] = useState(null);
  const [seo, setSeo] = useState(initial?.seo || null);
  const [lhAudit, setLhAudit] = useState(initial?.lhAudit || null);
  const [sslInfo, setSslInfo] = useState(initial?.sslInfo || null);
  const [network, setNetwork] = useState(initial?.network || []);
  const [events, setEvents] = useState(initial?.events || []);
  const [code, setCode] = useState(project.initialCode || initial?.code || emptyCode);
  const [monitors, setMonitors] = useState([]);
  const [monitorIntervalSec, setMonitorIntervalSec] = useState(0);

  // Execution lifecycle feedback
  const [lifecycle, setLifecycle] = useState({ status: "IDLE", stage: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // SEO & A11y sub-tab
  const [auditCatTab, setAuditCatTab] = useState("seo"); // seo | accessibility | best-practices | performance | storage

  // Recommendations tab
  const [recCat, setRecCat] = useState("All");

  // Tools sub-tab (preserves Source Code, Repo Mindmap, Project Connection, Browser & YouTube!)
  const [toolTab, setToolTab] = useState(project.tab === "Source Code" || project.repo ? "source" : "utilities");
  const [sourceSubTab, setSourceSubTab] = useState("mindmap");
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

  // Reports state
  const [savedReports, setSavedReports] = useState([]);
  const [reportLabel, setReportLabel] = useState("");
  const [reportCat, setReportCat] = useState("Website Analysis");
  const [reportFilterCat, setReportFilterCat] = useState("All");
  const [reportSearch, setReportSearch] = useState("");

  useEffect(() => {
    api("agents").then(setAiStatus).catch(() => setAiStatus({ planner: "Unavailable", executor: "Unavailable" }));
  }, []);

  useEffect(() => {
    if (project.localOnly) return;
    try {
      sessionStorage.setItem(
        `wingos_v3_${project.id}`,
        JSON.stringify({
          page,
          seo,
          sslInfo,
          lhAudit: lhAudit ? { ...lhAudit, categories: lhAudit.categories } : null,
          network: network.slice(-150),
          events: events.slice(-80),
          code,
          planResult,
          execResult,
        }),
      );
    } catch {}
  }, [project.id, project.localOnly, page, seo, sslInfo, lhAudit, network, events, code, planResult, execResult]);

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

  const loadGitHubMetadata = useCallback(async (slug, ref = "HEAD") => {
    if (!slug) return;
    try {
      const [br, tr] = await Promise.all([
        api(`github/branches?repo=${encodeURIComponent(slug)}`).catch(() => ({ branches: [] })),
        api("github/tree", { repo: slug, ref }).catch(() => ({ files: [] })),
      ]);
      if (br.branches?.length) setBranches(br.branches);
      if (tr.files?.length) setTreeFiles(tr.files);
    } catch {}
  }, []);

  useEffect(() => {
    loadReports();
    loadMonitors();
    if (!project.localOnly && project.repo) {
      loadGitHubMetadata(project.repo, activeBranch);
      if (!project.initialCode && !code.files) {
        api("github/repo", { repo: project.repo }).then(setCode).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Optional auto-interval monitoring poll while tab stays open
  useEffect(() => {
    if (!monitorIntervalSec || !project.url || project.localOnly) return;
    const id = setInterval(() => {
      api(`projects/${project.id}/monitors/check`, {})
        .then((res) => {
          if (res.sample) setMonitors((prev) => [res.sample, ...prev]);
        })
        .catch(() => {});
    }, monitorIntervalSec * 1000);
    return () => clearInterval(id);
  }, [monitorIntervalSec, project.id, project.url, project.localOnly]);

  const runTask = useCallback(
    async (label, stage, fn) => {
      if (busy) return;
      setError("");
      setNotice("");
      setBusy(label);
      setLifecycle({ status: "RUNNING", stage: stage || label });
      try {
        await fn();
        setLifecycle((prev) => (prev.status === "FAILED" ? prev : { status: "COMPLETED", stage: "Completed" }));
      } catch (e) {
        setError(e.message || "Operation failed.");
        setLifecycle({ status: "FAILED", stage: e.message || "Failed" });
      } finally {
        setBusy("");
      }
    },
    [busy],
  );

  // Unified real capture for Console & Network (Playwright + CDP)
  const runLiveBrowserCapture = ({ preserve = false } = {}) =>
    runTask("Capturing live browser telemetry", "Connecting to browser worker", async () => {
      if (!project.url) throw Error("Add a URL to this project first.");
      setLifecycle({ status: "RUNNING", stage: "Opening target website & capturing CDP activity" });
      const result = await api("inspect/deep", {
        url: project.url,
        projectId: project.localOnly ? undefined : project.id,
      });
      setDeep(result);
      if (preserve) {
        setEvents((prev) => [...prev, ...(result.console || [])].slice(-300));
      } else {
        setEvents(result.console || []);
      }
      setNotice(`Captured ${result.network.length} network request(s) and ${result.console.length} console event(s) in ${(result.durationMs / 1000).toFixed(1)}s.`);
      loadMonitors();
    });

  // Single primary action for Performance: Run Performance Audit (self-hosted Lighthouse!)
  const runPerformanceAudit = (force = true) =>
    runTask("Running Lighthouse Performance Audit", "Running Lighthouse", async () => {
      if (!project.url) throw Error("Add a URL to run Performance Audit.");
      const res = await api("audit/performance", {
        url: project.url,
        projectId: project.localOnly ? undefined : project.id,
        force,
        formFactor: "desktop",
      });
      setLhAudit(res.audit);
      setNotice(
        `Performance Audit completed${res.audit.reusedCache ? " (reused cached run)" : ""} — Performance ${res.audit.scores?.performance ?? "—"}, LCP ${res.audit.metrics?.lcpMs ?? "—"} ms.`,
      );
      loadMonitors();
    });

  // Single primary action for SEO & Accessibility: Run Full Website Audit
  const runFullAudit = () =>
    runTask("Running Full Website Audit", "Running SEO, Lighthouse, Accessibility & SSL checks", async () => {
      if (!project.url) throw Error("Add a URL to run Full Website Audit.");
      const res = await api("audit/full", {
        url: project.url,
        projectId: project.localOnly ? undefined : project.id,
        force: false,
        includeDeep: true,
      });
      if (res.page) setPage(res.page);
      if (res.ssl) setSslInfo(res.ssl);
      if (res.seo) setSeo(res.seo);
      if (res.lighthouse) setLhAudit(res.lighthouse);
      if (res.deep) {
        setDeep(res.deep);
        setEvents(res.deep.console || []);
      }
      setLifecycle({
        status: res.status || "COMPLETED",
        stage: res.errors?.length ? `Finished with ${res.errors.length} sub-audit error(s)` : "All audits complete",
      });
      setNotice(
        `Full Website Audit ${res.status}: SEO ${res.lighthouse?.scores?.seo ?? res.seo?.score ?? "—"}, Accessibility ${res.lighthouse?.scores?.accessibility ?? "—"}, Best Practices ${res.lighthouse?.scores?.bestPractices ?? "—"}.`,
      );
      loadMonitors();
    });

  const runAvailabilityAndSsl = () =>
    runTask("Checking availability & SSL certificate", "Checking HTTP status & TLS certificate", async () => {
      if (!project.url) throw Error("Add a URL first.");
      const [monRes, sslRes] = await Promise.all([
        api(`projects/${project.id}/monitors/check`, {}),
        api("monitors/ssl", { url: project.url }).catch(() => null),
      ]);
      if (monRes?.sample) setMonitors((prev) => [monRes.sample, ...prev]);
      if (sslRes?.ssl) setSslInfo(sslRes.ssl);
      setNotice(
        monRes.sample?.available
          ? `HTTP ${monRes.sample.httpStatus} (${monRes.sample.ttfbMs} ms)${sslRes?.ssl?.daysRemaining != null ? ` · SSL expires in ${sslRes.ssl.daysRemaining}d` : ""}`
          : `Unreachable: ${monRes.error || "Check failed"}`,
      );
    });

  // Derived data (100% real observed inputs)
  const devNetwork = useMemo(() => {
    if (deep?.network?.length) return deep.network;
    return network.map((r, i) => ({
      id: `manual-${i}`,
      name: String(r.path || "/").split("/").filter(Boolean).pop() || "/",
      url: r.path,
      method: r.method,
      status: r.status,
      resourceType: "Fetch/XHR",
      initiator: r.source || "API Testing",
      transferSize: r.bytes || 0,
      resourceSize: r.bytes || 0,
      durationMs: r.ms,
      startOffsetMs: i * 30,
      failed: !r.status || r.status >= 400,
      timings: r.timings || { ttfbMs: r.ms || 0 },
    }));
  }, [deep, network]);

  const { summary } = useMemo(() => insights(network, events, code), [network, events, code]);
  const audits = useMemo(() => computeAudits(page, network, events), [page, network, events]);
  const findings = useMemo(
    () => buildCentralFindings({ project, page, deep, seo, network, events, code }),
    [project, page, deep, seo, network, events, code],
  );
  const categorizedRecs = useMemo(
    () => buildCategorizedRecommendations({ findings, lighthouse: lhAudit }),
    [findings, lhAudit],
  );
  const perfGuide = useMemo(
    () => buildPerformanceMetricsGuide(deep, page, network),
    [deep, page, network],
  );

  // 8 Primary Overview Health Cards (strictly "Not analyzed yet" when unrun)
  const overviewCards = useMemo(() => {
    const latestMon = monitors[0];
    const availStatus = latestMon
      ? latestMon.available
        ? `HTTP ${latestMon.httpStatus}`
        : "Offline / Error"
      : page?.status
        ? `HTTP ${page.status}`
        : deep?.status
          ? `HTTP ${deep.status}`
          : "Not analyzed yet";
    const availOk = availStatus.startsWith("HTTP 2") || availStatus.startsWith("HTTP 3");
    const perfScore = lhAudit?.scores?.performance ?? null;
    const seoScore = lhAudit?.scores?.seo ?? seo?.score ?? null;
    const a11yScore = lhAudit?.scores?.accessibility ?? null;
    const bpScore = lhAudit?.scores?.bestPractices ?? null;
    const loadMs = deep?.performance?.loadEventMs ?? lhAudit?.metrics?.interactiveMs ?? page?.ms ?? null;
    const netCount = deep?.network?.length || network.length || null;
    const jsErrCount = deep?.console
      ? deep.console.filter((c) => c.level === "error" || ["error", "exception", "rejection"].includes(c.kind)).length
      : events.length
        ? events.filter((c) => ["error", "exception", "rejection"].includes(c.kind)).length
        : null;

    return [
      {
        title: "Website Availability",
        value: availStatus,
        unit: "",
        source: latestMon ? latestMon.source : page ? "HTTP Check" : deep ? "Playwright CDP" : "—",
        at: latestMon?.created || page?.observedAt || deep?.observedAt || null,
        desc: "Live HTTP reachability from server worker.",
        tone: availStatus === "Not analyzed yet" ? "neutral" : availOk ? "good" : "bad",
        target: "monitoring",
      },
      {
        title: "Performance Score",
        value: perfScore != null ? `${perfScore}` : "Not analyzed yet",
        unit: perfScore != null ? "/ 100" : "",
        source: lhAudit ? `Lighthouse ${lhAudit.engineVersion}` : "—",
        at: lhAudit?.fetchedAt || null,
        desc: "Self-hosted lab score (FCP, LCP, TBT, CLS, SI).",
        tone: perfScore == null ? "neutral" : perfScore >= 90 ? "good" : perfScore >= 50 ? "warn" : "bad",
        target: "performance",
      },
      {
        title: "SEO Score",
        value: seoScore != null ? `${seoScore}` : "Not analyzed yet",
        unit: seoScore != null ? "/ 100" : "",
        source: lhAudit ? "Lighthouse SEO" : seo ? "cheerio SEO" : "—",
        at: lhAudit?.fetchedAt || seo?.observedAt || null,
        desc: "Technical crawlability & metadata checks.",
        tone: seoScore == null ? "neutral" : seoScore >= 90 ? "good" : seoScore >= 60 ? "warn" : "bad",
        target: "seo-a11y",
      },
      {
        title: "Accessibility Score",
        value: a11yScore != null ? `${a11yScore}` : "Not analyzed yet",
        unit: a11yScore != null ? "/ 100" : "",
        source: lhAudit ? "Lighthouse A11y" : "—",
        at: lhAudit?.fetchedAt || null,
        desc: "WCAG automated rules (plus manual checks).",
        tone: a11yScore == null ? "neutral" : a11yScore >= 90 ? "good" : a11yScore >= 60 ? "warn" : "bad",
        target: "seo-a11y",
      },
      {
        title: "Best Practices Score",
        value: bpScore != null ? `${bpScore}` : "Not analyzed yet",
        unit: bpScore != null ? "/ 100" : "",
        source: lhAudit ? "Lighthouse BP" : "—",
        at: lhAudit?.fetchedAt || null,
        desc: "HTTPS, console hygiene, and modern web standards.",
        tone: bpScore == null ? "neutral" : bpScore >= 90 ? "good" : bpScore >= 60 ? "warn" : "bad",
        target: "seo-a11y",
      },
      {
        title: "Page Load Time",
        value: loadMs != null ? `${loadMs}` : "Not analyzed yet",
        unit: loadMs != null ? "ms" : "",
        source: deep ? "Navigation API" : lhAudit ? "Lighthouse Lab" : page ? "HTTP Fetch" : "—",
        at: deep?.observedAt || lhAudit?.fetchedAt || page?.observedAt || null,
        desc: "Measured laboratory load duration.",
        tone: loadMs == null ? "neutral" : loadMs <= 2500 ? "good" : loadMs <= 5000 ? "warn" : "bad",
        target: "performance",
      },
      {
        title: "Network Requests",
        value: netCount != null ? `${netCount}` : "Not analyzed yet",
        unit: netCount != null ? "req" : "",
        source: deep ? "Playwright CDP" : network.length ? "API / HAR" : "—",
        at: deep?.observedAt || null,
        desc: "Captured requests in current inspection.",
        tone: "neutral",
        target: "network",
      },
      {
        title: "JavaScript Errors",
        value: jsErrCount != null ? `${jsErrCount}` : "Not analyzed yet",
        unit: jsErrCount != null ? "err" : "",
        source: deep ? "Playwright Console" : events.length ? "Console Log" : "—",
        at: deep?.observedAt || null,
        desc: "Runtime exceptions, rejections & console.error().",
        tone: jsErrCount == null ? "neutral" : jsErrCount === 0 ? "good" : "bad",
        target: "console",
      },
    ];
  }, [monitors, page, deep, lhAudit, seo, network, events]);

  // AI handlers
  async function runAiPlanner() {
    setAiBusy("plan");
    setError("");
    try {
      const missingInfo = [
        !lhAudit && "Lighthouse audit not run yet",
        !deep && "Playwright CDP capture not run yet",
        !seo && "cheerio technical SEO scan not run yet",
      ].filter(Boolean);
      const res = await api("ai/plan", {
        project: { name: project.name, envType: project.envType, url: project.url, repo: project.repo },
        telemetrySummary: {
          requests: devNetwork.length,
          failed: devNetwork.filter((r) => r.failed || r.status >= 400).length,
          consoleErrors: events.filter((c) => c.level === "error" || c.kind === "error").length,
          lighthouseScores: lhAudit?.scores || null,
        },
        findings,
        missingInfo,
      });
      setPlanResult(res);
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
      const res = await api("ai/execute", {
        project: { name: project.name, envType: project.envType },
        plan: planResult?.plan || "",
        findings,
        sourceContext: (code.routes || []).slice(0, 8).map((r) => `${r.method} ${r.path} -> ${r.file}:${r.line}`),
        question: customQ,
      });
      setExecResult(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setAiBusy("");
    }
  }

  const openFileInEditor = useCallback(
    async (filePath, lineNum = null) => {
      setSection("tools");
      setToolTab("source");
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
        setActiveFile(await api("github/file", { repo: slug, path: filePath, ref: activeBranch }));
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
    runTask("Scanning local folder", "Reading local source files", async () => {
      const scanned = await fromFolder(files);
      setCode(scanned);
      setLocalFileObjs(files.slice(0, 260));
      const contents = {};
      for (const f of files.slice(0, 60)) {
        if (f.size < 120000 && !/(\.env|\.pem|\.key|node_modules)/i.test(f.webkitRelativePath || f.name)) {
          contents[(f.webkitRelativePath || f.name).replace(/^[^/]+\//, "")] = await f.text().catch(() => "");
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
      setSection("tools");
      setToolTab("source");
      setSourceSubTab("mindmap");
      setNotice(`Mapped ${files.length} local files (${scanned.routes.length} routes).`);
    });
  }

  function saveSnapshot() {
    if (project.localOnly) return;
    runTask("Saving report", "Persisting snapshot", async () => {
      const label = reportLabel.trim() || `[${reportCat}] ${project.name} · ${new Date().toLocaleString()}`;
      const netSource = devNetwork.map((r) => ({
        method: String(r.method || "GET"),
        path: String(r.url || "/"),
        status: Number(r.status) || 0,
        ms: typeof r.durationMs === "number" ? r.durationMs : null,
        source: String(r.initiator || "CDP").slice(0, 40),
      }));
      const evSource = events.map((ev) => ({
        kind: String(ev.kind || ev.level || "log"),
        message: String(ev.message || ""),
      }));
      const created = await api(`projects/${project.id}/reports`, {
        label,
        summary,
        payload: { network: netSource.slice(-150), events: evSource.slice(-80) },
      });
      setSavedReports((prev) => [created, ...prev]);
      setReportLabel("");
      setNotice("Report saved.");
    });
  }

  function exportAllJson() {
    downloadFile(
      `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-wingos-report.json`,
      JSON.stringify(
        { project: { name: project.name, url: project.url, repo: project.repo }, exportedAt: new Date().toISOString(), page, sslInfo, lhAudit, seo, findings, recommendations: categorizedRecs, monitors },
        null,
        2,
      ),
      "application/json",
    );
  }

  function exportFindingsCsv() {
    const hdr = ["id", "severity", "category", "title", "affectedUrl", "evidence", "suggestedFix"];
    const cell = (v) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [hdr.join(","), ...findings.map((f) => hdr.map((k) => cell(f[k])).join(","))];
    downloadFile(`${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-findings.csv`, lines.join("\n"), "text/csv;charset=utf-8");
  }

  const explorerFiles = useMemo(() => {
    if (treeFiles.length) return treeFiles;
    const set = new Set([
      ...(code.routes || []).map((r) => r.file),
      ...(code.notes || []).map((n) => n.file),
      ...(code.imports || []).map((i) => i.from),
    ]);
    return [...set].sort().map((p) => ({ path: p, size: 0, sensitive: false }));
  }, [treeFiles, code]);

  const uptimePct = useMemo(() => {
    if (!monitors.length) return null;
    return Math.round((monitors.filter((m) => m.available).length / monitors.length) * 1000) / 10;
  }, [monitors]);

  const hasAny = Boolean(page || deep || seo || lhAudit || network.length || events.length || code.files);
  const consoleErrBadge = events.filter((c) => c.level === "error" || ["error", "exception", "rejection"].includes(c.kind)).length;

  const filteredReports = savedReports.filter((r) => {
    const matchCat = reportFilterCat === "All" || r.label.toLowerCase().includes(reportFilterCat.toLowerCase());
    const matchQ = !reportSearch.trim() || r.label.toLowerCase().includes(reportSearch.trim().toLowerCase());
    return matchCat && matchQ;
  });

  const cmdActions = [
    ...(project.url ? [{ id: "perf", label: "Run Performance Audit (Lighthouse)", icon: Gauge, run: () => runPerformanceAudit(true) }] : []),
    ...(project.url ? [{ id: "full", label: "Run Full Website Audit (SEO & A11y)", icon: SearchCheck, run: runFullAudit }] : []),
    ...(project.url ? [{ id: "cap", label: "Capture Live Console & Network (CDP)", icon: Waypoints, run: () => runLiveBrowserCapture() }] : []),
    { id: "export", label: "Export Full JSON Report", icon: Download, run: exportAllJson },
  ];

  const allRecItems = useMemo(
    () =>
      recCat === "All"
        ? Object.entries(categorizedRecs).flatMap(([cat, items]) => items.map((it) => ({ ...it, bucket: cat })))
        : (categorizedRecs[recCat] || []).map((it) => ({ ...it, bucket: recCat })),
    [categorizedRecs, recCat],
  );

  return (
    <main className={"wsShell " + (sidebarOpen ? "" : "is-collapsed")}>
      {/* Compact VS Code / Chrome DevTools Top Bar */}
      <header className="workHeader">
        <button type="button" className="icon" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle sidebar">
          {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
        </button>
        <Brand />
        <div className="crumb row gap" style={{ minWidth: 0 }}>
          <ChevronRight size={14} />
          <Box size={14} className="orange" />
          <strong style={{ whiteSpace: "nowrap" }}>{project.name}</strong>
          <span className={"envBadge " + (project.envType || "local")}>{project.envType || "local"}</span>
          {project.url && (
            <span className="mono dim wideOnly" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 260 }}>
              {project.url}
            </span>
          )}
        </div>
        <div className="row gap push">
          {lifecycle.status !== "IDLE" && (
            <span
              className={
                "statusPill wideOnly " +
                (lifecycle.status === "COMPLETED" ? "ok" : lifecycle.status === "FAILED" ? "bad" : "warn")
              }
              title={lifecycle.stage}
            >
              {lifecycle.status === "RUNNING" && <Loader2 size={11} className="spin" />} {lifecycle.status}
            </span>
          )}
          <Assistant />
          <button type="button" className="cmdTrigger" onClick={() => setCmdOpen(true)} aria-label="Command palette">
            <Command size={13} />
            <kbd>⌘K</kbd>
          </button>
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button type="button" className="btn small secondary" onClick={onExit}>
            <ArrowLeft size={14} /> Projects
          </button>
        </div>
      </header>

      <div className="wsBody">
        {/* Exact 11-Item Clean Navigation */}
        <aside className="wsSidebar" aria-label="Project workspace navigation">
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
              {id === "console" && consoleErrBadge > 0 && (
                <em className="badgeCount">{consoleErrBadge}</em>
              )}
            </button>
          ))}
        </aside>

        <section className="wsContent flow">
          {error && <div role="alert" className="alert">{error}</div>}
          {busy && (
            <div role="status" className="lifecycleBar">
              <Loader2 size={14} className="spin orange" />
              <strong>{lifecycle.status}</strong>
              <span className="dim">{lifecycle.stage || busy}</span>
            </div>
          )}
          {notice && !error && !busy && <div role="status" className="busyBar">{notice}</div>}

          {/* 1. OVERVIEW — 8 Primary Health Cards + Health Summary + Categorized Recommendations */}
          {section === "overview" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Overview</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    {project.url || project.repo || "No URL attached"} — real measurements only; unrun metrics show &ldquo;Not analyzed yet&rdquo;.
                  </p>
                </div>
                {project.url && (
                  <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runFullAudit}>
                    <SearchCheck size={14} /> Run Full Website Audit
                  </button>
                )}
              </div>

              <div className="healthCardGrid">
                {overviewCards.map((c) => (
                  <button key={c.title} type="button" className={"surface healthCard tone-" + c.tone} onClick={() => setSection(c.target)}>
                    <div className="healthCardTop">
                      <span>{c.title}</span>
                      <ChevronRight size={12} />
                    </div>
                    <div className="healthCardVal">
                      {c.value} {c.unit && <small style={{ fontSize: 12, color: "var(--dim)" }}>{c.unit}</small>}
                    </div>
                    <div className="healthCardMeta">
                      {c.source}{c.at ? ` · ${new Date(c.at).toLocaleTimeString()}` : ""}
                    </div>
                    <div className="healthCardDesc">{c.desc}</div>
                  </button>
                ))}
              </div>

              {(deep?.network?.length > 0 || network.length > 0) && (
                <div className="twoColCharts">
                  <ChartCard title="HTTP Status Distribution" unit="requests" source={deep ? "Playwright CDP" : "API / HAR"} updatedAt={deep?.observedAt} explanation="Real observed HTTP status classes.">
                    <StatusDistributionChart network={devNetwork.map((r) => ({ status: r.status, method: r.method, path: r.url, ms: r.durationMs }))} />
                  </ChartCard>
                  <ChartCard title="Resource Size Distribution" unit="KB" source="Chrome DevTools Protocol" updatedAt={deep?.observedAt} explanation="Transferred bytes grouped by resource type.">
                    <ResourceSizeChart requests={deep?.network || []} />
                  </ChartCard>
                </div>
              )}

              {/* Categorized Recommendations (Deterministic Fallback + Evidence-backed!) */}
              <section className="surface pad flow">
                <div className="row spread wrap gap">
                  <h3>Website Health Summary &amp; Recommendations ({allRecItems.length})</h3>
                  <div className="row gap wrap">
                    {["All", ...RECOMMENDATION_CATEGORIES].map((cat) => (
                      <button key={cat} type="button" className={"pillBtn " + (recCat === cat ? "active" : "")} style={{ fontSize: 10 }} onClick={() => setRecCat(cat)}>
                        {cat} {cat !== "All" && <span className="pillCount">{categorizedRecs[cat]?.length || 0}</span>}
                      </button>
                    ))}
                  </div>
                </div>
                {allRecItems.length === 0 ? (
                  <p className="hint" style={{ margin: 0 }}>
                    No issues recorded yet. Click <strong>Run Full Website Audit</strong> to generate evidence-backed recommendations.
                  </p>
                ) : (
                  <div className="flow" style={{ gap: 8 }}>
                    {allRecItems.slice(0, 12).map((item) => (
                      <article key={item.id} className="outcomeCard pad" style={{ padding: 12 }}>
                        <div className="row spread wrap gap">
                          <div className="row gap wrap">
                            <span className={"sevTag " + item.severity}>{item.severity}</span>
                            <span className="pillBadge" style={{ fontSize: 10 }}>{item.bucket}</span>
                            <strong>{item.title}</strong>
                          </div>
                          {item.docUrl && (
                            <a href={item.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 10 }}>
                              Docs <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                        <p className="mono dim" style={{ fontSize: 11, marginTop: 6 }}>{item.resource}</p>
                        <p style={{ fontSize: 12, marginTop: 4 }}><strong>Evidence:</strong> {item.evidence}</p>
                        <p style={{ fontSize: 12, marginTop: 3 }}><strong>Fix:</strong> <span className="orange">{item.fix}</span></p>
                        <p className="dim" style={{ fontSize: 11, marginTop: 3 }}>Source: {item.source} · Expected benefit: {item.expectedBenefit}</p>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <AiSuggestionsPanel
                title="AI Strategy & Repair Prompts"
                findings={findings}
                aiStatus={aiStatus}
                planResult={planResult}
                execResult={execResult}
                aiBusy={aiBusy}
                onRunPlanner={runAiPlanner}
                onRunExecutor={() => runAiExecutor()}
                onViewSource={openFileInEditor}
              />
            </div>
          )}

          {/* 2. NETWORK (DevTools Grade) */}
          {section === "network" && (
            <div className="flow">
              <div>
                <h1>Network</h1>
                <p className="hint" style={{ marginTop: 2 }}>
                  Real Chrome DevTools Protocol network waterfall, redacted headers, payload/preview, cookies policy, and HAR export.
                </p>
              </div>
              <NetworkPanel
                requests={devNetwork}
                projectName={project.name}
                busy={Boolean(busy)}
                canCapture={Boolean(project.url)}
                onCapture={() => runLiveBrowserCapture()}
                onClear={() => { setNetwork([]); setDeep((d) => (d ? { ...d, network: [] } : d)); }}
                onImportHar={() => harRef.current?.click()}
              />
            </div>
          )}

          {/* 3. CONSOLE (DevTools Grade) */}
          {section === "console" && (
            <div className="flow">
              <div>
                <h1>Console</h1>
                <p className="hint" style={{ marginTop: 2 }}>
                  Live runtime errors, warnings, logs, verbose traces, unhandled rejections, and failed network messages via Playwright + CDP.
                </p>
              </div>
              <ConsolePanel
                events={events}
                busy={Boolean(busy)}
                canCapture={Boolean(project.url)}
                onCapture={runLiveBrowserCapture}
                onClear={() => setEvents([])}
                onAddManual={(txt) => {
                  const lines = txt
                    .split("\n")
                    .filter((s) => s.trim())
                    .map((message) => ({
                      ...eventRow({ message, kind: /error|exception|failed/i.test(message) ? "error" : /warn/i.test(message) ? "warn" : "log" }),
                      level: /error|exception|failed/i.test(message) ? "error" : /warn/i.test(message) ? "warn" : "info",
                      source: "manual",
                      timestamp: Date.now(),
                    }));
                  setEvents((prev) => [...prev, ...lines].slice(-300));
                }}
              />
            </div>
          )}

          {/* 4. PERFORMANCE (Single Primary Action: Run Performance Audit via Self-Hosted Lighthouse) */}
          {section === "performance" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Performance</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Powered by self-hosted <strong>Lighthouse</strong> + Navigation/Paint APIs (zero PageSpeed API key required). Lab data is strictly separated from field data.
                  </p>
                </div>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={() => runPerformanceAudit(true)}>
                  <Gauge size={14} /> Run Performance Audit
                </button>
              </div>

              {lhAudit ? (
                <>
                  <div className="kvGrid mono">
                    <div><span>Performance Score</span><strong>{lhAudit.scores?.performance ?? "—"} / 100</strong></div>
                    <div><span>FCP</span><strong>{lhAudit.metrics?.fcpMs != null ? `${lhAudit.metrics.fcpMs} ms` : "—"}</strong></div>
                    <div><span>LCP</span><strong>{lhAudit.metrics?.lcpMs != null ? `${lhAudit.metrics.lcpMs} ms` : "—"}</strong></div>
                    <div><span>Speed Index</span><strong>{lhAudit.metrics?.speedIndexMs != null ? `${lhAudit.metrics.speedIndexMs} ms` : "—"}</strong></div>
                    <div><span>TBT (Lab proxy)</span><strong>{lhAudit.metrics?.tbtMs != null ? `${lhAudit.metrics.tbtMs} ms` : "—"}</strong></div>
                    <div><span>CLS</span><strong>{lhAudit.metrics?.cls ?? "—"}</strong></div>
                    <div><span>TTFB</span><strong>{lhAudit.metrics?.ttfbMs != null ? `${lhAudit.metrics.ttfbMs} ms` : "—"}</strong></div>
                    <div><span>INP (Field)</span><strong className="dim">Unavailable</strong></div>
                    <div><span>Main-thread Work</span><strong>{lhAudit.metrics?.mainthreadWorkMs != null ? `${lhAudit.metrics.mainthreadWorkMs} ms` : "—"}</strong></div>
                    <div><span>JS Bootup Time</span><strong>{lhAudit.metrics?.bootupTimeMs != null ? `${lhAudit.metrics.bootupTimeMs} ms` : "—"}</strong></div>
                    <div><span>Total Byte Weight</span><strong>{lhAudit.metrics?.totalByteWeight != null ? `${(lhAudit.metrics.totalByteWeight / 1024).toFixed(1)} KB` : "—"}</strong></div>
                    <div><span>Engine</span><strong>Lighthouse {lhAudit.engineVersion}</strong></div>
                  </div>
                  <p className="hint" style={{ margin: 0 }}>{lhAudit.metrics?.inpNote}</p>
                  {lhAudit.runtimeError && (
                    <div className="alert">Lighthouse runtime issue: {lhAudit.runtimeError.code} — {lhAudit.runtimeError.message}</div>
                  )}
                </>
              ) : (
                <div className="chartEmpty">
                  Click <strong>Run Performance Audit</strong> to run self-hosted Lighthouse against {project.url || "your URL"}.
                </div>
              )}

              <ChartCard title="Page Loading Timeline" unit="ms" source={deep ? "Browser Navigation API" : lhAudit ? "Lighthouse Lab" : "—"} updatedAt={deep?.observedAt || lhAudit?.fetchedAt} explanation="Key paint and document load milestones.">
                <PageLoadingTimeline
                  perf={
                    deep?.performance ||
                    (lhAudit
                      ? {
                          ttfbMs: lhAudit.metrics?.ttfbMs,
                          fcpMs: lhAudit.metrics?.fcpMs,
                          lcpMs: lhAudit.metrics?.lcpMs,
                          domContentLoadedMs: null,
                          loadEventMs: lhAudit.metrics?.interactiveMs,
                        }
                      : null)
                  }
                />
              </ChartCard>

              <ChartCard title="JavaScript Main-Thread Long Tasks" unit="ms" source="PerformanceObserver (longtask)" updatedAt={deep?.observedAt} explanation="Tasks blocking main thread for >50ms.">
                <JsExecutionTimeline longTasks={deep?.performance?.longTasks || []} />
              </ChartCard>

              <div className="metricGuideGrid">
                {perfGuide.map((m) => (
                  <article key={m.id} className="surface pad flow">
                    <div className="row spread wrap gap">
                      <strong>{m.label}</strong>
                      <span className="pillBadge" style={{ fontSize: 10 }}>{m.type}</span>
                    </div>
                    <div className="row spread">
                      <span className="mono" style={{ fontSize: 16, fontWeight: 600 }}>{m.measured}</span>
                      <span className={"statusPill " + (m.status === "good" ? "ok" : m.status === "unavailable" ? "neutral" : "bad")}>{m.verdict}</span>
                    </div>
                    <dl className="outcomeGrid">
                      <div><dt>Meaning</dt><dd>{m.meaning}</dd></div>
                      <div><dt>Recommendation</dt><dd className="orange">{m.improve}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* 5. SEO & ACCESSIBILITY (Single Primary Action: Run Full Website Audit) */}
          {section === "seo-a11y" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>SEO &amp; Accessibility</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Combines Lighthouse (reusing compatible Performance audit), <strong>cheerio</strong> technical SEO, <strong>axe-core</strong> DOM accessibility, and storage/media checks.
                  </p>
                </div>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runFullAudit}>
                  <SearchCheck size={14} /> Run Full Website Audit
                </button>
              </div>

              {(lhAudit || seo || deep) && (
                <div className="kvGrid mono">
                  <div><span>SEO Score</span><strong>{lhAudit?.scores?.seo ?? seo?.score ?? "—"} / 100</strong></div>
                  <div><span>Accessibility Score</span><strong>{lhAudit?.scores?.accessibility ?? "—"} / 100</strong></div>
                  <div><span>Best Practices</span><strong>{lhAudit?.scores?.bestPractices ?? "—"} / 100</strong></div>
                  <div><span>Performance (reused)</span><strong>{lhAudit?.scores?.performance ?? "—"} / 100</strong></div>
                  <div><span>robots.txt / sitemap.xml</span><strong>{seo ? `HTTP ${seo.crawlFiles.robotsTxt.status} / ${seo.crawlFiles.sitemapXml.status}` : "—"}</strong></div>
                  <div><span>axe-core Violations</span><strong>{deep?.accessibility?.violations?.length ?? "—"}</strong></div>
                </div>
              )}

              <div className="row gap wrap">
                {[
                  ["seo", "SEO"],
                  ["accessibility", "Accessibility"],
                  ["best-practices", "Best Practices"],
                  ["performance", "Performance"],
                  ["storage", "Media, Responsive & Storage"],
                ].map(([id, label]) => (
                  <button key={id} type="button" className={"pillBtn " + (auditCatTab === id ? "active" : "")} onClick={() => setAuditCatTab(id)}>
                    {label}
                  </button>
                ))}
              </div>

              {auditCatTab !== "storage" ? (
                <div className="surface pad flow">
                  {lhAudit?.categories?.[auditCatTab] ? (
                    lhAudit.categories[auditCatTab].audits.map((a) => (
                      <div key={a.id} className="checkRow" style={{ alignItems: "flex-start" }}>
                        {a.status === "passed" ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className={a.status === "failed" ? "orange" : "dim"} />}
                        <div style={{ flex: 1 }}>
                          <div className="row spread wrap gap">
                            <strong>{a.title}</strong>
                            <span className={"statusPill " + (a.status === "passed" ? "ok" : a.status === "failed" ? "bad" : "neutral")}>{a.status}</span>
                          </div>
                          {a.displayValue && <div className="mono dim" style={{ fontSize: 11 }}>{a.displayValue}</div>}
                          <p style={{ fontSize: 12, marginTop: 3 }}>{a.description}</p>
                          {a.docUrl && <a href={a.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 10 }}>Reference <ExternalLink size={10} /></a>}
                        </div>
                      </div>
                    ))
                  ) : auditCatTab === "seo" && seo ? (
                    seo.issues.map((i) => (
                      <div key={i.id} className="checkRow">
                        <AlertCircle size={15} className="orange" />
                        <div><strong>{i.title}</strong><p className="mono dim" style={{ fontSize: 11 }}>{i.evidence}</p><p className="orange" style={{ fontSize: 12 }}>{i.fix}</p></div>
                      </div>
                    ))
                  ) : (
                    <div className="chartEmpty">Click <strong>Run Full Website Audit</strong> to inspect SEO, Accessibility, Best Practices, and Performance.</div>
                  )}
                </div>
              ) : (
                <div className="twoColCharts">
                  <div className="surface pad flow">
                    <h4>Images &amp; Responsive Check</h4>
                    {deep ? (
                      <>
                        <p className="mono dim" style={{ fontSize: 12 }}>
                          Desktop overflow: {deep.responsive?.desktop?.horizontalOverflow ? "Yes" : "No"} · Mobile 390px overflow: {deep.responsive?.mobile?.horizontalOverflow ? "Yes" : "No"}
                        </p>
                        <p className="mono dim" style={{ fontSize: 12 }}>
                          Images: {deep.images?.total || 0} total · {deep.images?.broken?.length || 0} broken · {deep.images?.oversized?.length || 0} oversized
                        </p>
                        {(deep.images?.broken || []).map((img, i) => (
                          <div key={i} className="mono" style={{ fontSize: 11, color: "#f87171" }}>Broken: {img.src || "(empty src)"}</div>
                        ))}
                      </>
                    ) : (
                      <p className="hint">Run Full Website Audit to capture DOM media and responsive viewport checks.</p>
                    )}
                  </div>
                  <div className="surface pad flow">
                    <h4>Application Storage (Values Redacted)</h4>
                    {deep ? (
                      <div className="mono dim" style={{ fontSize: 11 }}>
                        <div>Cookies: {deep.resources?.cookies?.map((c) => `${c.name} (HttpOnly:${c.httpOnly}, Secure:${c.secure})`).join(", ") || "None"}</div>
                        <div>localStorage keys: {deep.resources?.localStorage?.map((k) => k.key).join(", ") || "None"}</div>
                        <div>sessionStorage keys: {deep.resources?.sessionStorage?.map((k) => k.key).join(", ") || "None"}</div>
                        <div>Service Workers: {deep.resources?.serviceWorkers?.length || 0} · Manifest: {deep.resources?.manifestHref || "None"}</div>
                      </div>
                    ) : (
                      <p className="hint">No storage metadata captured yet.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. API TESTING (Independent Postman Workspace) */}
          {section === "api-testing" && (
            <ApiTestingWorkspace
              projectUrl={project.url}
              providers={providers}
              onRecordNetwork={(r) => setNetwork((n) => [...n, requestRow(r)].slice(-500))}
            />
          )}

          {/* 7. TRAFFIC TESTING (Independent Virtual Browser Engine) */}
          {section === "traffic-testing" && <TrafficTestingWorkspace project={project} />}

          {/* 8. MONITORING (Real Availability + SSL Cert Expiry + History) */}
          {section === "monitoring" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <div>
                  <h1>Monitoring</h1>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Real HTTP availability, TLS/SSL certificate expiry, latency history, and incident tracking. Zero synthetic baselines.
                  </p>
                </div>
                <div className="row gap wrap">
                  <select value={monitorIntervalSec} onChange={(e) => setMonitorIntervalSec(Number(e.target.value))} style={{ maxWidth: 160 }} aria-label="Auto-check interval">
                    <option value={0}>Interval: Manual</option>
                    <option value={30}>Every 30s (open tab)</option>
                    <option value={60}>Every 60s (open tab)</option>
                    <option value={300}>Every 5m (open tab)</option>
                  </select>
                  {!project.localOnly && project.url && (
                    <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runAvailabilityAndSsl}>
                      <RefreshCw size={14} /> Check Now
                    </button>
                  )}
                </div>
              </div>

              <div className="kvGrid mono">
                <div><span>Uptime (stored checks)</span><strong>{uptimePct != null ? `${uptimePct}%` : "No checks yet"}</strong></div>
                <div><span>Last HTTP Status</span><strong>{monitors[0]?.httpStatus ?? "—"}</strong></div>
                <div><span>Last Response Time</span><strong>{monitors[0]?.ttfbMs != null ? `${monitors[0].ttfbMs} ms` : "—"}</strong></div>
                <div><span>Last Checked</span><strong>{monitors[0] ? new Date(monitors[0].created).toLocaleString() : "—"}</strong></div>
                <div><span>Failures Recorded</span><strong>{monitors.filter((m) => !m.available).length}</strong></div>
                <div>
                  <span className="row gap"><Lock size={11} /> SSL Certificate</span>
                  <strong>
                    {sslInfo
                      ? sslInfo.applicable === false
                        ? "N/A (HTTP)"
                        : sslInfo.valid
                          ? `Valid (${sslInfo.daysRemaining}d left)`
                          : `Invalid / Error`
                      : "Not checked"}
                  </strong>
                </div>
              </div>

              <MonitorHistoryCharts samples={monitors} />
            </div>
          )}

          {/* 9. REPORTS */}
          {section === "reports" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <h1>Reports</h1>
                <div className="row gap">
                  <button type="button" className="btn small secondary" disabled={!hasAny} onClick={exportAllJson}><Download size={13} /> JSON</button>
                  <button type="button" className="btn small secondary" disabled={!findings.length} onClick={exportFindingsCsv}><Download size={13} /> CSV</button>
                  <button type="button" className="btn small secondary" onClick={() => window.print()}><Printer size={13} /> Print / PDF</button>
                </div>
              </div>

              <div className="surface pad row spread wrap gap">
                <select value={reportCat} onChange={(e) => setReportCat(e.target.value)} style={{ maxWidth: 200 }}>
                  {REPORT_CATEGORIES.slice(1).map((c) => <option key={c}>{c}</option>)}
                </select>
                <input value={reportLabel} onChange={(e) => setReportLabel(e.target.value)} placeholder="Report label…" style={{ maxWidth: 280 }} />
                <button type="button" className="btn small" disabled={!hasAny || Boolean(busy) || project.localOnly} onClick={saveSnapshot}>
                  <Save size={14} /> Save Report
                </button>
              </div>

              <div className="row spread wrap gap">
                <input value={reportSearch} onChange={(e) => setReportSearch(e.target.value)} placeholder="Search saved reports…" style={{ maxWidth: 260 }} />
                <select value={reportFilterCat} onChange={(e) => setReportFilterCat(e.target.value)} style={{ maxWidth: 200 }}>
                  {REPORT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>

              <div className="surface pad flow printableReport">
                <h3>Saved Reports ({filteredReports.length})</h3>
                {filteredReports.length ? (
                  filteredReports.map((r) => (
                    <article key={r.id} className="finding row spread gap wrap">
                      <div>
                        <strong>{r.label}</strong>
                        <p className="mono dim">ID: {r.id.slice(0, 8)} · {new Date(r.created).toLocaleString()} · {r.summary?.requests ?? 0} req · {r.summary?.failed ?? 0} failed</p>
                      </div>
                      <div className="row gap no-print">
                        <button
                          type="button"
                          className="btn small secondary"
                          onClick={() => {
                            if (Array.isArray(r.payload?.network)) setNetwork(r.payload.network);
                            if (Array.isArray(r.payload?.events)) setEvents(r.payload.events);
                            setSection("overview");
                            setNotice("Loaded report: " + r.label);
                          }}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="icon"
                          onClick={async () => {
                            if (!confirm(`Delete report "${r.label}"?`)) return;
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
                  <p className="hint">No saved reports match your filter.</p>
                )}
              </div>
            </div>
          )}

          {/* 10. TOOLS (Source Code, Repo Mindmap, Project Connection SDK, Browser & YouTube utilities) */}
          {section === "tools" && (
            <div className="flow">
              <div className="row spread wrap gap">
                <h1>Tools</h1>
                <div className="modeToggle">
                  <button type="button" className={toolTab === "source" ? "active" : ""} onClick={() => setToolTab("source")}>
                    <FolderCode size={13} /> Source &amp; Mindmap
                  </button>
                  <button type="button" className={toolTab === "connection" ? "active" : ""} onClick={() => setToolTab("connection")}>
                    <PlugZap size={13} /> Monitoring SDK
                  </button>
                  <button type="button" className={toolTab === "utilities" ? "active" : ""} onClick={() => setToolTab("utilities")}>
                    <Compass size={13} /> Browser &amp; YouTube
                  </button>
                </div>
              </div>

              {toolTab === "source" && (
                <div className="flow">
                  <div className="surface pad row spread wrap gap">
                    <form
                      className="row gap wrap"
                      style={{ flex: 1 }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        runTask("Loading repository", "Fetching GitHub tree & routes", async () => {
                          await loadGitHubMetadata(repoInput, activeBranch);
                          setCode(await api("github/repo", { repo: repoInput }));
                        });
                      }}
                    >
                      <input value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/repository" style={{ maxWidth: 260 }} />
                      {branches.length > 0 && (
                        <select value={activeBranch} onChange={(e) => { setActiveBranch(e.target.value); loadGitHubMetadata(repoInput, e.target.value); }} style={{ maxWidth: 150 }}>
                          {branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                        </select>
                      )}
                      <button type="submit" className="btn small" disabled={!repoInput.trim() || Boolean(busy)}>Load Repo</button>
                    </form>
                    <div className="row gap">
                      <button type="button" className={"pillBtn " + (sourceSubTab === "mindmap" ? "active" : "")} onClick={() => setSourceSubTab("mindmap")}>Mindmap ({explorerFiles.length})</button>
                      <button type="button" className={"pillBtn " + (sourceSubTab === "editor" ? "active" : "")} onClick={() => setSourceSubTab("editor")}>CodeMirror 6</button>
                      {onImport && !project.localOnly && <button type="button" className="btn small secondary" onClick={onImport}>Connect GitHub</button>}
                      <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}><FolderCode size={13} /> Local Folder</button>
                    </div>
                  </div>

                  {sourceSubTab === "mindmap" ? (
                    <RepoMindmap repoName={repoInput || project.name} treeFiles={explorerFiles} code={code} localFiles={localFileObjs} onOpenFile={(p) => openFileInEditor(p)} />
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

              {toolTab === "connection" && <ProjectConnectionView project={project} />}

              {toolTab === "utilities" && (
                <div className="branchCards">
                  <a href="/browser" className="surface branchCard">
                    <Compass size={26} className="orange" />
                    <h3>Fullscreen Browser</h3>
                    <p>Google Programmable Search + live Chromium streaming in a separate utility branch.</p>
                    <span className="textLink">Open Browser <ExternalLink size={14} /></span>
                  </a>
                  <a href="/youtube" className="surface branchCard">
                    <MonitorPlay size={26} className="orange" />
                    <h3>YouTube Hub</h3>
                    <p>Search embeddable tutorials, watch in theater mode, and manage your watch queue.</p>
                    <span className="textLink">Open YouTube Hub <ExternalLink size={14} /></span>
                  </a>
                </div>
              )}
            </div>
          )}

          {/* 11. SETTINGS (Includes Private Admin API Health Center ONLY for verified admins) */}
          {section === "settings" && (
            <div className="flow">
              <h1>Settings</h1>
              <div className="twoColCharts">
                <section className="surface pad flow">
                  <h3>Project Details</h3>
                  <div className="mono dim" style={{ fontSize: 12 }}>
                    <div>Name: {project.name}</div>
                    <div>URL: {project.url || "None"}</div>
                    <div>Repo: {project.repo || "None"}</div>
                    <div>Environment: {project.envType || "local"}</div>
                  </div>
                </section>
                <section className="surface pad flow">
                  <h3>Appearance &amp; Security</h3>
                  <button type="button" className="btn small secondary" style={{ width: "fit-content" }} onClick={toggleTheme}>
                    {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                    Switch to {theme === "dark" ? "Light" : "Dark"} Theme
                  </button>
                  <p className="hint" style={{ margin: 0 }}>
                    API keys and provider tokens remain strictly server-side.
                    {audits.security ? ` Last HTTP security header check: ${audits.security.score}%.` : ""}
                  </p>
                </section>
              </div>

              {audits.security && (
                <section className="surface pad flow">
                  <h3 className="row gap"><ShieldCheck size={16} className="orange" /> HTTP Security Headers</h3>
                  {audits.security.checks.map((c) => (
                    <div key={c.id} className="checkRow">
                      {c.pass ? <CheckCircle2 size={15} className="green" /> : <AlertCircle size={15} className="orange" />}
                      <div><strong>{c.label}</strong><div className="mono dim" style={{ fontSize: 11 }}>{c.detail}</div></div>
                    </div>
                  ))}
                  <SeverityChart findings={findings} />
                </section>
              )}

              {user?.isAdmin && <AdminApiHealthCenter />}
            </div>
          )}
        </section>
      </div>

      <input
        hidden
        type="file"
        accept=".har,.json"
        ref={harRef}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          runTask("Importing HAR", "Parsing HAR entries", async () => {
            const parsed = readReport(await f.text());
            setNetwork((n) => [...n, ...parsed.network.map((x) => ({ ...x, source: parsed.source }))].slice(-500));
            setEvents((ev) => [...ev, ...parsed.events].slice(-300));
            setSection("network");
          });
        }}
      />
      <input hidden type="file" multiple webkitdirectory="" ref={folderRef} onChange={handleFolderScan} />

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
