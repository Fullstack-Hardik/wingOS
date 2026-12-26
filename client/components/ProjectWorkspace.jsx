"use client";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  LayoutGrid,
  TerminalSquare,
  Send,
  Gauge,
  ShieldCheck,
  Users,
  PlugZap,
  FolderGit2,
  FileJson,
  ArrowLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Command,
  Loader2,
  Save,
  Download,
  FileDown,
  Printer,
  Trash2,
  RefreshCw,
  FolderCode,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Box,
  Lock,
  ExternalLink,
} from "lucide-react";
import { Brand } from "./Brand";
import { useTheme } from "./ThemeProvider";
import CommandPalette from "./CommandPalette";
import DataTable from "./DataTable";
import ProjectConnectionView from "./ProjectConnectionView";
import WingAiDrawer, { WingAiIcon } from "./WingAiDrawer";
import WebsiteDevTools from "../features/devtools/WebsiteDevTools";
import ApiTestingWorkspace from "../features/api-testing/ApiTestingWorkspace";
import TrafficTestingWorkspace from "../features/traffic-testing/TrafficTestingWorkspace";
import { api, auditJob, analysisJob, pendingJob, trackJob } from "../lib/api.mjs";
import { insights, eventRow, requestRow, readReport } from "../lib/inspect.mjs";
import { computeAudits } from "../lib/outcomes.mjs";
import { buildCentralFindings, buildPerformanceMetricsGuide } from "../lib/findings.mjs";
import { buildCategorizedRecommendations, RECOMMENDATION_CATEGORIES } from "../lib/recommendations.mjs";
import { downloadProjectPdf } from "../lib/project-pdf.mjs";
import { fromFolder } from "../lib/source.mjs";
import { AuditMetrics, TechnologyInventory, SeoEvidence } from "./AuditDashboard";
import { toNetworkRows } from "../lib/network-evidence.mjs";

const CodeViewer = dynamic(() => import("./CodeViewer"), {
  ssr: false,
  loading: () => <div className="flatEmpty">Loading CodeMirror 6…</div>,
});
const RepoMindmap = dynamic(() => import("./RepoMindmap"), {
  ssr: false,
  loading: () => <div className="flatEmpty">Loading repository mindmap…</div>,
});
const ChartCard = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ChartCard), { ssr: false });
const ResourceSizeChart = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ResourceSizeChart), { ssr: false });
const JsExecutionTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.JsExecutionTimeline), { ssr: false });
const PageLoadingTimeline = dynamic(() => import("./charts/ChartsSuite").then((m) => m.PageLoadingTimeline), { ssr: false });
const MonitorHistoryCharts = dynamic(() => import("./charts/ChartsSuite").then((m) => m.MonitorHistoryCharts), { ssr: false });
const StatusDistributionChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.StatusDistributionChart), { ssr: false });
const SeverityChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.SeverityChart), { ssr: false });

