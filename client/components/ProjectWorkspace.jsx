"use client";
import {Settings} from "lucide-react";
import {ProjectSettings,Inventory,StatusBars,SeoPrompt} from "./ProjectControls";
import "./upgrade.css";
import QuickReview from "./QuickReview";
import { buildProjectKnowledge, sameProjectOrigin } from "../lib/project-knowledge.mjs";
import {scopeFor} from "./ProjectActivity";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Info, Sparkles, LayoutGrid,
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
  X,
  AlertTriangle,
  Clock3,
  Globe,
  Activity,
  FileSearch,
  MonitorSmartphone,
} from "lucide-react";

import { useTheme } from "./ThemeProvider";
import { SlidingNavRail } from "./ui/SlidingNavRail";
import {
  EditorialStatStrip,
  TintedBentoGrid,
  MiniDotMatrix,
  MiniUptimeStrip,
  MiniHistogram,
  HalfGaugeTicks,
} from "./DashboardBento";
import CommandPalette from "./CommandPalette";
import DataTable from "./DataTable";
import ProjectConnectionView from "./ProjectConnectionView";
import WingAiDrawer, { WingAiIcon } from "./WingAiDrawer";
import GithubCommitPill from "./GithubCommitPill";
import ApiTestingWorkspace from "../features/api-testing/ApiTestingWorkspace";
import SecurityAnalysis from "./SecurityAnalysis";
import MetricInfo from "./MetricInfo";
import { analyzeSecurityPosture, buildSecurityAiContext } from "../lib/security-analysis.mjs";
import { auditContext, changedPaths } from "../lib/audit-context.mjs";
import { api, auditJob, pendingJob, trackJob } from "../lib/api.mjs";
import { insights, eventRow, requestRow, readReport } from "../lib/inspect.mjs";
import { computeAudits } from "../lib/outcomes.mjs";
import { buildCentralFindings } from "../lib/findings.mjs";
import { buildCategorizedRecommendations, RECOMMENDATION_CATEGORIES } from "../lib/recommendations.mjs";
import { downloadProjectPdf } from "../lib/project-pdf.mjs";
import { fromFolder } from "../lib/source.mjs";
import { AuditMetrics, TechnologyInventory } from "./AuditDashboard";
import DevToolsPage from "./DevToolsPage";
import { toNetworkRows } from "../lib/network-evidence.mjs";

const CodeViewer = dynamic(() => import("./CodeViewer"), {
  ssr: false,
  loading: () => <div className="flatEmpty">Loading CodeMirror 6…</div>,
});
const RepoMindmap = dynamic(() => import("./SourceAtlas"), {
  ssr: false,
  loading: () => <div className="flatEmpty">Loading repository mindmap…</div>,
});
const ChartCard = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ChartCard), { ssr: false });
const ResourceSizeChart = dynamic(() => import("./charts/ChartsSuite").then((m) => m.ResourceSizeChart), { ssr: false });
const MetricsLab = dynamic(() => import("./MetricsLab"), { ssr: false });
const MonitorHistoryCharts = dynamic(() => import("./charts/ChartsSuite").then((m) => m.MonitorHistoryCharts), { ssr: false });
const StatusDistributionChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.StatusDistributionChart), { ssr: false });
const SeverityChart = dynamic(() => import("./charts/AnalyticsCharts").then((m) => m.SeverityChart), { ssr: false });

// Exact 9 primary workspace sections organized into collapsible sidebar groups
export const PROJECT_SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutGrid, group: "Inspect" },
  { id: "devtools", label: "DevTools", icon: TerminalSquare, group: "Inspect" },
  { id: "api-testing", label: "API Testing", icon: Send, group: "Inspect" },
  { id: "performance", label: "Metrics & SEO", icon: Gauge, group: "Inspect" },
  { id: "security", label: "Security", icon: ShieldCheck, group: "Analyze" },
  { id: "source-mindmap", label: "Source map", icon: FolderGit2, group: "Analyze" },
  { id: "monitoring-sdk", label: "Monitoring SDK", icon: PlugZap, group: "Monitor" },
  { id:"project-settings",label:"Project settings",icon:Settings,group:"Monitor" },
  { id: "reports", label: "Reports", icon: FileJson, group: "Monitor" },
];

const REPORT_CATEGORIES = [
  "All",
  "Website Analysis",
  "Performance Audit",
  "SEO Audit",
  "Accessibility Audit",
  "Network Analysis",
  "Console Analysis",
  "Monitoring Report",
  "Security Analysis",
  "Repository Analysis",
];