// Exact 9 primary workspace sections
export const PROJECT_SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "devtools", label: "Website DevTools", icon: TerminalSquare },
  { id: "api-testing", label: "API Testing", icon: Send },
  { id: "performance", label: "Performance & SEO", icon: Gauge },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "traffic-testing", label: "Traffic Testing", icon: Users },
  { id: "monitoring-sdk", label: "Monitoring SDK", icon: PlugZap },
  { id: "source-mindmap", label: "Source & Mindmap", icon: FolderGit2 },
  { id: "reports", label: "Reports", icon: FileJson },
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
    const raw = sessionStorage.getItem(`wingos_v4_${projectId}`);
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

  const initial = useMemo(() => {
    const saved = project.localOnly ? null : loadState(project.id);
    return saved?.target === project.url ? saved : null;
  }, [project.id, project.localOnly, project.url]);
  const defaultTab =
    project.tab === "Source Code" ? "source-mindmap" : project.url ? "overview" : project.repo || project.initialCode ? "source-mindmap" : "overview";

  const [section, setSection] = useState(defaultTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [wingAiOpen, setWingAiOpen] = useState(false);

  // Real observed telemetry state (zero fake/random defaults!)
  const [page, setPage] = useState(initial?.page || null);
  const [deep, setDeep] = useState(initial?.page?.url === project.url || initial?.deep?.url === project.url ? initial?.deep || null : null);
  const [seo, setSeo] = useState(initial?.seo || null);
  const [lhAudit, setLhAudit] = useState(initial?.lhAudit || null);
  const [sslInfo, setSslInfo] = useState(initial?.sslInfo || null);
  const [network, setNetwork] = useState(initial?.network || []);
  const [networkScan, setNetworkScan] = useState(initial?.networkScan || null);
  const [hiddenHttpEvidence, setHiddenHttpEvidence] = useState(initial?.hiddenHttpEvidence || null);
  const [events, setEvents] = useState(initial?.events || []);
  const [code, setCode] = useState(project.initialCode || initial?.code || emptyCode);
  const [monitors, setMonitors] = useState([]);
  const [monitorIntervalSec, setMonitorIntervalSec] = useState(0);

  // Lifecycle feedback
  const [lifecycle, setLifecycle] = useState({ status: "IDLE", stage: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [checkStates, setCheckStates] = useState(initial?.checkStates || null);

  // Recommendations filter
  const [recCat, setRecCat] = useState("All");

  // Source & Mindmap state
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

  // Reports state
  const [savedReports, setSavedReports] = useState([]);
  const [reportLabel, setReportLabel] = useState("");
  const [reportCat, setReportCat] = useState("Website Analysis");
  const [reportFilterCat, setReportFilterCat] = useState("All");
  const [reportSearch, setReportSearch] = useState("");

  const [activity, setActivity] = useState(initial?.activity || []);
  // Persist lightweight session snapshot
  useEffect(() => {
    if (project.localOnly) return;
    try {
      sessionStorage.setItem(
        `wingos_v4_${project.id}`,
        JSON.stringify({
          target: project.url, page, activity, checkStates,
          deep: deep && { ...deep, network: deep.network?.slice(-500), console: deep.console?.slice(-80) },
          seo,
          sslInfo,
          lhAudit: lhAudit ? { ...lhAudit, categories: lhAudit.categories } : null,
          network: network.slice(-500), networkScan, hiddenHttpEvidence,
          events: events.slice(-80),
          code,
        }),
      );
    } catch {}
  }, [project.id, project.localOnly, activity, page, deep, seo, sslInfo, lhAudit, network, events, code, checkStates, networkScan, hiddenHttpEvidence]);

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


  useEffect(() => {
    if (lifecycle.status === "IDLE") return;
    setActivity(prev => [{at: Date.now(), text: busy || lifecycle.stage}, ...prev].slice(0, 20));
  }, [lifecycle.stage, lifecycle.status]);

  useEffect(() => {
    if (!project.repo || project.localOnly || repoInput !== project.repo) return;
    let stopped = false;
    let previous;
    async function sync() {
      if (document.hidden) return;
      try {
        const tree = await api("github/tree", {repo: project.repo, ref: activeBranch});
        if (stopped || !tree.commit) return;
        if (previous && previous !== tree.commit) {
          setTreeFiles(tree.files);
          setActiveFile(null);
          setOpenTabs([]);
          setActivity(prev => [{at: Date.now(), text: "Repository files changed · " + tree.commit.slice(0,7)}, ...prev].slice(0,20));
          if (activeBranch === "HEAD") {
            const scan = await api("github/repo", {repo: project.repo});
            if (!stopped) setCode(scan);
          }
        }
        previous = tree.commit;
      } catch { if (!stopped) setNotice("Repository refresh unavailable. Check GitHub connection."); }
    }
    sync();
    const timer = setInterval(sync, 120000);
    return () => { stopped = true; clearInterval(timer); };
  }, [project.repo, project.localOnly, activeBranch, repoInput]);

  // Optional live availability poll while tab stays open
  useEffect(() => {
    if (!monitorIntervalSec || !project.url || project.localOnly) return;
    let checking = false;
    const id = setInterval(() => {
      if (document.hidden || checking) return;
      checking = true;
      api(`projects/${project.id}/monitors/check`, {})
        .then((res) => { if (res.sample) setMonitors((prev) => [res.sample, ...prev]); })
        .catch(() => setError("Automatic check failed. Try Check Now."))
        .finally(() => { checking = false; });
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
        setLifecycle((prev) => (prev.status !== "RUNNING" ? prev : { status: "COMPLETED", stage: "Completed" }));
      } catch (e) {
        setError(e.message || "Operation failed.");
        setLifecycle({ status: "FAILED", stage: e.message || "Failed" });
      } finally {
        setBusy("");
      }
    },
    [busy],
  );

  // Actions
  const capturePending = useRef(false);
  const runLiveBrowserCapture = async ({ device = "desktop", throttle = "none", disableCache = false, preserve = false } = {}) => {
    if (busy || capturePending.current) return;
    capturePending.current = true;
    try {
      await runTask("Capturing live CDP telemetry", "Opening browser worker & capturing CDP data", async () => {
        if (!project.url) throw Error("Add a URL to this project first.");
        const result = await analysisJob("deep", project.url, {
          projectId: project.localOnly ? undefined : project.id,
          device,
          throttle,
          disableCache,
        });
        const group="browser-"+result.observedAt;
        const current=(result.network||[]).map(r=>({...r,id:group+":"+r.id,timingGroup:group}));
        setDeep(prev=>({...result,network:preserve?[...(prev?.network||[]),...current].slice(-600):current}));
        setEvents((prev) => (preserve ? [...prev, ...(result.console || [])].slice(-300) : result.console || []));
        setNotice(`Captured ${result.network.length} requests and ${result.console.length} console events (${device}, ${throttle}).`);
      });
    } finally {
      capturePending.current = false;
    }
  };

  const runNetworkScan = () => runTask("Scanning page resources", "Sampling declared public resources over HTTP", async () => {
    if (!project.url) throw Error("Add a URL to this project first.");
    const result = await analysisJob("network", project.url, {projectId:project.localOnly?undefined:project.id});
    setNetworkScan(result);
    const failed=result.rows.filter(r=>r.failed).length;
    setNotice(`HTTP scan recorded ${result.rows.length} requests · ${failed} failed. Runtime traffic requires HAR or browser capture.`);
  });
  const [device, setDevice] = useState("desktop");
  const updateStage = stage => setLifecycle({ status: "RUNNING", stage });
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  const runPerformanceAudit = (force = true) =>
    runTask("Running Lighthouse Performance Audit", "Running self-hosted Lighthouse", async () => {
      if (!project.url) throw Error("Add a URL to run Performance Audit.");
      const res = await auditJob("performance", {
        url: project.url,
        projectId: project.localOnly ? undefined : project.id,
        force,
        formFactor: device,
      }, updateStage);
      setLhAudit(res.audit);
      if (res.audit.runtimeError) throw Error("The browser could not measure this page. Check its URL and availability.");
      setNotice(`Lighthouse complete${res.audit.reusedCache ? " (reused cache)" : ""} — Performance ${res.audit.scores?.performance ?? "—"}, LCP ${res.audit.metrics?.lcpMs ?? "—"} ms.`);
      loadMonitors();
    });

  function applyFull(res) {
      setPage(res.page || null);
      setSslInfo(res.ssl || null);
      setSeo(res.seo || null);
      setCheckStates(res.checks || null);
      // HTTP audit must never erase or relabel separately captured browser lab evidence.
      if (res.lighthouse) setLhAudit(res.lighthouse);
      if (res.deep) { setDeep(res.deep); setEvents(res.deep.console || []); }
      if (res.errors?.length) setError(res.errors.map(item => item.source + ": " + item.message).join(" · "));
      setLifecycle({ status: res.status || "COMPLETED", stage: res.errors?.length ? "Some checks unavailable" : "Measured evidence ready" });
      setNotice(res.status === "FAILED" ? "Analysis failed — see the missing checks." : res.status === "PARTIALLY COMPLETED" ? "Partial results ready — see checks that need attention." : "Website analysis complete. View measured HTTP, SEO and TLS evidence.");
  }

  useEffect(() => {
    const job = pendingJob(project);
    if (!job) return;
    runTask("Resuming analysis", "Checking saved progress", async () => {
      const result = await trackJob(job.id, job.kind, {projectId: project.id, url: project.url}, updateStage);
      if (job.kind === "full") applyFull(result);
      else if (job.kind === "deep") {
        setDeep(result);
        setEvents(result.console || []);
      } else if(job.kind === "network") setNetworkScan(result);
      else setLhAudit(result.audit);
      loadMonitors();
      if (job.kind !== "full") setNotice("Analysis restored. Results are ready.");
    });
  }, [project.id]);

  const runFullAudit = () =>
    runTask("Website analysis", "Checking HTTP, SEO and TLS", async () => {
      if (!project.url) throw Error("Add a URL first.");
      const res = await auditJob("full", {
        url: project.url,
        projectId: project.localOnly ? undefined : project.id,
        force: false,
        includeDeep: false,
        includeLighthouse: false,
      }, updateStage);
      applyFull(res);
      loadMonitors();
    });

  const runAvailabilityAndSsl = () =>
    runTask("Checking availability & SSL", "Probing HTTP status & TLS certificate", async () => {
      if (!project.url) throw Error("Add a URL first.");
      const result = await auditJob("full", { url: project.url, projectId: project.localOnly ? undefined : project.id, includeDeep: false, includeLighthouse: false }, updateStage);
      applyFull(result);
      loadMonitors();
    });

  // Real derived data
  const devNetwork = useMemo(() => toNetworkRows(deep?.network || [], network, hiddenHttpEvidence === page?.observedAt ? null : page, networkScan?.rows || []), [deep, network, page, networkScan, hiddenHttpEvidence]);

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
  const perfGuide = useMemo(() => buildPerformanceMetricsGuide(deep, page, network), [deep, page, network]);

  const overviewStats = useMemo(() => {
    const last = monitors[0];
    const status = page?.status ?? deep?.status ?? last?.httpStatus;
    const seoScore = seo?.score;
    const lat = page?.ttfbMs;
    const fullMs = page?.ms;
    const a11y = deep?.accessibility?.available ? deep.accessibility.violations?.length : null;
    const errCount = deep?.console ? deep.console.filter(e=>e.level==="error").length : events.length ? events.filter(e=>["error","exception","rejection"].includes(e.kind)).length : null;
    const value=(v,missing="Not run")=>v==null?missing:String(v);
    return [
      {title:"HTTP status",val:status?String(status):"Not run",sub:status?"HTTP response":"Awaiting HTTP check",target:"security",tone:status?status<400?"good":"bad":"neutral"},
      {title:"Technical SEO",val:value(seoScore),unit:seoScore!=null?"/100":"",sub:seo?"Cheerio rules":"Awaiting SEO check",target:"performance",tone:seoScore==null?"neutral":seoScore>=90?"good":"warn"},
      {title:"Server TTFB",val:value(lat),unit:lat!=null?"ms":"",sub:"Time to final response headers",target:"performance",tone:lat==null?"neutral":lat<800?"good":"warn"},
      {title:"HTTP total",val:value(fullMs),unit:fullMs!=null?"ms":"",sub:"Response + HTML download",target:"performance",tone:fullMs==null?"neutral":"neutral"},
      {title:"TLS certificate",val:sslInfo?sslInfo.applicable===false?"N/A":sslInfo.error?"Unavailable":sslInfo.valid?"Valid":"Review":"Not run",sub:sslInfo?.daysRemaining!=null?sslInfo.daysRemaining+" days remaining":"TLS certificate check",target:"security",tone:sslInfo?sslInfo.applicable===false?"neutral":sslInfo.valid?"good":"warn":"neutral"},
      {title:"Observed requests",val:devNetwork.length?String(devNetwork.length):"Not run",sub:deep?"Browser + HTTP/API/HAR evidence":"HTTP/API/HAR evidence",target:"devtools",tone:"neutral"},
      {title:"Console errors",val:value(errCount,"Not captured"),sub:deep?"Browser capture":events.length?"Imported/manual log":"Import logs or optional capture",target:"devtools",tone:errCount==null?"neutral":errCount===0?"good":"bad"},
      {title:"Accessibility issues",val:value(a11y,"Not measured"),sub:deep?.accessibility?.available?"axe-core rules":"Optional axe-core browser audit",target:"devtools",tone:a11y==null?"neutral":a11y===0?"good":"warn"},
    ];
  }, [monitors,page,deep,seo,sslInfo,devNetwork.length,events]);

  const openFileInEditor = useCallback(
    async (filePath, lineNum = null) => {
      setSection("source-mindmap");
      setSourceSubTab("editor");
      setFileError("");
      setHighlightLines(lineNum ? [Number(lineNum)] : []);
      setOpenTabs((tabs) => (tabs.includes(filePath) ? tabs : [...tabs.slice(-8), filePath]));
      if (localContents[filePath] != null) {
        setActiveFile({ path: filePath, content: localContents[filePath] });
        return;
      }
      const slug = repoInput.trim() || project.repo;
      if (!slug) { setFileError("Connect a GitHub repo or scan a local folder first."); return; }
      setFileBusy(true);
      try { setActiveFile(await api("github/file", { repo: slug, path: filePath, ref: activeBranch })); }
      catch (e) { setFileError(e.message); }
      finally { setFileBusy(false); }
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
      setTreeFiles(files.filter((f) => !/node_modules|\.git|\.next/i.test(f.webkitRelativePath || f.name)).slice(0, 260).map((f) => ({ path: (f.webkitRelativePath || f.name).replace(/^[^/]+\//, ""), size: f.size || 0, sensitive: /(\.env|\.pem|\.key)/i.test(f.name) })));
      setSection("source-mindmap");
      setSourceSubTab("mindmap");
      setNotice(`Mapped ${files.length} local files (${scanned.routes.length} routes).`);
    });
  }

  function saveSnapshot() {
    if (project.localOnly) return;
    runTask("Saving report", "Persisting snapshot", async () => {
      const label = reportLabel.trim() || `[${reportCat}] ${project.name} · ${new Date().toLocaleString()}`;
      const netSource = devNetwork.map((r) => ({ method: String(r.method || "GET"), path: String(r.url || "/"), status: Number(r.status) || 0, ms: typeof r.durationMs === "number" ? r.durationMs : null, source: String(r.initiator || "CDP").slice(0, 40) }));
      const evSource = events.map((ev) => ({ kind: String(ev.kind || ev.level || "log"), message: String(ev.message || "") }));
      const created = await api(`projects/${project.id}/reports`, { label, summary, payload: { network: netSource.slice(-150), events: evSource.slice(-80) } });
      setSavedReports((prev) => [created, ...prev]);
      setReportLabel("");
      setNotice("Report saved.");
    });
  }

  function exportAllJson() {
    downloadFile(
      `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-wingos-report.json`,
      JSON.stringify({ project: { name: project.name, url: project.url, repo: project.repo }, exportedAt: new Date().toISOString(), page, sslInfo, lhAudit, seo, findings, recommendations: categorizedRecs, monitors }, null, 2),
      "application/json",
    );
  }

  function exportPdf() {
    downloadProjectPdf({
      name: project.name,
      url: project.url || project.repo || "No URL",
      label: `${reportCat} Snapshot`,
      date: Date.now(),
      summary,
      seo,
      performance: lhAudit?.metrics || deep?.performance || null,
      network: devNetwork,
      events,
      findings,
    });
  }

  function exportCsv() {
    const hdr = ["id", "severity", "category", "title", "affectedUrl", "evidence", "suggestedFix"];
    const cell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    downloadFile(`${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-findings.csv`, [hdr.join(","), ...findings.map((f) => hdr.map((k) => cell(f[k])).join(","))].join("\n"), "text/csv;charset=utf-8");
  }

  const explorerFiles = useMemo(() => {
    if (treeFiles.length) return treeFiles;
    const set = new Set([...(code.routes || []).map((r) => r.file), ...(code.notes || []).map((n) => n.file), ...(code.imports || []).map((i) => i.from)]);
    return [...set].sort().map((p) => ({ path: p, size: 0, sensitive: false }));
  }, [treeFiles, code]);

  const uptimePct = useMemo(() => (monitors.length ? Math.round((monitors.filter((m) => m.available).length / monitors.length) * 1000) / 10 : null), [monitors]);
  const hasAny = Boolean(page || deep || seo || lhAudit || network.length || events.length || code.files);
  const consoleErrBadge = events.filter((c) => c.level === "error" || ["error", "exception", "rejection"].includes(c.kind)).length;
  const filteredReports = savedReports.filter((r) => (reportFilterCat === "All" || r.label.toLowerCase().includes(reportFilterCat.toLowerCase())) && (!reportSearch.trim() || r.label.toLowerCase().includes(reportSearch.trim().toLowerCase())));
  const allRecItems = useMemo(() => (recCat === "All" ? Object.entries(categorizedRecs).flatMap(([cat, items]) => items.map((it) => ({ ...it, bucket: cat }))) : (categorizedRecs[recCat] || []).map((it) => ({ ...it, bucket: recCat }))), [categorizedRecs, recCat]);

  const cmdActions = [
    ...(project.url ? [{ id: "full", label: "Run website analysis", icon: Gauge, run: runFullAudit }] : []),
    ...(project.url ? [{ id: "cdp", label: "Capture Website DevTools (CDP)", icon: TerminalSquare, run: () => runLiveBrowserCapture() }] : []),
    { id: "wing-ai", label: "Open Wing AI Repair Assistant", icon: WingAiIcon, run: () => setWingAiOpen(true) },
    { id: "pdf", label: "Export PDF Report", icon: FileDown, run: exportPdf },
  ];

  return (
    <main className={"wsShell flatWorkspace " + (sidebarOpen ? "" : "is-collapsed")}>
      <header className="workHeader">
        <button type="button" className="icon" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle sidebar">
          {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>
        <Brand />
        <div className="crumb row gap" style={{ minWidth: 0 }}>
          <ChevronRight size={13} className="dim" />
          <Box size={13} className="orange" />
          <strong style={{ whiteSpace: "nowrap", fontSize: 13 }}>{project.name}</strong>
          <span className={"envBadge " + (project.envType || "local")}>{project.envType || "local"}</span>
          {project.url && <span className="mono dim wideOnly" style={{ fontSize: 11, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{project.url}</span>}
        </div>
        <div className="row gap push">
          <button type="button" className="wingAiTrigger" onClick={() => setWingAiOpen(true)} aria-label="Open Wing AI">
            <WingAiIcon size={15} />
            <span className="wideOnly">Wing AI</span>
            {findings.length > 0 && <em className="wingBadge">{findings.length}</em>}
          </button>
          <button type="button" className="cmdTrigger" onClick={() => setCmdOpen(true)} aria-label="Command palette">
            <Command size={13} /><kbd>⌘K</kbd>
          </button>
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" className="icon" onClick={onExit} title="All projects" aria-label="Back to projects">
            <ArrowLeft size={15} />
          </button>
          <a href="/profile" className="profileLink" title={user?.email || "Profile"} aria-label="Account profile">
            {user?.image ? <img src={user.image} alt="" className="avatar" /> : <span className="avatarFallback">{(user?.name || user?.email || "U")[0].toUpperCase()}</span>}
          </a>
        </div>
      </header>

      <div className="wsBody">
        <aside className="wsSidebar" aria-label="Workspace sections">
          {PROJECT_SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={"wsNavItem " + (section === id ? "active" : "")} onClick={() => setSection(id)} title={label} aria-label={label}>
              <Icon size={15} />
              <span className="wsNavLabel">{label}</span>
              {id === "devtools" && consoleErrBadge > 0 && <em className="badgeCount">{consoleErrBadge}</em>}
            </button>
          ))}
        </aside>

        <section className="wsContent flow">
          {error && section === "devtools" && (
            <div role="alert" className="wingToast auditWarning" style={{position:"fixed",right:16,left:"auto",top:16,maxWidth:"min(420px,90vw)",zIndex:1000}}>
              <AlertCircle size={18}/><span>{error}</span>
              <button type="button" className="toastClose" aria-label="Dismiss error" onClick={()=>setError("")}>×</button>
            </div>
          )}
          {error && section !== "devtools" && <div role="alert" className="alert">{error} {error.includes("limit") && <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429" target="_blank" rel="noreferrer">MDN · 429</a>}</div>}
          {busy && <div role="status" className="wingToast"><Loader2 size={14} className="spin orange" /><strong>{lifecycle.status}</strong><span className="dim">{lifecycle.stage || busy}</span></div>}
          {notice && !busy && <div role="status" className={"wingToast "+(error||lifecycle.status!=="COMPLETED"?"auditWarning":"auditSuccess")}>{error||lifecycle.status!=="COMPLETED"?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{notice}</span><button type="button" className="toastClose" aria-label="Dismiss status" onClick={()=>setNotice("")}>×</button></div>}

          {section!=="overview" && section!=="devtools" && <div className="auditPageGuide">{{ "api-testing":"Send real API requests and inspect response status, body and latency.", performance:"Measure HTTP response, inspect SEO evidence and optionally run browser-only lab checks.", security:"Inspect TLS and real response headers; not a complete penetration test.", "traffic-testing":"Run authorized bounded traffic tests; browser and k6 capabilities are conditional.", "monitoring-sdk":"View recorded checks and connect authorized runtime telemetry. Automatic checks run while this page is open.", "source-mindmap":"Inspect repository files, declared packages and static routes.", reports:"Export saved evidence and measured findings."}[section]}</div>}
          {/* 1. OVERVIEW */}
          {section === "overview" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Overview</h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>{project.url || project.repo || "No URL attached"} · measured data only</p>
                </div>

              </div>

              <AuditMetrics page={page} seo={seo} ssl={sslInfo} deep={deep} lhAudit={lhAudit} monitors={monitors} checkStates={checkStates} stats={overviewStats} onSelect={setSection} onAudit={runFullAudit} busy={Boolean(busy)} hasUrl={Boolean(project.url)}/>
              {devNetwork.length > 0 && <div className="twoColCharts">
                <ChartCard title="HTTP Status Distribution" unit="requests" source="Observed HTTP / API / HAR / browser" period="Current evidence">
                  <StatusDistributionChart network={devNetwork.map(r=>({status:r.status,method:r.method,path:r.url,ms:r.durationMs}))}/>
                </ChartCard>
                <ChartCard title="Measured Transfer Size" unit="KB" source="Captured transfers only" period="Current evidence">
                  <ResourceSizeChart requests={devNetwork.filter(r=>typeof r.transferSize==="number")}/>
                </ChartCard>
              </div>}
              <TechnologyInventory page={page} code={code}/>
              <SeoEvidence page={page} seo={seo}/>
              {deep && <div className="wingDetails">Captured {new Date(deep.observedAt).toLocaleString()} · {deep.dom?.totalNodes} DOM nodes · {deep.images?.total} images · {deep.links?.total} links
                <p>HTTP status groups show which requests succeeded or failed. Transfer size shows which resource types consumed bandwidth.</p></div>}
              <section className="flatSection flow">
                <div className="flatBar">
                  <h2 className="sectionHeading" style={{ margin: 0 }}>Actionable Findings ({allRecItems.length})</h2>
                  <div className="row gap wrap">
                    <button type="button" className="btn small secondary" onClick={() => setWingAiOpen(true)}>
                      <WingAiIcon size={13} /> Open Wing AI
                    </button>
                  </div>
                </div>
                <div className="row gap wrap">
                  {["All", ...RECOMMENDATION_CATEGORIES].map((cat) => (
                    <button key={cat} type="button" className={"pillBtn " + (recCat === cat ? "active" : "")} style={{ fontSize: 10.5 }} onClick={() => setRecCat(cat)}>
                      {cat} {cat !== "All" && <span className="pillCount">{categorizedRecs[cat]?.length || 0}</span>}
                    </button>
                  ))}
                </div>
                {allRecItems.length === 0 ? (
                  <p className="hint" style={{ margin: 0 }}>No issues measured yet. Click <strong>Run website analysis</strong> to inspect this site.</p>
                ) : (
                  <div className="flatList">
                    {allRecItems.slice(0, 12).map((it) => (
                      <div key={it.id} className="flatListRow" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
                        <div className="row spread wrap gap" style={{ width: "100%" }}>
                          <div className="row gap wrap">
                            <span className={"sevTag " + it.severity}>{it.severity}</span>
                            <span className="dim mono" style={{ fontSize: 10.5 }}>{it.bucket}</span>
                            <strong style={{ fontSize: 13 }}>{it.title}</strong>
                          </div>
                          {it.docUrl && <a href={it.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 10.5 }}>Docs <ExternalLink size={10} /></a>}
                        </div>
                        <div className="mono dim" style={{ fontSize: 11 }}>{it.resource}</div>
                        <div style={{ fontSize: 12 }}>{it.evidence} — <span className="orange">{it.fix}</span></div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <details className="wingDetails"><summary>Recent activity · this session</summary>
                {activity.map((a,i)=><div key={i}>{new Date(a.at).toLocaleTimeString()} · {a.text}</div>)}
              </details>
              <div className="row gap"><button className="btn small" onClick={exportPdf} disabled={!hasAny}>Export PDF</button><button className="textLink" onClick={()=>setSection("reports")}>View saved reports</button></div>
            </div>
          )}

          {/* 2. WEBSITE DEVTOOLS (Elements, Console, Network, Sources, Performance, Application, Security) */}
          {section === "devtools" && (
            <WebsiteDevTools
              project={project}
              deep={deep}
              page={page}
              sslInfo={sslInfo}
              network={devNetwork}
              sourceRoutes={code.routes || []}
              events={events}
              busy={Boolean(busy)}
              onCapture={runLiveBrowserCapture}
              onClearConsole={() => setEvents([])}
              onClearNetwork={() => { setNetwork([]); setNetworkScan(null); setHiddenHttpEvidence(page?.observedAt || null); setDeep((d) => (d ? { ...d, network: [] } : d)); }}
              onScanNetwork={runNetworkScan}
              networkScan={networkScan}
              onImportHar={() => harRef.current?.click()}
              onOpenSource={openFileInEditor}
              onAddManualConsole={(txt) => {
                const lines = txt.split("\n").filter((s) => s.trim()).map((message) => ({
                  ...eventRow({ message, kind: /error|exception|failed/i.test(message) ? "error" : /warn/i.test(message) ? "warn" : "log" }),
                  level: /error|exception|failed/i.test(message) ? "error" : /warn/i.test(message) ? "warn" : "info",
                  source: "manual",
                  timestamp: Date.now(),
                }));
                setEvents((prev) => [...prev, ...lines].slice(-300));
              }}
            />
          )}

          {/* 3. API TESTING */}
          {section === "api-testing" && (
            <ApiTestingWorkspace
              projectUrl={project.url}
              projectId={project.id}
              routes={code.routes || []}
              onRecordNetwork={(r) => setNetwork((n) => [...n, {...requestRow(r),source:"API Testing"}].slice(-500))}
            />
          )}

          {/* 4. PERFORMANCE & LIGHTHOUSE */}
          {section === "performance" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Performance &amp; SEO</h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>Technical SEO and measured HTTP response timings. Optional browser lab metrics are separate.</p>
                </div>
                <select aria-label="Audit device" style={{width:130}} value={device} onChange={e=>setDevice(e.target.value)} disabled={!!busy}>
                  <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
                </select>
                <button type="button" className="btn small" disabled={!project.url || Boolean(busy)} onClick={runFullAudit}><Gauge size={13}/> Analyze HTTP & SEO</button>
                <button type="button" className="btn small secondary" disabled={!project.url || Boolean(busy)} onClick={() => runPerformanceAudit(false)}>Optional Lighthouse lab</button>
              </div>
              {lhAudit ? (
                <div className="statStrip mono">
                  <div><small>Performance</small><strong>{lhAudit.scores?.performance ?? "—"}/100</strong></div>
                  <div><small>SEO</small><strong>{lhAudit.scores?.seo ?? "—"}/100</strong></div>
                  <div><small>Accessibility</small><strong>{lhAudit.scores?.accessibility ?? "—"}/100</strong></div>
                  <div><small>Best Practices</small><strong>{lhAudit.scores?.bestPractices ?? "—"}/100</strong></div>
                  <div><small>FCP / LCP</small><strong>{lhAudit.metrics?.fcpMs ?? "—"} / {lhAudit.metrics?.lcpMs ?? "—"} ms</strong></div>
                  <div><small>TBT / CLS</small><strong>{lhAudit.metrics?.tbtMs ?? "—"} ms / {lhAudit.metrics?.cls ?? "—"}</strong></div>
                  <div><small>INP (Field)</small><strong className="dim">N/A</strong></div>
                </div>
              ) : (
                <div className="flatEmpty">Browser lab metrics have not been measured. HTTP timing and technical SEO are available without a browser.</div>
              )}
              <SeoEvidence seo={seo} page={page}/>
              {page && <section className="auditPanel"><h3>Measured HTTP response</h3><div className="seoEvidenceGrid">{[["Status",page.status],["TTFB (ms)",page.ttfbMs],["Total response (ms)",page.ms],["HTML body bytes",page.bytes],["Content type",page.type],["Redirects",page.redirects?.length]].map(([label,v])=><div key={label}><small>{label}</small><strong>{v??"Not measured"}</strong></div>)}</div></section>}
              {lhAudit && <section className="flow">
                <h2>Audit results · {lhAudit.formFactor} · {new Date(lhAudit.fetchedAt).toLocaleString()}</h2>
                {Object.values(lhAudit.categories || {}).map(cat => <details key={cat.id} className="wingDetails">
                  <summary>{cat.label} · {cat.passedCount} passed · {cat.failedCount} failed · {cat.manualCount} manual checks</summary>
                  {cat.audits.map(a => <div key={a.id} className="wingCheck">
                    <strong className={a.status === "passed" ? "green" : "orange"}>{a.status} · {a.title} {a.displayValue}</strong>
                    <p className="hint">{a.description}</p>
                  </div>)}
                </details>)}
              </section>}
              <div className="twoColCharts">
                <ChartCard title="Page Loading Timeline" unit="ms" source={lhAudit ? "Lighthouse Lab" : deep ? "Navigation API" : "HTTP only — browser not measured"} period="Single run" updatedAt={lhAudit?.fetchedAt || deep?.observedAt}>
                  <PageLoadingTimeline perf={lhAudit?.metrics || deep?.performance || null} />
                </ChartCard>
                <ChartCard title="Main-Thread Long Tasks" unit="ms" source="PerformanceObserver" period="Single run" updatedAt={deep?.observedAt}>
                  {deep?.performance ? <JsExecutionTimeline longTasks={deep.performance.longTasks || []} /> :
                    <button type="button" className="btn small secondary" disabled={!!busy || !project.url} onClick={()=>runLiveBrowserCapture({device})}>Capture browser tasks</button>}
                </ChartCard>
              </div>
              <div className="flatSection flow">
                <h2 className="sectionHeading" style={{ margin: 0 }}>Measured metrics</h2>
                {!lhAudit && !deep && <p>Run an audit to see timings and recommended improvements.</p>}
                <div className="flatList">
                  {perfGuide.filter(m=>m.status !== "unavailable").map((m) => (
                    <div key={m.id} className="flatListRow" style={{ flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
                      <div className="row spread wrap gap" style={{ width: "100%" }}>
                        <strong>{m.label}</strong>
                        <span className="mono">{m.measured} · <span className={m.status === "good" ? "green" : m.status === "unavailable" ? "dim" : "orange"}>{m.verdict}</span></span>
                      </div>
                      <span className="dim" style={{ fontSize: 12 }}>{m.meaning} — {m.improve}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. SECURITY */}
          {section === "security" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Security</h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>Checks the first HTTP response and TLS certificate. Passing these checks does not establish API authorization or overall security.</p>
                </div>
                {project.url && (
                  <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runAvailabilityAndSsl}>
                    <Lock size={13} /> Check SSL &amp; Headers
                  </button>
                )}
              </div>
              <div className="statStrip mono">
                <div><small>Header Score</small><strong>{audits.security ? `${audits.security.score}%` : "Not checked"}</strong></div>
                <div><small>SSL Certificate</small><strong>{sslInfo ? (sslInfo.applicable === false ? "N/A (HTTP)" : sslInfo.valid ? `Valid (${sslInfo.daysRemaining}d)` : "Invalid") : "Not checked"}</strong></div>
                <div><small>Connection</small><strong>{sslInfo?.protocol || "Not measured"}</strong></div>
                <div><small>Security Findings</small><strong>{findings.filter((f) => f.category === "Security").length}</strong></div>
              </div>
              <div className="twoColCharts">
                <div className="flatSection">
                  <h2 className="sectionHeading">HTTP Security Headers</h2>
                  {audits.security ? audits.security.checks.map((c) => (
                    <div key={c.id} className="flatListRow mono" style={{ fontSize: 13, overflowWrap: "anywhere", flexWrap: "wrap" }}>
                      <span className="row gap">{c.pass ? <CheckCircle2 size={19} className="green" /> : <AlertCircle size={19} className="orange" />} {c.pass ? "Pass" : "Review"} · {c.label}</span>
                      <span className="dim">{c.detail}</span>
                    </div>
                  )) : <p className="hint">Run website analysis to inspect response security headers.</p>}
                </div>
                <div className="wingDetails">
                  <h2>What needs attention?</h2>
                  {audits.security?.checks.filter(c => !c.pass).map(c => <p key={c.id}><b>{c.label}</b> · {({
                    csp:"Restrict where scripts can load from to limit unwanted code.",
                    hsts:"Tell browsers to use HTTPS for future visits.",
                    xfo:"Check frame restrictions to protect against clickjacking.",
                    xcto:"Use nosniff so browsers respect declared content types.",
                    ref:"Limit how much URL information travels with links.",
                    perm:"Limit access to device capabilities.",
                    powered:"Remove unnecessary framework identification.",
                    cors:"Check which sites may read this response.",
                    transport:"Use HTTPS to protect traffic in transit."
                  })[c.id]} <a className="textLink" target="_blank" rel="noreferrer" href={"https://developer.mozilla.org/en-US/search?q="+encodeURIComponent(c.label)}>MDN ↗</a></p>)}
                  {!audits.security && <p>Run the header check to see recommendations.</p>}
                </div>
              </div>
            </div>
          )}

          {/* 6. TRAFFIC TESTING */}
          {section === "traffic-testing" && <TrafficTestingWorkspace project={project} />}

          {/* 7. MONITORING SDK */}
          {section === "monitoring-sdk" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Monitoring SDK</h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>Authenticated runtime telemetry, live uptime checks, SSL expiry, and history</p>
                </div>
                <div className="row gap wrap">
                  <select value={monitorIntervalSec} onChange={(e) => setMonitorIntervalSec(Number(e.target.value))} style={{ width: 150, padding: "4px 8px", fontSize: 12 }} aria-label="Auto check interval">
                    <option value={0}>Only when I click</option>
                    <option value={30}>Every 30 seconds</option>
                    <option value={60}>Every minute</option>
                    <option value={300}>Every 5 minutes</option>
                  </select>
                  {!project.localOnly && project.url && (
                    <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runAvailabilityAndSsl}>
                      <RefreshCw size={13} /> Check Now
                    </button>
                  )}
                </div>
              </div>
              <div className="statStrip mono">
                <div><small>Successful observed checks</small><strong>{uptimePct != null ? `${uptimePct}%` : "—"}</strong></div>
                <div><small>Last Status</small><strong>{monitors[0]?.httpStatus ?? "—"}</strong></div>
                <div><small>Last Latency</small><strong>{monitors[0]?.ttfbMs != null ? `${monitors[0].ttfbMs} ms` : "—"}</strong></div>
                <div><small>Failures</small><strong>{monitors.filter((m) => !m.available).length}</strong></div>
              </div>
              <MonitorHistoryCharts samples={monitors} />
              <ProjectConnectionView project={project} />
            </div>
          )}

          {/* 8. SOURCE & MINDMAP */}
          {section === "source-mindmap" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Source &amp; Mindmap</h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>Full repository map and read-only CodeMirror 6 source viewer</p>
                </div>
                <div className="modeToggle">
                  <button type="button" className={sourceSubTab === "mindmap" ? "active" : ""} onClick={() => setSourceSubTab("mindmap")}>Mindmap ({explorerFiles.length})</button>
                  <button type="button" className={sourceSubTab === "editor" ? "active" : ""} onClick={() => setSourceSubTab("editor")}>CodeMirror 6</button>
                </div>
              </div>

              <div className="flatBar">
                <form className="row gap wrap" style={{ flex: 1 }} onSubmit={(e) => { e.preventDefault(); runTask("Loading repository", "Fetching GitHub tree", async () => { await loadGitHubMetadata(repoInput, activeBranch); setCode(await api("github/repo", { repo: repoInput })); }); }}>
                  <input value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/repository" style={{ maxWidth: 260 }} />
                  {branches.length > 0 && (
                    <select value={activeBranch} onChange={(e) => { setActiveBranch(e.target.value); loadGitHubMetadata(repoInput, e.target.value); }} style={{ maxWidth: 150 }}>
                      {branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                    </select>
                  )}
                  <button type="submit" className="btn small" disabled={!repoInput.trim() || Boolean(busy)}>Load Repo</button>
                </form>
                <div className="row gap">
                  {onImport && !project.localOnly && <button type="button" className="btn small secondary" onClick={onImport}>Connect GitHub</button>}
                  <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}><FolderCode size={13} /> Local Folder</button>
                </div>
              </div>

              <TechnologyInventory page={page} code={code}/>
              {sourceSubTab === "mindmap" ? (
                <RepoMindmap repoName={repoInput || project.name} treeFiles={explorerFiles} code={code} localFiles={localFileObjs} onOpenFile={(p) => openFileInEditor(p)} />
              ) : (
                <CodeViewer files={explorerFiles} activeFile={activeFile} openTabs={openTabs} highlightLines={highlightLines} loadingFile={fileBusy} error={fileError} repo={repoInput || project.repo} branch={activeBranch} onSelectFile={(p) => openFileInEditor(p)} onCloseTab={(p) => { setOpenTabs((tabs) => tabs.filter((t) => t !== p)); if (activeFile?.path === p) setActiveFile(null); }} />
              )}

              {code.routes?.length > 0 && (
                <div className="flatSection flow">
                  <h2 className="sectionHeading" style={{ margin: 0 }}>Source-Discovered Routes ({code.routes.length})</h2>
                  <DataTable
                    data={code.routes}
                    columns={[
                      { accessorKey: "method", header: "Method", cell: (c) => <span className="orange mono">{c.getValue()}</span> },
                      { accessorKey: "path", header: "Path", cell: (c) => <span className="mono">{c.getValue()}</span> },
                      { accessorKey: "file", header: "File", cell: (c) => <button type="button" className="textLink mono" onClick={() => openFileInEditor(c.getValue(), c.row.original.line)}>{c.getValue()}:{c.row.original.line}</button> },
                    ]}
                    searchPlaceholder="Filter routes…"
                  />
                </div>
              )}
            </div>
          )}

          {/* 9. REPORTS */}
          {section === "reports" && (
            <div className="flow">
              <div className="flatBar">
                <h1>Reports</h1>
                <div className="row gap wrap">
                  <button type="button" className="btn small secondary" disabled={!hasAny} onClick={exportAllJson}><Download size={13} /> JSON</button>
                  <button type="button" className="btn small secondary" disabled={!findings.length} onClick={exportCsv}><Download size={13} /> CSV</button>
                  <button type="button" className="btn small secondary" disabled={!hasAny} onClick={exportPdf}><FileDown size={13} /> PDF</button>
                  <button type="button" className="btn small secondary" onClick={() => window.print()}><Printer size={13} /> Print</button>
                </div>
              </div>

              <div className="flatBar">
                <select value={reportCat} onChange={(e) => setReportCat(e.target.value)} style={{ maxWidth: 190 }}>
                  {REPORT_CATEGORIES.slice(1).map((c) => <option key={c}>{c}</option>)}
                </select>
                <input value={reportLabel} onChange={(e) => setReportLabel(e.target.value)} placeholder="Snapshot label…" style={{ maxWidth: 280 }} />
                <button type="button" className="btn small" disabled={!hasAny || Boolean(busy) || project.localOnly} onClick={saveSnapshot}>
                  <Save size={13} /> Save Report
                </button>
              </div>

              <div className="flatBar">
                <input value={reportSearch} onChange={(e) => setReportSearch(e.target.value)} placeholder="Search saved reports…" style={{ maxWidth: 260 }} />
                <select value={reportFilterCat} onChange={(e) => setReportFilterCat(e.target.value)} style={{ maxWidth: 190 }}>
                  {REPORT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>

              <div className="flatSection printableReport">
                <div className="flatList">
                  {filteredReports.length ? filteredReports.map((r) => (
                    <div key={r.id} className="flatListRow">
                      <div>
                        <strong style={{ fontSize: 13 }}>{r.label}</strong>
                        <div className="mono dim" style={{ fontSize: 11 }}>{r.id.slice(0, 8)} · {new Date(r.created).toLocaleString()} · {r.summary?.requests ?? 0} req · {r.summary?.failed ?? 0} failed</div>
                      </div>
                      <div className="row gap no-print">
                        <button type="button" className="btn small secondary" onClick={() => { if (Array.isArray(r.payload?.network)) setNetwork(r.payload.network); if (Array.isArray(r.payload?.events)) setEvents(r.payload.events); setSection("overview"); setNotice("Loaded report: " + r.label); }}>View</button>
                        <button type="button" className="icon" onClick={async () => { if (!confirm(`Delete "${r.label}"?`)) return; await api(`projects/${project.id}/reports/${r.id}`, null, "DELETE").catch(() => {}); loadReports(); }}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  )) : <p className="hint" style={{ margin: 0 }}>No saved reports match your filter.</p>}
                </div>
              </div>
            </div>
          )}
          <footer className="wingNext no-print">
            <WingAiIcon size={24} />
            <div><b>Next step</b><p className="hint">{findings[0]?.suggestedFix || "Run a full audit or import evidence before asking Wing AI for fixes."}</p></div>
            <button className="btn small secondary" onClick={() => setWingAiOpen(true)}>Review with AI</button>
          </footer>
        </section>
      </div>

      <input hidden type="file" accept=".har,.json" ref={harRef} onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        runTask("Importing HAR", "Parsing HAR entries", async () => {
          if(f.size>20*1024*1024) throw Error("HAR exceeds 20 MB. Export a smaller capture.");
          const parsed = readReport(await f.text());
          setNetwork((n) => [...n, ...parsed.network.map((x) => ({ ...x, source: parsed.source }))].slice(-500));
          setEvents((ev) => [...ev, ...parsed.events].slice(-300));
          setSection("devtools");
          setNotice(`Imported ${parsed.network.length} request records.`);
        });
      }} />
      <input hidden type="file" multiple webkitdirectory="" ref={folderRef} onChange={handleFolderScan} />

      <WingAiDrawer open={wingAiOpen} onClose={() => setWingAiOpen(false)} project={project} findings={findings} />
      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} modules={PROJECT_SECTIONS.map((s) => ({ id: s.id, title: s.label, icon: s.icon }))} actions={cmdActions} onSelectModule={setSection} />
    </main>
  );
}