const localTree = files => files.filter((f) => !/node_modules|\.git|\.next/i.test(f.webkitRelativePath || f.name)).map((f) => ({ path: (f.webkitRelativePath || f.name).replace(/^[^/]+\//, ""), size: f.size || 0, sensitive: /(\.env|\.pem|\.key)/i.test(f.name) }));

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

  const scope=scopeFor(user,project);
  const initial = useMemo(() => {
    const saved = project.localOnly ? null : loadState(scope);
    return saved?.target === project.url ? saved : null;
  }, [scope, project.localOnly, project.url]);
  const defaultTab =
    project.tab === "Source Code" ? "source-mindmap" : project.url ? "overview" : project.repo || project.initialCode ? "source-mindmap" : "overview";

  const [showInfo,setShowInfo]=useState(false);
  const [section, setSection] = useState(defaultTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const toastStart = useRef(null);
  const [seoFocus, setSeoFocus] = useState(null);
  const [securityFocus, setSecurityFocus] = useState(null);
  const [importedSecReports, setImportedSecReports] = useState(() => {
    try {
      const raw = sessionStorage.getItem(`wingos_sec_imp_${scope}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    } catch {
      return [];
    }
  });
  const [secRefreshing, setSecRefreshing] = useState(false);
  const [wingAiOpen, setWingAiOpen] = useState(false);
  const [aiDetails, setAiDetails] = useState({});
  const [contentAudit, setContentAudit] = useState(initial?.contentAudit || null);
  // Real observed telemetry state (zero fake/random defaults!)
  const [page, setPage] = useState(initial?.page || null);
  const [deep, setDeep] = useState(sameProjectOrigin(project.url, initial?.deep?.url) ? initial?.deep || null : null);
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
  const [severity,filterSeverity]=useState("");
  const [showAllFindings, setShowAllFindings] = useState(false);

  // Source & Mindmap state
  const [sourceSubTab, setSourceSubTab] = useState("mindmap");
  const [branches, setBranches] = useState([]);
  const [activeBranch, setActiveBranch] = useState(initial?.branch||"HEAD");
  const [treeFiles, setTreeFiles] = useState(()=>localTree(project.localFiles||[]));
  const [localFileObjs, setLocalFileObjs] = useState(project.localFiles||[]);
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
        `wingos_v4_${scope}`,
        JSON.stringify({
          target: project.url, page, activity, checkStates, contentAudit,
          deep: deep && { ...deep, preview: undefined, network: deep.network?.slice(-500), console: deep.console?.slice(-80) },
          seo,
          sslInfo,
          lhAudit,
          network: network.slice(-500), networkScan, hiddenHttpEvidence,
          events: events.slice(-80),
          branch:activeBranch, code:localFileObjs.length||repoInput!==project.repo&&repoInput?undefined:code,
        }),
      );
    } catch {}
  }, [project.id, project.localOnly, scope, activeBranch, repoInput, localFileObjs, activity, page, deep, seo, sslInfo, lhAudit, network, events, code, checkStates, networkScan, hiddenHttpEvidence, contentAudit]);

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
      api("github/branches?repo="+encodeURIComponent(project.repo)).then(r=>setBranches(r.branches||[])).catch(()=>setBranches([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);


  useEffect(() => {
    if (lifecycle.status === "IDLE") return;
    setActivity(prev => [{at: Date.now(), text: busy || lifecycle.stage}, ...prev].slice(0, 20));
  }, [lifecycle.stage, lifecycle.status]);

  const linked=Boolean(project.repo&&!project.localOnly&&repoInput===project.repo&&!localFileObjs.length);
  const syncKey="wingos_sync:"+scope+":"+activeBranch;
  const [autoSync,setAutoSync]=useState(()=>{try{return localStorage.getItem("auto:"+scope)!=="off"}catch{return true}});
  const [syncing,setSyncing]=useState(false);
  const [syncTime,setSyncTime]=useState(0);
  const [syncError,setSyncError]=useState("");
  const syncNow=useRef(null);
  const previousTree = useRef(null);
  const scanned=useRef(code);
  useEffect(()=>{scanned.current=code},[code]);
  useEffect(()=>{
    setSyncing(false);setSyncError("");setSyncTime(0);
    if(!linked)return;
    let running=null, treeLoaded=false, lastAttempt=0;
    const controller=new AbortController();
    const {signal}=controller;
    try{setSyncTime(Number(localStorage.getItem(syncKey))||0)}catch{}
    function sync(force=false){
      if (running) return running;
      if(signal.aborted||(!force&&(document.hidden||Date.now()-lastAttempt<90000)))return;
      lastAttempt=Date.now();
      running = refreshSource().finally(() => {
        running = null;
        if (!signal.aborted) setSyncing(false);
      });
      return running;
    }
    async function refreshSource() {
      setSyncing(true);
      try{
        const revision=await api("github/revision",{repo:project.repo,ref:activeBranch},"POST",signal);
        if(signal.aborted)return;
        if(!revision.commit)throw Error("GitHub did not return a revision.");
        const changed=!scanned.current?.modules || revision.commit!==scanned.current?.commit || scanned.current?.repo!==revision.repo;
        const options = { repo: project.repo, ref: revision.commit };
        const [tree, scan] = await Promise.all([
          changed || !treeLoaded ? api("github/tree", options, "POST", signal) : null,
          changed ? api("github/repo", options, "POST", signal) : null,
        ]);
        if (signal.aborted) return;
        if ((tree && tree.commit !== revision.commit) || (scan && scan.commit !== revision.commit)) {
          throw Error("Revision changed. Sync again.");
        }
        if (tree) {
          if (scan) scan.changes = changedPaths(previousTree.current, tree);
          previousTree.current = tree;
          setTreeFiles(tree.files || []);
          treeLoaded = true;
        }
        if (scan) {
          setCode(scan);scanned.current=scan;
          setActiveFile(null);setOpenTabs([]);
          setActivity(prev=>[{at:Date.now(),text:"Repository synced · "+activeBranch+" · "+scan.routes.length+" routes"},...prev].slice(0,20));
        }
        setSyncError("");
        const now=Date.now();setSyncTime(now);
        try{localStorage.setItem(syncKey,String(now))}catch{}
        return revision.commit;
      }catch(e){if(!signal.aborted)setSyncError(e.message||"GitHub unavailable")}

    }
    syncNow.current=()=>sync(true);
    const visible=()=>{if(!document.hidden)sync()};
    if(autoSync){sync();document.addEventListener("visibilitychange",visible)}
    const timer=autoSync?setInterval(()=>sync(),120000):null;
    return ()=>{controller.abort();syncNow.current=null;clearInterval(timer);document.removeEventListener("visibilitychange",visible)};
  },[linked,project.repo,activeBranch,autoSync,syncKey]);

  // Optional live availability poll while tab stays open
  useEffect(() => {
    if (section !== "monitoring-sdk" || !monitorIntervalSec || !project.url || project.localOnly) return;
    let checking = false;
    const id = setInterval(() => {
      if (document.hidden || checking) return;
      checking = true;
      api(`projects/${project.id}/monitors/check`, {})
        .then((res) => { if (res.sample) setMonitors((prev) => [res.sample, ...prev].slice(0,60)); })
        .catch(() => setError("Automatic check failed. Try Check Now."))
        .finally(() => { checking = false; });
    }, monitorIntervalSec * 1000);
    return () => clearInterval(id);
  }, [section, monitorIntervalSec, project.id, project.url, project.localOnly]);

  const taskAbort = useRef(null);
  const runTask = useCallback(
    async (label, stage, fn) => {
      if (busy) return;
      taskAbort.current?.abort();
      const ctrl = new AbortController();
      taskAbort.current = ctrl;
      setError("");
      setNotice("");
      setBusy(label);
      setLifecycle({ status: "RUNNING", stage: stage || label });
      try {
        await fn(ctrl.signal);
        if (!ctrl.signal.aborted) {
          setLifecycle((prev) => (prev.status !== "RUNNING" ? prev : { status: "COMPLETED", stage: "Completed" }));
        }
      } catch (e) {
        if (ctrl.signal.aborted) {
          setLifecycle({ status: "IDLE", stage: "" });
          setNotice("Operation cancelled.");
        } else {
          setError(e.message || "Operation failed.");
          setLifecycle({ status: "FAILED", stage: e.message || "Failed" });
        }
      } finally {
        if (taskAbort.current === ctrl) taskAbort.current = null;
        setBusy("");
      }
    },
    [busy],
  );
  const cancelTask = useCallback(() => {
    taskAbort.current?.abort();
    taskAbort.current = null;
    try { sessionStorage.removeItem("wing-job:" + project.id); } catch {}
    setBusy("");
    setLifecycle({ status: "IDLE", stage: "" });
  }, [project.id]);

  // Refresh inexpensive HTTP/metadata evidence on mount, visible-tab return and a bounded interval.
  // Browser/lighthouse/SEO scans are explicit actions, not repeated automatically.
  const currentBusy = useRef(busy);
  const currentPage = useRef(page);
  currentBusy.current = busy; currentPage.current = page;
  const [refreshStatus, setRefreshStatus] = useState({ state: "idle", at: initial?.page?.observedAt || null });
  useEffect(() => {
    if (!project.url || !autoSync) return;
    const controller = new AbortController();
    let running = false, lastAttempt = 0;
    async function refresh() {
      const now = Date.now();
      if (running || document.hidden || currentBusy.current || controller.signal.aborted || now-lastAttempt < 120000 ||
          now-(currentPage.current?.observedAt || 0) < 120000) return;
      running = true; lastAttempt = now;
      setRefreshStatus(prev => ({ ...prev, state:"refreshing" }));
      try {
        const result = await api("analyze/url", {url:project.url}, "POST", controller.signal);
        if (controller.signal.aborted) return;
        if (!Number.isFinite(result.status) || !result.observedAt) throw Error("No current HTTP measurement returned.");
        setPage(prev => (prev?.observedAt || 0) > result.observedAt ? prev : result);
        setRefreshStatus({state:"current",at:result.observedAt});
      } catch (e) {
        if (!controller.signal.aborted) setRefreshStatus(prev=>({...prev,state:"unavailable",error:e.message}));
      } finally { running=false; }
    }
    refresh();
    const timer=setInterval(refresh,180000);
    const visible=()=>{if(!document.hidden)refresh()};
    document.addEventListener("visibilitychange",visible);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",visible)};
  }, [project.url, autoSync]);

  // Actions
  const logCapture = text=>setActivity(prev=>[{at:Date.now(),text:"Network · "+text},...prev].slice(0,20));
  const [inspection, setInspection] = useState(null);
  const shareCapture=useCallback((rows,live,scan,url)=>{
    setDeep(live?{url,finalUrl:url,network:rows,console:live.events,observedAt:live.at,partial:!!live.limited,mode:live.snapshot?"Browser CDP":"Inspector",performance:{ttfbMs:live.ttfb}}:null);
    setNetworkScan(scan?{...scan,rows}:null);
    setEvents(prev=>[...(live?.events||[]),...prev.filter(e=>e.source==="manual")]);
    setHiddenHttpEvidence(null);
  },[]);
  const inspecting = section === "devtools" || section === "web-preview";
  const [device, setDevice] = useState("desktop");
  const updateStage = stage => setLifecycle({ status: "RUNNING", stage });
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  const runMetrics = () => runTask("Running analysis", "Checking HTTP, SEO and TLS", async (signal) => {
    if (!project.url) throw Error("Add a project URL first.");
    const repoAtRun = linked ? await syncNow.current?.() : undefined;
    setSeoFocus(null);
    try {
      const result = await auditJob("full", {
        url: project.url, projectId: project.localOnly ? undefined : project.id,
        includeLighthouse: true, includeDeep: false, formFactor: device, force: true, repoAtRun,
      }, updateStage, signal);
      applyFull(result, repoAtRun);
    } catch (e) {
      if (signal?.aborted) throw e;
      const [httpRes, sslRes] = await Promise.all([
        api("analyze/url", { url: project.url }, "POST", signal).catch(() => null),
        api("monitors/ssl", { url: project.url }, "POST", signal).catch(() => null),
      ]);
      if (httpRes) setPage(httpRes);
      if (sslRes?.ssl) setSslInfo(sslRes.ssl);
      throw Error(`${e.message || "Full SEO/Lighthouse worker unavailable."} Live HTTP & TLS checks were refreshed directly.`);
    }
  });

  function applyFull(res, repoAtRun) {
      setPage(res.page || null);
      setSslInfo(res.ssl || null);
      setSeo(res.seo || null);
      setCheckStates(res.checks || null);
      // HTTP audit must never erase or relabel separately captured browser lab evidence.
      if (res.lighthouse || res.checks?.some(c => c.id === "lighthouse" && c.state === "failed")) {
        setLhAudit(res.lighthouse ? { ...res.lighthouse, repoAtRun } : null);
      }
      if (res.deep) { setDeep(res.deep); setEvents(res.deep.console || []); }
      if (res.errors?.length) setError(res.errors.map(item => item.source + ": " + item.message).join(" · "));
      setLifecycle({ status: res.status || "COMPLETED", stage: res.errors?.length ? "Some checks unavailable" : "Measured evidence ready" });
      setNotice(res.status === "FAILED" ? "Analysis failed — see the missing checks." : res.status === "PARTIALLY COMPLETED" ? "Partial results ready — see checks that need attention." : "Website analysis complete. View measured HTTP, SEO and TLS evidence.");
  }

  useEffect(() => {
    const job = pendingJob(project);
    if (!job) return;
    runTask("Resuming analysis", "Checking saved progress", async (signal) => {
      const result = await trackJob(job.id, job.kind, {projectId: project.id, repoAtRun: job.repoAtRun, url: job.url, projectRoot: project.url}, updateStage, signal);
      if (job.kind === "full") applyFull(result, job.repoAtRun);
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
    runTask("Website analysis", "Checking HTTP, SEO and TLS", async (signal) => {
      if (!project.url) throw Error("Add a URL first.");
      try {
        const res = await auditJob("full", {
          url: project.url,
          projectId: project.localOnly ? undefined : project.id,
          force: false,
          includeDeep: false,
          includeLighthouse: false,
        }, updateStage, signal);
        applyFull(res);
        loadMonitors();
      } catch (e) {
        if (signal?.aborted) throw e;
        const [httpRes, sslRes] = await Promise.all([
          api("analyze/url", { url: project.url }, "POST", signal).catch(() => null),
          api("monitors/ssl", { url: project.url }, "POST", signal).catch(() => null),
        ]);
        if (httpRes) setPage(httpRes);
        if (sslRes?.ssl) setSslInfo(sslRes.ssl);
        if (!httpRes) throw e;
        setNotice("HTTP & TLS refreshed via direct fallback (background audit job returned an error).");
      }
    });

  const checkNow = () => runTask("Checking availability", "Measuring a fresh HTTP response", async () => {
    const {sample,error:checkError}=await api("projects/"+project.id+"/monitors/check",{});
    if (!sample) throw Error("No monitoring sample returned.");
    setMonitors(prev=>[sample,...prev].slice(0,60));
    if(checkError) throw Error(checkError);
    setNotice("HTTP "+(sample.httpStatus||"unreachable")+" · "+(sample.ttfbMs==null?"No timing":sample.ttfbMs+" ms"));
  });

  const runAvailabilityAndSsl = () =>
    runTask("Deep security review", "Reviewing source, response headers and TLS", async () => {
      if (linked) await syncNow.current?.();
      else if (repoInput.trim() && !project.localOnly && !localFileObjs.length) {
        const fresh=await api("github/repo",{repo:repoInput.trim(),ref:activeBranch});
        setCode(fresh);
      } else if (localFileObjs.length) setCode(await fromFolder(localFileObjs));
      if (!project.url) { setNotice("Source review updated."); return; }
      const result = await auditJob("full", { url: project.url, projectId: project.localOnly ? undefined : project.id, includeDeep: false, includeLighthouse: false }, updateStage);
      applyFull(result);
      loadMonitors();
    });

  // Real derived data
  const devNetwork = useMemo(() => toNetworkRows(deep?.network || [], network, hiddenHttpEvidence === page?.observedAt ? null : page, networkScan?.rows || []), [deep, network, page, networkScan, hiddenHttpEvidence]);

  const { summary } = useMemo(() => insights(devNetwork.map(r=>({...r,path:r.url||r.path||"/",ms:r.durationMs})), events, code), [devNetwork, events, code]);
  const audits = useMemo(() => computeAudits(page, network, events), [page, network, events]);
  const findings = useMemo(
    () => buildCentralFindings({ project, page, deep, seo, network:devNetwork, events, code }),
    [project, page, deep, seo, devNetwork, events, code],
  );
  const explorerFiles = useMemo(() => {
    if (treeFiles.length) return treeFiles;
    const set = new Set([...(code.routes || []).map((r) => r.file), ...(code.notes || []).map((n) => n.file), ...(code.imports || []).map((i) => i.from)]);
    return [...set].filter(Boolean).sort().map((p) => ({ path: p, sensitive: false }));
  }, [treeFiles, code]);
  const prevSecurityReport = useMemo(() => {
    const saved = savedReports.find((r) => r?.payload?.security?.checks?.length);
    return saved?.payload?.security || null;
  }, [savedReports]);
  const securitySourceMode = linked
    ? "github"
    : localFileObjs.length
      ? "local"
      : project.url && !code.files
        ? "url-only"
        : code.files
          ? "github"
          : "unknown";
  const securityReport = useMemo(
    () =>
      analyzeSecurityPosture({
        project,
        code,
        treeFiles: explorerFiles,
        page,
        securityHeaders: audits.security,
        sslInfo,
        network: devNetwork,
        events,
        monitors,
        deep,
        importedReports: importedSecReports,
        previousCommitSha: prevSecurityReport?.commitSha || null,
        sourceMode: securitySourceMode,
      }),
    [project, code, explorerFiles, page, audits.security, sslInfo, devNetwork, events, monitors, deep, importedSecReports, prevSecurityReport?.commitSha, securitySourceMode],
  );
  const securityAiSummary = useMemo(
    () => buildSecurityAiContext(securityReport, securityFocus?.id || null),
    [securityReport, securityFocus?.id],
  );
  const knowledge = useMemo(
    () => buildProjectKnowledge({project,page,deep,seo,sslInfo,lighthouse:lhAudit,network:devNetwork,events,code,findings,monitors,content:contentAudit,security:securityAiSummary}),
    [project,page,deep,seo,sslInfo,lhAudit,devNetwork,events,code,findings,monitors,contentAudit,securityAiSummary],
  );
  const categorizedRecs = useMemo(
    () => buildCategorizedRecommendations({ findings, lighthouse: lhAudit }),
    [findings, lhAudit],
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(`wingos_sec_imp_${scope}`, JSON.stringify(importedSecReports.slice(0, 8)));
    } catch {}
  }, [scope, importedSecReports]);

  useEffect(() => {
    if (section !== "security" || !autoSync || !linked) return;
    syncNow.current?.();
  }, [section, autoSync, linked]);

  const refreshSecurityEvidence = useCallback(async () => {
    if (secRefreshing) return;
    setSecRefreshing(true);
    try {
      if (linked) await syncNow.current?.();
      if (project.url && !project.localOnly) {
        const res = await api("analyze/url", { url: project.url }).catch(() => null);
        if (res && Number.isFinite(res.status)) setPage(res);
        const ssl = await api("monitors/ssl", { url: project.url }).catch(() => null);
        if (ssl?.ssl) setSslInfo(ssl.ssl);
      }
      setNotice("Security evidence refreshed.");
    } finally {
      setSecRefreshing(false);
    }
  }, [secRefreshing, linked, project.url, project.localOnly]);

  const saveSecuritySnapshot = useCallback(async () => {
    if (project.localOnly) return;
    runTask("Saving security snapshot", "Persisting Security Analysis summary", async () => {
      const label = `[Security Analysis] ${project.name}${securityReport.commitSha ? ` · ${securityReport.commitSha.slice(0, 7)}` : ""}`;
      const compactSecurity = {
        version: securityReport.version,
        commitSha: securityReport.commitSha,
        analyzedAt: securityReport.analyzedAt,
        sourceMode: securityReport.sourceMode,
        summary: securityReport.summary,
        checks: securityReport.checks.slice(0, 80).map((c) => ({
          id: c.id,
          category: c.category,
          title: c.title,
          status: c.status,
        })),
      };
      const created = await api(`projects/${project.id}/reports`, {
        label,
        summary,
        payload: { network: [], events: [], security: compactSecurity },
      });
      setSavedReports((prev) => [created, ...prev]);
      setNotice("Security Analysis snapshot saved.");
    });
  }, [project.localOnly, project.id, project.name, runTask, securityReport, summary]);

  const overviewStats = useMemo(() => {
    const last = monitors[0];
    const status = page?.status ?? deep?.status ?? last?.httpStatus;
    const fullMs = page?.ms;
    const a11y = deep?.accessibility?.available ? deep.accessibility.violations?.length : null;
    const errCount = deep?.console ? deep.console.filter(e=>e.level==="error").length : events.length ? events.filter(e=>["error","exception","rejection"].includes(e.kind)).length : null;
    const value=(v,missing="Not run")=>v==null?missing:String(v);
    const secCov = securityReport?.summary?.evidenceCoverage;
    const secRev = securityReport?.summary?.reviewCount || 0;
    const tlsHint = sslInfo?.daysRemaining != null
      ? `${sslInfo.daysRemaining}d left${secCov != null ? ` · ${secCov}% sec cov` : ""}`
      : secCov != null
        ? `${secCov}% evidence · ${secRev} to review`
        : "TLS certificate check";
    return [
      {title:"HTTP status",val:status?String(status):"Not run",sub:status?"HTTP response":"Awaiting HTTP check",target:"security",tone:status?status<400?"good":"bad":"neutral"},
      {title:"HTTP total",val:value(fullMs),unit:fullMs!=null?"ms":"",sub:"Response + HTML download",target:"performance",tone:fullMs==null?"neutral":"neutral"},
      {title:"TLS certificate",val:sslInfo?sslInfo.applicable===false?"N/A":sslInfo.error?"Unavailable":sslInfo.valid?"Valid":"Review":"Not run",sub:tlsHint,target:"security",tone:sslInfo?sslInfo.applicable===false?"neutral":sslInfo.valid?"good":"warn":"neutral"},
      {title:"Observed requests",val:devNetwork.length?String(devNetwork.length):"Not run",sub:deep?"Browser + HTTP/API/HAR evidence":"HTTP/API/HAR evidence",target:"devtools",tone:"neutral"},
      {title:"Console errors",val:value(errCount,"Not captured"),sub:deep?"Browser capture":events.length?"Imported/manual log":"Connect the Inspector in DevTools",target:"devtools",tone:errCount==null?"neutral":errCount===0?"good":"bad"},
      {title:"Accessibility issues",val:value(a11y,"Not measured"),sub:deep?.accessibility?.available?"axe-core rules":"Optional axe-core browser audit",target:"devtools",tone:a11y==null?"neutral":a11y===0?"good":"warn"},
    ];
  }, [monitors,page,deep,sslInfo,devNetwork.length,events,securityReport]);

  const openFileInEditor = useCallback(
    async (filePath, lineNum = null) => {
      setSection("source-mindmap");
      setSourceSubTab("editor");
      setFileError("");
      setHighlightLines(lineNum ? [Number(lineNum)] : []);
      setOpenTabs((tabs) => (tabs.includes(filePath) ? tabs : [...tabs.slice(-8), filePath]));
      if (localContents[filePath] != null) {
        const isMedia = /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp|pdf)$/i.test(filePath);
        if (isMedia) {
          setActiveFile({
            path: filePath,
            isMedia: true,
            mediaType: /\.pdf$/i.test(filePath) ? "pdf" : "image",
            dataUrl: localContents[filePath],
            content: "",
          });
        } else {
          setActiveFile({ path: filePath, content: localContents[filePath] });
        }
        return;
      }
      const localFile=localFileObjs.find(f=>(f.webkitRelativePath||f.name).replace(/^[^/]+\//,"")===filePath);
      if(localFile){
        const isMedia = /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp|pdf)$/i.test(filePath);
        if (isMedia && localFile.size <= 5_000_000 && !/\.env|\.pem|\.key/i.test(filePath)) {
          setActiveFile({
            path: filePath,
            isMedia: true,
            mediaType: /\.pdf$/i.test(filePath) ? "pdf" : "image",
            dataUrl: URL.createObjectURL(localFile),
            size: localFile.size,
            content: "",
          });
          return;
        }
        if(localFile.size>120000 || /\.env|\.pem|\.key/i.test(filePath)){setFileError("Sensitive or oversized file. Preview unavailable.");return}
        try{setActiveFile({path:filePath,content:await localFile.text()})}catch{setFileError("Unable to read local file.")}
        return;
      }
      const slug = repoInput.trim() || project.repo;
      if (!slug) { setFileError("Connect a GitHub repo or scan a local folder first."); return; }
      setFileBusy(true);
      try { setActiveFile(await api("github/file", { repo: slug, path: filePath, ref: code.repo===slug && code.commit ? code.commit : activeBranch })); }
      catch (e) { setFileError(e.message); }
      finally { setFileBusy(false); }
    },
    [localContents, localFileObjs, repoInput, project.repo, activeBranch, code.repo, code.commit],
  );

  async function handleFolderScan(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    runTask("Scanning local folder", "Reading local source files", async () => {
      const scanned = await fromFolder(files);
      setCode(scanned);
      setLocalFileObjs(files);
      const contents = {};
      for (const f of files.slice(0, 80)) {
        const rel = (f.webkitRelativePath || f.name).replace(/^[^/]+\//, "");
        if (/(\.env|\.pem|\.key|node_modules)/i.test(f.webkitRelativePath || f.name)) continue;
        if (/\.(png|jpe?g|webp|gif|svg|avif|ico|bmp|pdf)$/i.test(f.name) && f.size <= 5_000_000) {
          contents[rel] = URL.createObjectURL(f);
        } else if (f.size < 120000) {
          contents[rel] = await f.text().catch(() => "");
        }
      }
      setLocalContents(contents);
      setTreeFiles(localTree(files));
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
      const created = await api(`projects/${project.id}/reports`, { label, summary:insights(netSource,evSource,code).summary, payload: { network: netSource.slice(-150), events: evSource.slice(-80) } });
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

  const uptimePct = useMemo(() => (monitors.length ? Math.round((monitors.filter((m) => m.available).length / monitors.length) * 1000) / 10 : null), [monitors]);
  const hasAny = Boolean(page || deep || seo || lhAudit || network.length || events.length || code.files);
  const consoleErrBadge = events.filter((c) => c.level === "error" || ["error", "exception", "rejection"].includes(c.kind)).length;
  const filteredReports = savedReports.filter((r) => (reportFilterCat === "All" || r.label.toLowerCase().includes(reportFilterCat.toLowerCase())) && (!reportSearch.trim() || r.label.toLowerCase().includes(reportSearch.trim().toLowerCase())));
  const allRecItems = useMemo(() => (recCat === "All" ? Object.entries(categorizedRecs).flatMap(([cat, items]) => items.map((it) => ({ ...it, bucket: cat }))) : (categorizedRecs[recCat] || []).map((it) => ({ ...it, bucket: recCat }))), [categorizedRecs, recCat]);

  const cmdActions = [
    ...(project.url ? [{ id: "full", label: "Run website analysis", icon: Gauge, run: runFullAudit }] : []),
    ...(project.url ? [{ id: "inspect", label: "Open DevTools", icon: TerminalSquare, run: () => setSection("devtools") }] : []),
    { id: "wing-ai", label: "Open Wing AI Repair Assistant", icon: WingAiIcon, run: () => {setAiDetails({});setWingAiOpen(true)} },
    { id: "pdf", label: "Export PDF Report", icon: FileDown, run: exportPdf },
  ];

  function swipeDismiss(dismiss) {
    return {
      onTouchStart: e => { toastStart.current = e.touches[0].clientX; },
      onTouchEnd: e => {
        if (toastStart.current !== null && Math.abs(e.changedTouches[0].clientX - toastStart.current) > 72) dismiss("");
        toastStart.current = null;
      }
    };
  }
  useEffect(() => {
    if (wingAiOpen && linked && autoSync) syncNow.current?.();
  }, [wingAiOpen, linked, autoSync]);
  const renderReview = (details = {}) => (
    <QuickReview onOpen={() => {setAiDetails(details);setWingAiOpen(true)}}/>
  );

  return (
    <main className={"wsShell flatWorkspace " + (section==="api-testing"?"labShell ":"")+ (sidebarOpen ? "" : "is-collapsed")}>
      <header className="workHeader">
        <button type="button" className="icon" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle sidebar">
          {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>
        <a className="brand" href="/" aria-label="WingOS home"><span className="wing"/></a>
        <div className="crumb row gap" style={{ minWidth: 0 }}>
          <ChevronRight size={13} className="dim" />
          <Box size={13} className="orange" />
          <strong style={{ whiteSpace: "nowrap", fontSize: 13 }}>{project.name}</strong>
          <span className={"envBadge " + (project.envType || "local")}>{project.envType || "local"}</span>
          {/^https?:\/\//i.test(project.url||"") && <a className="icon" href={project.url} title="Open website in browser" aria-label="Open website in browser" target="_blank" rel="noopener noreferrer"><Globe size={14}/></a>}
          <button className="icon" title="Project information" aria-expanded={showInfo} onClick={()=>setShowInfo(!showInfo)}><Info size={14}/></button>
          {showInfo && (
            <div className="auditPanel projectPopup basicDetails" role="dialog" aria-label="Project details">
              <div className="row spread gap">
                <strong>{project.name}</strong>
                <span className={"envBadge " + (project.envType || "local")}>{project.envType || "local"}</span>
              </div>
              <div className="projectPopupGrid seoEvidenceGrid">
                <div><span>URL</span><small>{project.url || "None attached"}</small></div>
                <div><span>Repository</span><small>{project.repo || "None linked"}</small></div>
                <div><span>Files</span><small>{explorerFiles.length}</small></div>
                <div><span>Routes</span><small>{(code.routes || []).length}</small></div>
                <div><span>Packages</span><small>{(code.packages || []).length}</small></div>
                <div><span>Reports</span><small>{savedReports.length}</small></div>
              </div>
              <div className="row gap wrap">
                <button type="button" className="btn small secondary" onClick={() => { setShowInfo(false); setSection("source-mindmap"); }}>Open Source</button>
                <button type="button" className="btn small secondary" onClick={() => setShowInfo(false)}>Close</button>
              </div>
            </div>
          )}
        </div>
        {section==="api-testing"&&<div id="labHeader"/>}
        <div className="row gap push">
          {linked ? (
            <GithubCommitPill
              repo={project.repo}
              refName={activeBranch}
              commitSha={code?.repo === project.repo ? code?.commit : ""}
              compact
              className="wideOnly"
            >
              <button
                type="button"
                className="ghSyncBtn"
                disabled={syncing}
                onClick={() => syncNow.current?.()}
                aria-label="Sync repository"
                title={syncError || "Refresh files and routes now"}
              >
                <RefreshCw size={11} className={syncing ? "spin" : ""} />
              </button>
              <span
                className={`ghSyncText ${syncError ? "is-err" : ""}`}
                title={syncError || (syncTime ? `Last synced ${new Date(syncTime).toLocaleString()}` : "")}
              >
                {syncing
                  ? "Syncing…"
                  : syncError
                    ? "Sync failed"
                    : syncTime
                      ? `Synced ${new Date(syncTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                      : "Not synced"}
              </span>
              <button
                type="button"
                className={`ghAutoBtn ${autoSync ? "is-on" : ""}`}
                aria-pressed={autoSync}
                title="Auto-check GitHub every 2 minutes while tab is visible"
                onClick={() => {
                  try {
                    localStorage.setItem("auto:" + scope, autoSync ? "off" : "on");
                  } catch {}
                  setAutoSync((v) => !v);
                }}
              >
                Auto {autoSync ? "on" : "off"}
              </button>
            </GithubCommitPill>
          ) : (
            <GithubCommitPill compact className="wideOnly" />
          )}
          <button type="button" className="cmdTrigger" onClick={() => setCmdOpen(true)} aria-label="Command palette">
            <Command size={13} /><kbd>⌘K</kbd>
          </button>
          <button type="button" className="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" className="icon" onClick={onExit} title="All projects" aria-label="Back to projects">
            <ArrowLeft size={15} />
          </button>
          <a href="/profile" className="profileLink" title="Open profile & account details" aria-label="Account profile">
            {user?.image ? <img src={user.image} alt="" className="avatar" /> : <span className="avatarFallback">{(user?.name || "U")[0].toUpperCase()}</span>}
            <span className="wideOnly">{user?.name}</span>
          </a>
        </div>
      </header>

      <div className="wsBody">
        <SlidingNavRail
          items={PROJECT_SECTIONS.map((item) => ({
            ...item,
            badge: item.id === "devtools" && inspecting ? inspection?.knowledge?.browser?.errors || 0 : 0,
          }))}
          activeId={section}
          onSelect={id=>{setSection(id);if(id==="overview"){loadReports();loadMonitors();if(project.url&&!busy)runFullAudit();if(linked)syncNow.current?.()}}}
          ariaLabel="Workspace sections"
        />

        <section className="wsContent flow">
          {error && !busy && (
            <div {...swipeDismiss(setError)} role="alert" className="wingToast auditWarning">
              <AlertCircle size={18}/><span>{error}</span>
              <button type="button" className="toastClose" aria-label="Dismiss error" onClick={()=>setError("")}>×</button>
            </div>
          )}
          {busy && (
            <div role="status" className="wingToast auditSuccess is-loading">
              <Loader2 size={15} className="spin" />
              <strong>{lifecycle.status}</strong>
              <span className="dim">{lifecycle.stage || busy}</span>
              <button type="button" className="btn small secondary" onClick={cancelTask} style={{ marginLeft: 6 }}>
                Cancel
              </button>
            </div>
          )}
          {notice && !error && !busy && (
            <div
              {...swipeDismiss(setNotice)}
              role="status"
              className={"wingToast " + (lifecycle.status === "FAILED" ? "auditWarning" : "auditSuccess")}
            >
              {lifecycle.status === "FAILED" ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
              <span title={notice}>{notice}</span>
              <button type="button" className="toastClose" aria-label="Dismiss status" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}

          {section!=="api-testing" && section!=="overview" && section!=="devtools" && section!=="performance" && section!=="traffic-testing" && section!=="security" && <div className="auditPageGuide">{{ "api-testing":"Send real API requests and inspect response status, body and latency.", "monitoring-sdk":"View recorded checks and connect authorized runtime telemetry. Automatic checks run while this page is open.", "source-mindmap":"Inspect repository files, declared packages and static routes.", reports:"Export saved evidence and measured findings."}[section]}</div>}
          {section==="project-settings"&&<ProjectSettings {...{project,code,branches}} branch={activeBranch} changeBranch={value=>{setActiveBranch(value);setTreeFiles([]);setCode(emptyCode);setActiveFile(null);setOpenTabs([])}} auto={autoSync} toggle={()=>{localStorage.setItem("auto:"+scope,autoSync?"off":"on");setAutoSync(!autoSync)}}/>}
          {/* 1. OVERVIEW */}
          {section === "overview" && (
            <div className="flow wsBlocksApart">
              <div className="flatBar overviewActions">
                <h1>Overview</h1>
                <div className="row gap wrap">
                  <button className="btn small" disabled={!!busy || !project.url} onClick={runFullAudit}
                    title={project.url ? undefined : "Attach a website URL first"}>
                    <Gauge size={16}/>{busy ? "Analyzing…" : "Run website analysis"}
                  </button>
                  {busy && (
                    <button type="button" className="btn small secondary" onClick={cancelTask}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              {error && !busy && (
                <div role="alert" className="saInlineAlert">
                  <AlertCircle size={15} />
                  <span>Root problem: {error}</span>
                </div>
              )}
              <AuditMetrics page={page} seo={seo} ssl={sslInfo} deep={deep} lhAudit={lhAudit} monitors={monitors} checkStates={checkStates} stats={overviewStats} onSelect={setSection}/>
              {devNetwork.length > 0 && <div className="twoColCharts">
                <ChartCard
                  title={
                    <span className="chartTitleWithInfo">
                      HTTP Status Distribution
                      <MetricInfo label="HTTP Status Distribution">
                        Groups all captured HTTP requests by response class: 2xx = Success, 3xx = Redirect, 4xx = Client error (missing/auth), 5xx = Server error, 0 = Blocked/CORS/Unreadable.
                      </MetricInfo>
                    </span>
                  }
                  unit="requests"
                  source="Observed HTTP / API / HAR / browser"
                  period="Current evidence"
                >
                  <StatusBars rows={devNetwork}/></ChartCard>
                {devNetwork.some(r=>Number.isFinite(r.transferSize))&&<ChartCard
                  title={
                    <span className="chartTitleWithInfo">
                      Measured Transfer Size
                      <MetricInfo label="Measured Transfer Size">
                        Shows total downloaded KB broken down by resource type (JS, CSS, images, media, fonts) from measured network transfers only.
                      </MetricInfo>
                    </span>
                  }
                  unit="KB"
                  source="Captured transfers only"
                  period="Current evidence"
                >
                  <ResourceSizeChart requests={devNetwork.filter(r=>typeof r.transferSize==="number")}/>
                </ChartCard>}
              </div>}
              <TechnologyInventory page={page} code={code}/><Inventory {...{project,code}} files={explorerFiles} onOpen={openFileInEditor}/>
              {deep && <div className="wingDetails">Captured {new Date(deep.observedAt).toLocaleString()} · {deep.dom?.totalNodes} DOM nodes · {deep.images?.total} images · {deep.links?.total} links
                <p>HTTP status groups show which requests succeeded or failed. Transfer size shows which resource types consumed bandwidth.</p></div>}
              <section className="auditPanel flow">
                <div className="auditPanelHead wrap gap">
                  <div>
                    <h3>Issues &amp; improvements ({allRecItems.length})</h3>
                    <p>Grouped by severity and evidence source across performance, SEO, security, and accessibility.</p>
                  </div>
                  <div className="row gap">
                    <button type="button" className="btn small" onClick={exportPdf} disabled={!hasAny}>
                      <FileDown size={13} /> Export PDF
                    </button>
                    <button type="button" className="btn small secondary" onClick={() => setSection("reports")}>
                      Saved reports
                    </button>
                  </div>
                </div>

                {/* Aligned 4-col severity breakdown strip */}
                <div className="ovSeverityGrid">
                  {[
                    { key: "critical", label: "Critical", tint: "red" },
                    { key: "high", label: "High priority", tint: "copper" },
                    { key: "medium", label: "Medium", tint: "amber" },
                    { key: "low", label: "Low / info", tint: "blue" },
                  ].map(({ key, label, tint }) => {
                    const count = allRecItems.filter((it) => {
                      const s = String(it.severity || "low").toLowerCase();
                      return key === "low" ? s === "low" || s === "info" : s === key;
                    }).length;
                    return (
                      <button type="button" aria-pressed={severity===key} onClick={()=>filterSeverity(severity===key?"":key)} key={key} className={`tbCard tint-${tint} techMiniStat`}>
                        <div className="tbCardTop">
                          <AlertTriangle size={15} className="tbIcon" />
                          <span className="tbBadge">{key}</span>
                        </div>
                        <div className="tbMetric">{count}</div>
                        <div className="tbLabel">{label}</div>
                      </button>
                    );
                  })}
                </div>

                {allRecItems.length === 0 ? (
                  <p className="auditEmpty">
                    No issues measured yet. Click <strong>Run website analysis</strong> to inspect this site.
                  </p>
                ) : (
                  <>
                    <div className="findingCardList">
                      {(severity ? allRecItems.filter(it=>String(it.severity||"low").toLowerCase().replace(/^info$/,"low")===severity) : showAllFindings ? allRecItems : allRecItems.slice(0, 8)).map((it) => (
                        <article key={it.id} className={`findingCard sev-${String(it.severity || "low").toLowerCase()}`}>
                          <div className="findingCardHead">
                            <div className="row gap wrap">
                              <span className={"sevTag " + it.severity}>{it.severity}</span>
                              <span className="tbBadge">{it.bucket}</span>
                              <strong>{it.title}</strong>
                            </div>
                            {it.docUrl && (
                              <a href={it.docUrl} target="_blank" rel="noreferrer" className="textLink mono" style={{ fontSize: 11 }}>
                                Docs <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                          {it.resource && <p className="findingEvidence mono">{it.resource}</p>}
                          {it.evidence && <p className="findingDesc">{it.evidence}</p>}
                          {it.fix && (
                            <div className="findingFix">
                              <span>Suggested fix</span>
                              <p>{it.fix}</p>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                    {allRecItems.length > 8 && (
                      <div className="techExpandRow">
                        <button
                          type="button"
                          className="btn small secondary"
                          onClick={() => setShowAllFindings((v) => !v)}
                        >
                          {showAllFindings
                            ? "Show compact list"
                            : `Show all ${allRecItems.length} findings (+${allRecItems.length - 8})`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>

              {activity.length > 0 && (
                <details className="auditPanel timelineCard">
                  <summary className="timelineSummary">
                    <span className="row gap">
                      <Clock3 size={16} className="orange" />
                      <strong>Recent activity · this session</strong>
                    </span>
                    <span className="tbBadge">{activity.length} events</span>
                  </summary>
                  <div className="timelineList">
                    {activity.map((a, i) => (
                      <div key={i} className="timelineRow">
                        <span
                          className="timelineDot"
                          data-tone={/fail|error|exceeded|unavailable/i.test(a.text) ? "bad" : /ready|completed/i.test(a.text) ? "good" : "neutral"}
                        />
                        <span className="mono dim timelineTime">{new Date(a.at).toLocaleTimeString()}</span>
                        <span className="timelineText">{a.text}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}

          {inspecting && <DevToolsPage key={scope} project={project} code={code}
            onCapture={shareCapture} recorded={toNetworkRows([],network)}
            onImportHar={()=>harRef.current?.click()} onClear={()=>{setDeep(null);setNetwork([]);setNetworkScan(null);setHiddenHttpEvidence(page?.observedAt);setInspection(null)}} onInspection={setInspection} onSource={openFileInEditor} />}


          {/* 3. API TESTING */}
          {section === "api-testing" && (
            <ApiTestingWorkspace renderReview={renderReview}
              projectUrl={project.url}
              projectId={scope} legacyId={!project.localOnly&&user?.id?project.id:undefined}
              coverage={code.available ? (code.files+" of "+code.available+" files scanned"+(code.truncated?" · partial":"")) : ""}
              files={explorerFiles} routes={code.routes||[]} traffic={devNetwork}
              readFile={async ({path,size,sensitive})=>{
                if(sensitive||size>150000)throw Error("Sensitive or oversized file. Preview unavailable.");
                const file=localFileObjs.find(f=>(f.webkitRelativePath||f.name).replace(/^[^/]+\//,"")===path);
                if(file)return file.text();
                if(localContents[path]!=null)return localContents[path];
                const result=await api("github/file",{repo:repoInput||project.repo,path,ref:code.repo===(repoInput||project.repo)&&code.commit?code.commit:activeBranch});
                return result.content;
              }}
              onRecordNetwork={(r) => setNetwork((n) => [...n, {...requestRow(r),mimeType:r.mimeType,bytes:r.bytes,source:"API Testing"}].slice(-500))}
            />
          )}

          {section === "performance" && (() => {
            const imgRows = devNetwork.filter((r) => /^image\//i.test(r.mimeType || "") || /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp)(\?.*)?$/i.test(r.url || ""));
            const repoImgCount = explorerFiles.filter((f) => /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp)$/i.test(f.path || "")).length;
            const repoPdfCount = explorerFiles.filter((f) => /\.pdf$/i.test(f.path || "")).length;
            const imgBytes = imgRows.reduce((n, r) => n + (Number(r.transferSize ?? r.bytes) || 0), 0);
            return (
              <div className="flow">
                {(seo||lhAudit)&&<SeoPrompt key={knowledge.revision} project={project} knowledge={knowledge} audit={auditContext(lhAudit,{id:"seo"},linked?code.commit:null,syncError)}/> }
                <MetricsLab audit={lhAudit} currentCommit={linked ? code.commit : null} syncError={syncError} device={device} setDevice={setDevice}
                  disabled={!!busy || !project.url} busy={!!busy} runAnalysis={runMetrics} onCancel={cancelTask} error={error}
                  page={page} seo={seo} security={audits.security} ssl={sslInfo}
                  onAskAi={(focus) => {
                    setSeoFocus(focus);
                    setWingAiOpen(true);
                  }} />
                <section className="auditPanel flow">
                  <div className="auditPanelHead wrap gap">
                    <div>
                      <h3>Image &amp; Media Asset Summary</h3>
                      <p>Counts and transfer details only. Open <strong>DevTools</strong> to inspect media and routes.</p>
                    </div>
                    <button type="button" className="btn small secondary" onClick={() => setSection("devtools")}>
                      <MonitorSmartphone size={14} /> Open DevTools
                    </button>
                  </div>
                  <div className="seoContentKpis">
                    <div className="tbCard tint-blue labOvCard">
                      <div className="tbLabel">Live image requests</div>
                      <div className="tbMetric">{imgRows.length}</div>
                    </div>
                    <div className="tbCard tint-copper labOvCard">
                      <div className="tbLabel">Measured image bytes</div>
                      <div className="tbMetric">{imgBytes ? `${(imgBytes / 1024).toFixed(1)} KB` : "—"}</div>
                    </div>
                    <div className="tbCard tint-violet labOvCard">
                      <div className="tbLabel">Repo image files</div>
                      <div className="tbMetric">{repoImgCount}</div>
                    </div>
                    <div className="tbCard tint-amber labOvCard">
                      <div className="tbLabel">Repo PDF files</div>
                      <div className="tbMetric">{repoPdfCount}</div>
                    </div>
                  </div>
                </section>
              </div>
            );
          })()}

          {/* 5. SECURITY */}

          {section === "security" && (() => {
            const secChecks = audits.security?.checks || [];
            const secPass = secChecks.filter((c) => c.pass).length;
            const secReview = secChecks.filter((c) => !c.pass);
            const secFindings = findings.filter((f) => f.category === "Security");
            const headerHelp = {
              csp: "Restricts where scripts, styles, and resources can load to reduce XSS risk.",
              hsts: "Instructs browsers to enforce HTTPS on future visits.",
              xfo: "Prevents framing attacks (clickjacking) via frame-ancestors or X-Frame-Options.",
              xcto: "Forces browsers to respect declared MIME types using nosniff.",
              ref: "Controls how much referrer URL information leaks on navigation.",
              perm: "Restricts access to sensitive browser/device APIs.",
              powered: "Avoids unnecessarily exposing backend framework signatures.",
              cors: "Controls which cross-origin websites may read HTTP responses.",
              transport: "Encrypts traffic in transit using HTTPS / TLS.",
            };
            const secTicks = secChecks.length
              ? secChecks.map((c) => (c.pass ? "up" : "down"))
              : Array(12).fill("idle");
            return (
              <div className="flow">
                <div className="flatBar overviewActions">
                  <h1>Security</h1>
                  {(project.url || code.files || repoInput) && (
                    <div className="row gap">
                      <button type="button" className="btn small" disabled={Boolean(busy)} onClick={runAvailabilityAndSsl}>
                        <Lock size={14} /> {busy ? "Scanning…" : "Deep Scan"}
                      </button>
                      {busy && (
                        <button type="button" className="btn small secondary" onClick={cancelTask}>
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <EditorialStatStrip
                  items={[
                    {
                      id: "sec-hdr",
                      value: audits.security ? String(audits.security.score) : "—",
                      unit: audits.security ? "%" : "",
                      title: "Header checklist",
                      subtitle: secChecks.length ? `${secPass}/${secChecks.length} checks passed` : "Not checked yet",
                      chart: (
                        <MiniDotMatrix
                          filled={audits.security ? Math.round((audits.security.score / 100) * 24) : 0}
                          total={24}
                        />
                      ),
                    },
                    {
                      id: "sec-tls",
                      value: sslInfo
                        ? sslInfo.applicable === false
                          ? "N/A"
                          : sslInfo.valid
                            ? String(sslInfo.daysRemaining ?? "OK")
                            : "ERR"
                        : "—",
                      unit: sslInfo?.valid && sslInfo?.daysRemaining != null ? "d" : "",
                      title: "TLS certificate",
                      subtitle: sslInfo
                        ? sslInfo.applicable === false
                          ? "HTTP target (no TLS)"
                          : sslInfo.valid
                            ? "Valid certificate remaining"
                            : "Invalid or unreachable"
                        : "Awaiting TLS probe",
                      chart: <MiniUptimeStrip ticks={secTicks} />,
                    },
                    {
                      id: "sec-proto",
                      value: sslInfo?.protocol || "—",
                      unit: "",
                      title: "Connection protocol",
                      subtitle: "Negotiated transport cipher",
                      chart: <Lock size={19} className={sslInfo?.protocol ? "green" : "dim"} />,
                    },
                    {
                      id: "sec-find",
                      value: String(secFindings.length),
                      unit: "",
                      title: "Security findings",
                      subtitle: secReview.length ? `${secReview.length} header(s) to review` : "No header gaps flagged",
                      chart: <MiniHistogram values={secFindings.length ? secFindings.map((_, i) => i + 1) : []} />,
                    },
                  ]}
                />

                <TintedBentoGrid
                  cards={[
                    {
                      id: "sc-pass",
                      tint: "green",
                      icon: CheckCircle2,
                      badge: "Passed",
                      value: secChecks.length ? secPass : "—",
                      label: "Passing headers",
                      hint: secChecks.length ? `Out of ${secChecks.length} configured checks` : "Run Deep Security to inspect",
                    },
                    {
                      id: "sc-rev",
                      tint: secReview.length ? "amber" : "green",
                      icon: AlertTriangle,
                      badge: secReview.length ? "Review" : "Clean",
                      value: secChecks.length ? secReview.length : "—",
                      label: "Headers to review",
                      hint: secReview.length ? "Missing or permissive directives" : "No missing headers detected",
                    },
                    {
                      id: "sc-tls",
                      tint: sslInfo?.valid ? "blue" : sslInfo?.error ? "red" : "violet",
                      icon: ShieldCheck,
                      badge: sslInfo?.valid ? "Valid" : sslInfo?.applicable === false ? "HTTP" : "Check",
                      value: sslInfo?.valid ? "HTTPS" : sslInfo?.applicable === false ? "HTTP" : "—",
                      label: "Transport security",
                      hint: sslInfo?.protocol || "Run analysis to verify TLS",
                    },
                    {
                      id: "sc-cov",
                      tint: "violet",
                      icon: ShieldCheck,
                      badge: securityReport.summary.evidenceCoverage != null ? "Measured" : "Pending",
                      value: securityReport.summary.evidenceCoverage != null ? `${securityReport.summary.evidenceCoverage}%` : "—",
                      label: "Evidence coverage",
                      hint: `${securityReport.summary.verifiedApplicable}/${securityReport.summary.applicable} applicable checks`,
                    },
                  ]}
                  feature={{
                    tint: audits.security?.score >= 80 ? "green" : audits.security ? "amber" : "blue",
                    icon: ShieldCheck,
                    eyebrow: "Checklist ratio",
                    value: audits.security ? `${audits.security.score}%` : "—",
                    label: "HTTP Header Coverage",
                    description: "Share of configured response header checks passed. Not a penetration test or full security certification.",
                    actions: (
                      <div style={{ width: "100%", marginTop: 4 }}>
                        <HalfGaugeTicks
                          percent={audits.security ? audits.security.score : null}
                          label="Header checks"
                          sublabel={secChecks.length ? `${secPass}/${secChecks.length} passed` : "Not run yet"}
                          warnColor="#f59e0b"
                        />
                      </div>
                    ),
                  }}
                />

                <section className="auditPanel flow">
                  <div className="auditPanelHead">
                    <div>
                      <h3>
                        HTTP Security Headers{" "}
                        <MetricInfo label="Header checklist">
                          Share of configured HTTP header checks passed. This is not an overall security score.
                        </MetricInfo>
                      </h3>
                      <p>Each response header check paired with measured evidence and plain-English guidance.</p>
                    </div>
                    <Globe size={19} />
                  </div>
                  {audits.security ? (
                    <div className="secHeaderGrid">
                      {secChecks.map((c) => (
                        <div key={c.id} className={`tbCard tint-${c.pass ? "green" : "amber"} secHeaderCard`}>
                          <div className="tbCardTop">
                            <span className="row gap" style={{ gap: 7 }}>
                              {c.pass ? <CheckCircle2 size={16} className="green" /> : <AlertCircle size={16} className="orange" />}
                              <strong style={{ fontSize: 13 }}>{c.label}</strong>
                            </span>
                            <span className="tbBadge">{c.pass ? "Pass" : "Review"}</span>
                          </div>
                          <div className="mono dim" style={{ fontSize: 11.5, overflowWrap: "anywhere" }}>{c.detail}</div>
                          {headerHelp[c.id] && <p className="secHeaderDesc">{headerHelp[c.id]}</p>}
                          <a
                            className="textLink mono"
                            style={{ fontSize: 11, marginTop: "auto" }}
                            target="_blank"
                            rel="noreferrer"
                            href={"https://developer.mozilla.org/en-US/search?q=" + encodeURIComponent(c.label)}
                          >
                            MDN Docs <ExternalLink size={10} />
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="auditEmpty">Run website analysis or Deep Security to inspect live response headers.</p>
                  )}
                </section>

                <Inventory {...{project,code}} files={explorerFiles} onOpen={openFileInEditor}/>
                <SecurityAnalysis
                  report={securityReport}
                  previousReport={prevSecurityReport}
                  importedReports={importedSecReports}
                  onImportReport={(rep) => {
                    setImportedSecReports((prev) => [rep, ...prev.filter((x) => x.kind !== rep.kind || rep.kind === "test-report")].slice(0, 8));
                    setNotice(`Imported ${rep.label}.`);
                  }}
                  onClearImports={() => setImportedSecReports([])}
                  onRefresh={refreshSecurityEvidence}
                  refreshing={secRefreshing}
                  onOpenFile={openFileInEditor}
                  readSourceFile={async ({ path }) => {
                    const file = localFileObjs.find((f) => (f.webkitRelativePath || f.name).replace(/^[^/]+\//, "") === path);
                    if (file) return file.text();
                    if (localContents[path] != null) return localContents[path];
                    const result = await api("github/file", { repo: repoInput || project.repo, path, ref: code.repo === (repoInput || project.repo) && code.commit ? code.commit : activeBranch });
                    return result.content;
                  }}
                  onSaveSnapshot={saveSecuritySnapshot}
                  canSaveSnapshot={!project.localOnly && !busy}
                  onSelectCategory={(cat) => setSecurityFocus(cat ? { id: cat.id, title: cat.title, status: cat.status, highlight: cat.highlight, verificationSteps: cat.verificationSteps || [] } : null)}
                />
              </div>
            );
          })()}

          {/* 6. TRAFFIC TESTING */}
          {section === "traffic-testing" && <section className="flatEmpty"><h1>404 · Coming soon</h1><p>Traffic testing is paused.</p></section>}

          {/* 7. MONITORING SDK */}
          {section === "monitoring-sdk" && (
            <div className="flow">
              <div className="flatBar">
                <div>
                  <h1>Monitoring SDK <MetricInfo label="Monitoring SDK">Send live heartbeats and runtime errors from your backend or frontend using your project key. Public uptime checks run independently via Check Now.</MetricInfo></h1>
                  <p className="dim" style={{ fontSize: 12.5 }}>Connect your app in 3 steps to stream real uptime, latency, and runtime error signals.</p>
                </div>
                <div className="row gap wrap">
                  <button className="btn small secondary" onClick={()=>setSection("source-mindmap")}>View source map</button>
                  <select value={monitorIntervalSec} onChange={(e) => setMonitorIntervalSec(Number(e.target.value))} style={{ width: 150, padding: "4px 8px", fontSize: 12 }} aria-label="Auto check interval">
                    <option value={0}>Manual checks</option>
                    <option value={30}>30 sec · tab visible</option>
                    <option value={60}>1 min · tab visible</option>
                    <option value={300}>5 min · tab visible</option>
                  </select>
                  {!project.localOnly && project.url && (
                    <button type="button" className="btn small" disabled={Boolean(busy)} onClick={checkNow}>
                      <RefreshCw size={13} /> Check Now
                    </button>
                  )}
                </div>
              </div>
              <div className="sdkGuideStrip">
                <div className="sdkGuideCard">
                  <span className="sdkStepNum">1</span>
                  <div>
                    <strong>Check Now (No SDK needed)</strong>
                    <p>Pings your public URL to measure HTTP status &amp; TTFB latency right away.</p>
                  </div>
                </div>
                <div className="sdkGuideCard">
                  <span className="sdkStepNum">2</span>
                  <div>
                    <strong>Generate Project Key</strong>
                    <p>Create an isolated <code>X-WingOS-Key</code> and paste the setup prompt into your app.</p>
                  </div>
                </div>
                <div className="sdkGuideCard">
                  <span className="sdkStepNum">3</span>
                  <div>
                    <strong>Live Heartbeats &amp; Errors</strong>
                    <p>Your app sends heartbeats &amp; error events to <code>/api/ingest/*</code> automatically.</p>
                  </div>
                </div>
              </div>
              <div className="statStrip mono sdkStatStrip">
                <div><small>Uptime Ratio</small><strong className={uptimePct != null && uptimePct >= 95 ? "green" : ""}>{uptimePct != null ? `${uptimePct}%` : "—"}</strong></div>
                <div><small>Last HTTP</small><strong>{monitors[0]?.httpStatus ?? "—"}</strong></div>
                <div><small>Last Latency</small><strong>{monitors[0]?.ttfbMs != null ? `${monitors[0].ttfbMs} ms` : "—"}</strong></div>
                <div><small>Failed Checks</small><strong className={monitors.filter((m) => !m.available).length ? "orange" : ""}>{monitors.filter((m) => !m.available).length}</strong></div>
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
                  <p className="dim" style={{ fontSize: 12.5 }}>Indexed JS/TS modules and read-only source viewer</p>
                </div>
                <div className="modeToggle">
                  <button type="button" className={sourceSubTab === "mindmap" ? "active" : ""} onClick={() => setSourceSubTab("mindmap")}>Mindmap ({explorerFiles.length})</button>
                  <button type="button" className={sourceSubTab === "editor" ? "active" : ""} onClick={() => setSourceSubTab("editor")}>View code</button>
                </div>
              </div>

              <div className="flatBar">
                <div className="row gap">
                  <button type="button" className="btn small secondary" onClick={() => folderRef.current?.click()}><FolderCode size={13} /> Local Folder</button>
                </div>
              </div>

              <TechnologyInventory page={page} code={code}/>
              {sourceSubTab === "mindmap" ? (
                <RepoMindmap key={code.commit||knowledge.revision} {...{project,linked,code}} onOpenFile={openFileInEditor} />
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
                <button type="button" className="btn small" disabled={!hasAny || Boolean(busy) || project.localOnly} onClick={saveSnapshot} title="Save report" aria-label="Save report">
                  <Save size={15} />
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
          {section !== "api-testing" && renderReview()}
        </section>
      </div>

      <input hidden type="file" accept=".har,.json" ref={harRef} onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        runTask("Importing HAR", "Parsing HAR entries", async () => {
          if(f.size>20*1024*1024) throw Error("HAR exceeds 20 MB. Export a smaller capture.");
          const parsed = readReport(await f.text());
          setNetwork((n) => [...n, ...parsed.network.map((x) => ({ ...x, source: parsed.source }))].slice(-500));
          setEvents((ev) => [...ev, ...parsed.events].slice(-300));
          setSection("overview");
          logCapture("Imported HAR · "+parsed.network.length+" requests");
          setNotice(`Imported ${parsed.network.length} request records.`);
        });
      }} />
      <input hidden type="file" multiple webkitdirectory="" ref={folderRef} onChange={handleFolderScan} />

      {wingAiOpen && (
        <WingAiDrawer
          open
          onClose={() => {
            setWingAiOpen(false);
            setSeoFocus(null);
          }}
          project={project} scope={scope} section={section}
          label={PROJECT_SECTIONS.find(item=>item.id===section)?.label || section}
          audit={section === "performance" ? auditContext(lhAudit, seoFocus, linked ? code.commit : null, syncError) : null}
          details={seoFocus ? { ...aiDetails, seoFocus } : securityFocus ? { ...aiDetails, securityFocus } : aiDetails} findings={inspecting ? inspection?.findings || [] : findings} knowledge={inspecting ? inspection?.knowledge ? {...knowledge,...Object.fromEntries(Object.entries(inspection.knowledge).filter(([,v])=>v!=null))} : knowledge : knowledge}
          refreshStatus={refreshStatus} autoSync={autoSync} onToggleSync={()=>setAutoSync(prev=>{try{localStorage.setItem("auto:"+scope,prev?"off":"on")}catch{}return !prev})}
          activeFile={activeFile} highlightLines={highlightLines}
          syncError={syncError} syncing={syncing} repoCode={code} linked={linked}
          onOpenSource={(path,line)=>{setWingAiOpen(false);openFileInEditor(path,line)}}
          onOpenCodeInEditor={(snippet, lang) => {
            const extMap = { javascript: "js", js: "js", jsx: "jsx", typescript: "ts", ts: "ts", tsx: "tsx", css: "css", json: "json", html: "html", python: "py", sql: "sql", bash: "sh", sh: "sh" };
            const ext = extMap[String(lang || "").toLowerCase()] || "txt";
            const scratchPath = `wing-ai-snippet.${ext}`;
            setWingAiOpen(false);
            setSection("source-mindmap");
            setSourceSubTab("editor");
            setHighlightLines([]);
            setOpenTabs((tabs) => (tabs.includes(scratchPath) ? tabs : [...tabs.slice(-8), scratchPath]));
            setActiveFile({ path: scratchPath, content: String(snippet || "") });
            setNotice(`Opened snippet in CodeMirror (${scratchPath})`);
          }}
        />
      )}
      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} modules={PROJECT_SECTIONS.map((s) => ({ id: s.id, title: s.label, icon: s.icon }))} actions={cmdActions} onSelectModule={setSection} />
    </main>
  );
}
