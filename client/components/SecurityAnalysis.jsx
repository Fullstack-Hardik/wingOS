"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  MonitorSmartphone,
  Globe,
  FileCode2,
  Waypoints,
  UserCheck,
  Package,
  KeyRound,
  Code2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  HelpCircle,
  MinusCircle,
  RefreshCw,
  Upload,
  Copy,
  Check,
  ExternalLink,
  GitCompare,
  Save,
  Trash2,
  ShieldCheck,
  Search,
  Sparkles,
  Wrench,
  Layers,
  History,
  FolderTree,
} from "lucide-react";
import MetricInfo from "./MetricInfo";
import SecurityAiPanel from "./SecurityAiPanel";
import {
  compareSecurityReports,
  parseImportedSecurityReport,
} from "../lib/security-analysis.mjs";
import {
  ANALYSIS_STAGES,
  buildSecurityDashboard,
} from "../lib/security-dashboard.mjs";

const SecurityCharts = dynamic(() => import("./SecurityCharts"), {
  ssr: false,
  loading: () => <div className="auditPanel dim mono" style={{ fontSize: 12 }}>Loading security visualizations…</div>,
});

const ICON_MAP = {
  MonitorSmartphone,
  Globe,
  FileCode2,
  Waypoints,
  UserCheck,
  Package,
  KeyRound,
  Code2,
};

const SAFE_LINE_MASK_RE = /\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|private.?key)\b|-----BEGIN|['"`][A-Za-z0-9+/=_-]{28,}['"`]/i;

function StatusIcon({ status, size = 13 }) {
  if (status === "Passed" || status === "Verified") return <CheckCircle2 size={size} className="saTone-green" aria-hidden="true" />;
  if (status === "Confirmed Vulnerability" || status === "Execution Error") return <AlertCircle size={size} className="saTone-red" aria-hidden="true" />;
  if (status === "Potential Risk" || status === "Needs Improvement" || status === "Incomplete") return <AlertTriangle size={size} className="saTone-orange" aria-hidden="true" />;
  if (status === "Unavailable") return <HelpCircle size={size} className="saTone-violet" aria-hidden="true" />;
  if (status === "Not Applicable") return <MinusCircle size={size} className="saTone-grey" aria-hidden="true" />;
  return <Info size={size} className="saTone-blue" aria-hidden="true" />;
}

function SevBadge({ severity }) {
  const s = severity || "Unassigned";
  const label = s === "Unassigned" ? "Unchecked" : s === "Informational" ? "Info" : s;
  const cls = s === "Critical" ? "sev-crit" : s === "High" ? "sev-high" : s === "Medium" ? "sev-med" : s === "Low" ? "sev-low" : s === "Informational" ? "sev-info" : "sev-none";
  return <span className={`scSevPill ${cls}`}>{label}</span>;
}

function fmtShortTime(ts) {
  if (!ts) return "Not yet";
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Not yet";
  }
}

function flowTone(status) {
  if (status === "Verified") return { tint: "green", label: "Protected" };
  if (status === "Incomplete") return { tint: "amber", label: "Needs fix" };
  return { tint: "violet", label: "Not checked" };
}

export default function SecurityAnalysis({
  report,
  previousReport = null,
  savedSecurityHistory = [],
  importedReports = [],
  onImportReport,
  onClearImports,
  onRefresh,
  refreshing = false,
  onOpenFile,
  readSourceFile,
  onSaveSnapshot,
  canSaveSnapshot = false,
  onSelectCategory,
  onOpenWingAi,
}) {
  const dashboard = useMemo(() => buildSecurityDashboard(report), [report]);
  const comparison = useMemo(
    () => compareSecurityReports(previousReport, report),
    [previousReport, report],
  );

  const [activeFilter, setActiveFilter] = useState({ category: "all", status: "all", severity: "all", actionable: false });
  const [query, setQuery] = useState("");
  const [expandedFindingIds, setExpandedFindingIds] = useState({});
  const [activeCategoryDetail, setActiveCategoryDetail] = useState(null);
  const [copiedId, setCopiedId] = useState("");
  const [importError, setImportError] = useState("");
  const [codePreview, setCodePreview] = useState(null);
  const [aiPanel, setAiPanel] = useState({ finding: null, mode: "review" });
  const fileInputRef = useRef(null);

  function applyChartFilter(partial = {}) {
    setActiveFilter({
      category: partial.category || "all",
      status: partial.status || "all",
      severity: partial.severity || "all",
      actionable: Boolean(partial.actionable),
    });
    if (partial.category && partial.category !== "all") {
      const cat = dashboard.categories.find((c) => c.id === partial.category);
      if (cat) onSelectCategory?.({ id: cat.id, title: cat.title, status: cat.status });
    }
    requestAnimationFrame(() => {
      document.getElementById("sec-findings")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function resetFilters() {
    setActiveFilter({ category: "all", status: "all", severity: "all", actionable: false });
    setQuery("");
  }

  const hasActiveFilter =
    activeFilter.category !== "all" ||
    activeFilter.status !== "all" ||
    activeFilter.severity !== "all" ||
    activeFilter.actionable ||
    query.trim().length > 0;

  const filteredFindings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dashboard.findings.filter((f) => {
      if (activeFilter.category !== "all" && f.category !== activeFilter.category) return false;
      if (activeFilter.status !== "all" && f.status !== activeFilter.status) return false;
      if (activeFilter.severity !== "all" && f.severity !== activeFilter.severity) return false;
      if (activeFilter.actionable && !f.isActionable) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.categoryTitle.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.affectedResource.toLowerCase().includes(q)
      );
    });
  }, [dashboard.findings, activeFilter, query]);

  const activeCategoryObj = useMemo(
    () => dashboard.categories.find((c) => c.id === activeCategoryDetail) || null,
    [dashboard.categories, activeCategoryDetail],
  );

  function toggleEvidence(id) {
    setExpandedFindingIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function previewFile(filePath, lineNum = null) {
    if (!filePath) return;
    if (!readSourceFile) {
      onOpenFile?.(filePath, lineNum);
      return;
    }
    setCodePreview({ path: filePath, highlightLine: lineNum ? Number(lineNum) : null, lines: [], loading: true, error: "" });
    try {
      const content = await readSourceFile({ path: filePath, size: 1000, sensitive: false });
      const rawLines = String(content || "").split(/\r?\n/);
      const target = lineNum ? Number(lineNum) : 1;
      const start = Math.max(1, target - 8);
      const end = Math.min(rawLines.length, start + 28);
      const lines = rawLines.slice(start - 1, end).map((text, idx) => ({
        num: start + idx,
        text: SAFE_LINE_MASK_RE.test(text) ? "[redacted sensitive line]" : text.slice(0, 220),
        hit: Boolean(lineNum && start + idx === Number(lineNum)),
      }));
      setCodePreview({ path: filePath, highlightLine: lineNum ? Number(lineNum) : null, lines, loading: false, error: "" });
    } catch {
      setCodePreview({ path: filePath, highlightLine: lineNum ? Number(lineNum) : null, lines: [], loading: false, error: "Could not preview this file. Open it in the editor instead." });
    }
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError("");
    if (file.size > 2_000_000) {
      setImportError("Report file exceeds 2 MB. Please upload a summary JSON report.");
      return;
    }
    try {
      const parsed = parseImportedSecurityReport(await file.text());
      onImportReport?.(parsed);
    } catch (err) {
      setImportError(err?.message || "Could not parse uploaded JSON report.");
    }
  }

  async function copyText(id, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1600);
    } catch {}
  }

  function formatFindingCopy(f) {
    const lines = [
      `${f.title} (${f.status})`,
      `Severity: ${f.severity} · Confidence: ${f.confidence}`,
      `Category: ${f.categoryTitle}`,
      `Resource: ${f.affectedResource}`,
      `Observed: ${f.observed}`,
      `Why it matters: ${f.whyItMatters}`,
      `Impact: ${f.impact}`,
    ];
    if (f.remediation.length) {
      lines.push("Recommended solution:", ...f.remediation.map((r) => `- ${r}`));
    }
    return lines.join("\n");
  }

  const { counts, coverage } = dashboard;
  const runtimePkgs = useMemo(() => dashboard.dependencyBreakdown.items.filter((p) => !p.dev), [dashboard.dependencyBreakdown.items]);
  const devPkgs = useMemo(() => dashboard.dependencyBreakdown.items.filter((p) => p.dev), [dashboard.dependencyBreakdown.items]);

  return (
    <section className="flow wsBlocksApart saSection" id="security-analysis">
      {/* 1. Security Overview Header & Run Analysis */}
      <div className="auditPanel">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>
              Security Dashboard{" "}
              <MetricInfo label="Security Dashboard">
                Result-oriented security overview built from your live site responses, HTTPS/TLS health, connected source code, and any uploaded test reports. Untested checks are never shown as passed.
              </MetricInfo>
            </h3>
            <p className="mono" style={{ fontSize: 11.5 }}>
              {dashboard.commitSha ? `commit ${dashboard.commitSha.slice(0, 7)}` : dashboard.sourceMode === "local" ? "local snapshot" : "no repo linked"}
              {dashboard.sourceCoverage ? ` · ${dashboard.sourceCoverage.filesRead}${dashboard.sourceCoverage.filesEligible != null ? `/${dashboard.sourceCoverage.filesEligible}` : ""} files scanned` : ""}
              {dashboard.analyzedAt ? ` · last analyzed ${fmtShortTime(dashboard.analyzedAt)}` : ""}
            </p>
          </div>
          <div className="row gap wrap">
            <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={handleFileSelect} />
            <button type="button" className="btn small secondary" onClick={() => fileInputRef.current?.click()} title="Upload dependency audit or security test summary JSON">
              <Upload size={13} /> Import Report
            </button>
            {canSaveSnapshot && (
              <button type="button" className="btn small secondary" onClick={onSaveSnapshot} title="Save a snapshot to track improvement history">
                <Save size={13} /> Save Snapshot
              </button>
            )}
            {onRefresh && (
              <button type="button" className="btn small" disabled={refreshing} onClick={onRefresh}>
                <RefreshCw size={13} className={refreshing ? "spin" : ""} /> {refreshing ? "Analyzing…" : "Run Analysis"}
              </button>
            )}
          </div>
        </div>

        {refreshing && (
          <div className="saLiveStages" role="status" aria-label="Security analysis progress">
            {ANALYSIS_STAGES.map((st, idx) => (
              <span key={st.id} className={`saStageChip ${idx < 2 ? "is-done" : idx === 2 ? "is-running" : ""}`}>
                <span className="saStageDot" />
                <span>{st.label}</span>
              </span>
            ))}
          </div>
        )}

        {importError && (
          <div role="alert" className="saInlineAlert" style={{ marginTop: 10 }}>
            <AlertCircle size={14} />
            <span>{importError}</span>
            <button type="button" onClick={() => setImportError("")} aria-label="Dismiss error">×</button>
          </div>
        )}

        {importedReports.length > 0 && (
          <div className="saImportsBar" style={{ marginTop: 10 }}>
            <span className="dim" style={{ fontSize: 11.5 }}>Uploaded reports:</span>
            {importedReports.map((r, i) => (
              <span key={`${r.kind}-${i}`} className="saImportChip">
                <CheckCircle2 size={11} />
                <span>{r.label}</span>
                {r.commitSha && <small className="mono">{r.commitSha.slice(0, 7)}</small>}
              </span>
            ))}
            {onClearImports && (
              <button type="button" className="saClearBtn" onClick={onClearImports}>
                <Trash2 size={11} /> Clear
              </button>
            )}
          </div>
        )}

        {/* Compact Colorful KPI Strip (click any metric to filter findings!) */}
        <div className="sdKpiGrid">
          <button type="button" className="tbCard tint-red sdKpiCard is-clickable" onClick={() => applyChartFilter({ severity: "Critical", actionable: true })}>
            <span className="sdKpiLabel">Critical</span>
            <strong className="sdKpiVal">{counts.critical}</strong>
            <small className="dim">Confirmed urgent</small>
          </button>
          <button type="button" className="tbCard tint-copper sdKpiCard is-clickable" onClick={() => applyChartFilter({ severity: "High", actionable: true })}>
            <span className="sdKpiLabel">High</span>
            <strong className="sdKpiVal">{counts.high}</strong>
            <small className="dim">High-risk issues</small>
          </button>
          <button type="button" className="tbCard tint-amber sdKpiCard is-clickable" onClick={() => applyChartFilter({ severity: "Medium", actionable: true })}>
            <span className="sdKpiLabel">Medium</span>
            <strong className="sdKpiVal">{counts.medium}</strong>
            <small className="dim">Hardening / risks</small>
          </button>
          <button type="button" className="tbCard tint-blue sdKpiCard is-clickable" onClick={() => applyChartFilter({ severity: "Low", actionable: true })}>
            <span className="sdKpiLabel">Low</span>
            <strong className="sdKpiVal">{counts.low}</strong>
            <small className="dim">Minor fixes</small>
          </button>
          <button type="button" className="tbCard tint-green sdKpiCard is-clickable" onClick={() => applyChartFilter({ status: "Passed" })}>
            <span className="sdKpiLabel">Passed</span>
            <strong className="sdKpiVal">{counts.passed}</strong>
            <small className="dim">Verified safe</small>
          </button>
          <button type="button" className="tbCard tint-violet sdKpiCard is-clickable" onClick={() => applyChartFilter({ status: "Unavailable" })}>
            <span className="sdKpiLabel">Pending</span>
            <strong className="sdKpiVal">{counts.notTested + counts.unavailable}</strong>
            <small className="dim">Not measured yet</small>
          </button>
        </div>
      </div>

      {/* 2. Security Score & Interactive Risk Charts */}
      <SecurityCharts
        dashboard={dashboard}
        savedSecurityHistory={savedSecurityHistory}
        onFilter={applyChartFilter}
      />

      {/* 3. Security Coverage Progress Bars */}
      <section className="auditPanel flow">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>
              Security Coverage ({coverage.pct}%){" "}
              <MetricInfo label="Security Coverage">
                Shows how many applicable checks have real verified results in each security category ({coverage.measured}/{coverage.applicable} total). Click any row to jump directly to its findings.
              </MetricInfo>
            </h3>
            <p>Measured progress across all 8 security categories.</p>
          </div>
          <span className="mono dim" style={{ fontSize: 11.5 }}>{coverage.measured}/{coverage.applicable} checked</span>
        </div>
        <div className="sdCovGrid">
          {dashboard.categories.map((cat) => (
            <button key={cat.id} type="button" className="sdCovRow" onClick={() => applyChartFilter({ category: cat.id })}>
              <div className="row spread gap">
                <span className="sdCovName"><strong>{cat.letter}.</strong> {cat.title}</span>
                <span className="mono dim" style={{ fontSize: 11 }}>{cat.coveragePct}% ({cat.counts.measured}/{cat.counts.applicable})</span>
              </div>
              <div className="sdCovTrack">
                <i
                  style={{
                    width: `${Math.max(cat.coveragePct, cat.counts.measured ? 4 : 0)}%`,
                    background:
                      cat.status === "Confirmed Vulnerability" ? "#f43f5e"
                        : cat.status === "Passed" ? "#22c55e"
                          : cat.status === "Needs Improvement" || cat.status === "Potential Risk" ? "#f59e0b"
                            : "#8b5cf6",
                  }}
                />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Priority Vulnerabilities */}
      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>
              Priority Vulnerabilities ({dashboard.priorityFindings.length}){" "}
              <MetricInfo label="Priority Vulnerabilities">
                Lists confirmed vulnerabilities and high-impact risks only. Missing response headers and untested areas stay separated below so you can fix real risks first.
              </MetricInfo>
            </h3>
            <p>Highest-impact verified findings requiring immediate review.</p>
          </div>
          <ShieldCheck size={18} className={dashboard.priorityFindings.length ? "saTone-red" : "saTone-green"} />
        </div>
        {dashboard.priorityFindings.length === 0 ? (
          <p className="auditEmpty">No confirmed or high-severity vulnerabilities detected in current measured evidence.</p>
        ) : (
          <div className="saCheckGrid">
            {dashboard.priorityFindings.map((f) => (
              <article key={f.id} className="tbCard tint-red saCheckCard">
                <div className="tbCardTop">
                  <strong style={{ fontSize: 13.5 }}>{f.title}</strong>
                  <SevBadge severity={f.severity} />
                </div>
                <div className="scMetaRow">
                  <span className={`saStatusBadge saTone-${f.statusMeta.tone}`}>
                    <StatusIcon status={f.status} size={11} /> {f.status}
                  </span>
                  <span className="tbBadge">Confidence: {f.confidence}</span>
                </div>
                <p style={{ fontSize: 12, margin: 0 }}>{f.summary}</p>
                <div className="saCheckFoot">
                  <span className="mono dim" style={{ fontSize: 11 }}>{f.affectedResource}</span>
                  <div className="row gap" style={{ gap: 6 }}>
                    <button type="button" className="saCopyChip" onClick={() => setAiPanel({ finding: f, mode: "review" })}>
                      <Sparkles size={11} /> AI Review
                    </button>
                    <button type="button" className="saCopyChip" onClick={() => setAiPanel({ finding: f, mode: "fix" })}>
                      <Wrench size={11} /> Fix
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 5. 8 Colorful Expandable Security Category Cards (A–H) */}
      <div className="flow" style={{ gap: 10 }}>
        <div className="row spread wrap gap">
          <h3 style={{ margin: 0, fontSize: 15 }}>Security Categories (A–H)</h3>
          <span className="dim" style={{ fontSize: 12 }}>Select any card to inspect its checks, files, packages, or API routes.</span>
        </div>
        <div className="sdCatGrid">
          {dashboard.categories.map((cat) => {
            const Icon = ICON_MAP[cat.icon] || FileCode2;
            const isOpen = activeCategoryDetail === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={`tbCard tint-${cat.tint} saOverviewCard is-clickable ${isOpen ? "is-open" : ""}`}
                aria-expanded={isOpen}
                onClick={() => {
                  const next = isOpen ? null : cat.id;
                  setActiveCategoryDetail(next);
                  setActiveFilter((prev) => ({ ...prev, category: next || "all" }));
                  onSelectCategory?.(next ? { id: cat.id, title: cat.title, status: cat.status } : null);
                }}
              >
                <div className="tbCardTop">
                  <span className="row gap" style={{ gap: 7 }}>
                    <Icon size={18} className="tbIcon" />
                    <span className="mono dim" style={{ fontSize: 11 }}>{cat.letter}</span>
                  </span>
                  <span className={`saStatusBadge saTone-${cat.statusMeta.tone}`}>
                    <StatusIcon status={cat.status} size={11} /> {cat.status === "Confirmed Vulnerability" ? "Critical" : cat.status === "Needs Improvement" ? "Improve" : cat.status}
                  </span>
                </div>
                <div className="tbMetric" style={{ fontSize: 15.5 }}>{cat.title}</div>
                <div className="tbHint" style={{ fontSize: 11.5 }}>{cat.description}</div>
                <div className="saCardFoot">
                  <span className="mono">
                    {cat.counts.passed} pass · {cat.counts.issues} fix · {cat.counts.notTested + cat.counts.unavailable} pending
                  </span>
                  <span className="saFootAction">{isOpen ? "Hide" : "Open"} {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Contextual Category Drawer (shows Source Structure, Packages, or API Routes when relevant) */}
        {activeCategoryObj && (activeCategoryObj.id === "source-code" || activeCategoryObj.id === "dependencies" || activeCategoryObj.id === "api-security") && (
          <div className="saSubBento">
            {activeCategoryObj.id === "source-code" && (
              <>
                <div className="row spread wrap gap">
                  <h5><FolderTree size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />Indexed Project Structure ({dashboard.codeStructure.reduce((a, g) => a + g.count, 0)} files)</h5>
                  <span className="mono dim" style={{ fontSize: 11 }}>Click a file to preview masked snippet</span>
                </div>
                {dashboard.codeStructure.length === 0 ? (
                  <p className="auditEmpty">Connect a GitHub repository or upload a folder to browse scanned source files.</p>
                ) : (
                  <div className="saStructGrid">
                    {dashboard.codeStructure.map((grp) => (
                      <div key={grp.group} className="saStructGroup">
                        <div className="row spread"><strong>{grp.group}</strong><span className="tbBadge">{grp.count}</span></div>
                        <div className="saStructFiles">
                          {grp.files.slice(0, 6).map((fp) => (
                            <button key={fp} type="button" className="saSourceChip mono" onClick={() => previewFile(fp, 1)}>{fp}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeCategoryObj.id === "dependencies" && (
              <>
                <h5>Target Project Dependencies ({dashboard.dependencyBreakdown.total})</h5>
                <p className="dim" style={{ fontSize: 11.5 }}>
                  {dashboard.dependencyBreakdown.runtime} runtime · {dashboard.dependencyBreakdown.dev} dev · {dashboard.dependencyBreakdown.imported} imported in scanned code · Lockfiles: {dashboard.dependencyBreakdown.lockfiles.length ? dashboard.dependencyBreakdown.lockfiles.join(", ") : "none observed"}
                </p>
                {runtimePkgs.length > 0 && (
                  <div className="techChipGrid">
                    {runtimePkgs.slice(0, 24).map((p, i) => (
                      <div key={`rt-${p.name}-${i}`} className="techPkgChip is-prod">
                        <span className="techPkgName">{p.name}</span>
                        {p.version && <span className="techPkgVer mono">{p.version}</span>}
                        {p.imported && <em className="techPkgTag">used</em>}
                      </div>
                    ))}
                  </div>
                )}
                {devPkgs.length > 0 && (
                  <div className="techChipGrid">
                    {devPkgs.slice(0, 18).map((p, i) => (
                      <div key={`dv-${p.name}-${i}`} className="techPkgChip is-dev">
                        <span className="techPkgName">{p.name}</span>
                        {p.version && <span className="techPkgVer mono">{p.version}</span>}
                        <em className="techPkgTag">dev</em>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeCategoryObj.id === "api-security" && (
              <>
                <h5>Endpoint Protection Summary ({dashboard.apiInventory.length})</h5>
                {dashboard.apiInventory.length === 0 ? (
                  <p className="auditEmpty">No API routes scanned yet. Connect your repo or test endpoints in API Testing.</p>
                ) : (
                  <div className="saApiGrid">
                    {dashboard.apiInventory.slice(0, 18).map((ep, i) => (
                      <div key={`${ep.method}-${ep.path}-${i}`} className="saApiRow">
                        <div className="saApiTop">
                          <div className="row gap" style={{ gap: 7, minWidth: 0 }}>
                            <span className="saMethodPill mono">{ep.method}</span>
                            <strong className="mono saApiPath">{ep.path}</strong>
                          </div>
                          <span className={`saPosturePill ${ep.posture === "Needs review" ? "is-warn" : ep.posture === "Guarded (static)" ? "is-good" : "is-muted"}`}>{ep.posture}</span>
                        </div>
                        <p className="saApiWhy">{ep.why}</p>
                        <div className="saApiFoot">
                          <div className="saGuardPills mono">
                            {ep.guards ? (
                              <>
                                <span className={ep.guards.auth ? "is-on" : ""}>Auth: {ep.guards.auth ? "found" : "check"}</span>
                                <span className={ep.guards.validation ? "is-on" : ""}>Input: {ep.guards.validation ? "found" : "check"}</span>
                                <span className={ep.guards.rateLimit ? "is-on" : ""}>Rate: {ep.guards.rateLimit ? "found" : "check"}</span>
                              </>
                            ) : (<span>Runtime only</span>)}
                            {ep.lastStatus && <span className="is-on">HTTP {ep.lastStatus}</span>}
                          </div>
                          <div className="row gap" style={{ gap: 6 }}>
                            <button type="button" className="saCopyChip" onClick={() => copyText(`api-${i}`, `${ep.method} ${ep.path} — ${ep.posture}\n${ep.why}`)}>
                              {copiedId === `api-${i}` ? <Check size={10} className="saTone-green" /> : <Copy size={10} />}
                              {copiedId === `api-${i}` ? "Copied" : "Copy"}
                            </button>
                            {ep.file && <button type="button" className="textLink mono" style={{ fontSize: 11 }} onClick={() => previewFile(ep.file, ep.line)}>Code</button>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Inline Masked Code Preview */}
        {codePreview && (
          <div className="saCodePreview">
            <div className="row spread wrap gap">
              <div className="row gap" style={{ gap: 7 }}>
                <FileCode2 size={14} />
                <strong className="mono" style={{ fontSize: 12 }}>{codePreview.path}</strong>
                {codePreview.highlightLine && <span className="tbBadge">Line {codePreview.highlightLine}</span>}
              </div>
              <div className="row gap">
                {codePreview.lines?.length > 0 && (
                  <button type="button" className="btn small secondary" onClick={() => copyText("code-preview", codePreview.lines.map((l) => l.text).join("\n"))}>
                    {copiedId === "code-preview" ? <Check size={12} className="saTone-green" /> : <Copy size={12} />}
                    {copiedId === "code-preview" ? "Copied!" : "Copy Code"}
                  </button>
                )}
                <button type="button" className="btn small secondary" onClick={() => onOpenFile?.(codePreview.path, codePreview.highlightLine)}>Open in Editor</button>
                <button type="button" className="btn small secondary" onClick={() => setCodePreview(null)}>Close</button>
              </div>
            </div>
            {codePreview.loading ? (
              <p className="dim mono" style={{ fontSize: 12 }}>Loading snippet…</p>
            ) : codePreview.error ? (
              <p className="dim" style={{ fontSize: 12 }}>{codePreview.error}</p>
            ) : (
              <pre className="saCodePre mono">
                {codePreview.lines.map((l) => (
                  <div key={l.num} className={`saCodeLine ${l.hit ? "is-hit" : ""}`}>
                    <span className="saLineNo">{l.num}</span>
                    <span>{l.text || " "}</span>
                  </div>
                ))}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* 6. Detailed Findings & Evidence */}
      <section className="auditPanel flow" id="sec-findings">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>Detailed Findings &amp; Evidence ({filteredFindings.length}/{dashboard.findings.length})</h3>
            <p>Consistent evidence-backed result cards. Click View Evidence, AI Review, or Generate Fix on any item.</p>
          </div>
          <div className="row gap wrap">
            <div className="techSearch">
              <Search size={13} className="dim" />
              <input
                type="search"
                placeholder="Search findings…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search security findings"
              />
            </div>
            {hasActiveFilter && (
              <button type="button" className="btn small secondary" onClick={resetFilters}>Clear filters</button>
            )}
          </div>
        </div>

        <div className="sdFilterRow">
          <select value={activeFilter.category} onChange={(e) => setActiveFilter((p) => ({ ...p, category: e.target.value }))} aria-label="Filter by category">
            <option value="all">All categories</option>
            {dashboard.categories.map((c) => <option key={c.id} value={c.id}>{c.letter}. {c.title}</option>)}
          </select>
          <select value={activeFilter.status} onChange={(e) => setActiveFilter((p) => ({ ...p, status: e.target.value }))} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="Confirmed Vulnerability">Confirmed Vulnerability</option>
            <option value="Potential Risk">Potential Risk</option>
            <option value="Needs Improvement">Needs Improvement</option>
            <option value="Passed">Passed</option>
            <option value="Not Tested">Not Tested</option>
            <option value="Unavailable">Unavailable</option>
            <option value="Execution Error">Execution Error</option>
            <option value="Not Applicable">Not Applicable</option>
          </select>
          <select value={activeFilter.severity} onChange={(e) => setActiveFilter((p) => ({ ...p, severity: e.target.value, actionable: e.target.value !== "all" }))} aria-label="Filter by severity">
            <option value="all">All severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
            <option value="Informational">Informational</option>
          </select>
        </div>

        {filteredFindings.length === 0 ? (
          <p className="auditEmpty">No security findings match the current filter.</p>
        ) : (
          <div className="saCheckGrid">
            {filteredFindings.map((f) => {
              const showEv = Boolean(expandedFindingIds[f.id]);
              return (
                <article key={f.id} className={`tbCard tint-${f.tint} sdFindingCard`}>
                  <div className="tbCardTop" style={{ alignItems: "flex-start" }}>
                    <div style={{ minWidth: 0 }}>
                      <span className="mono dim" style={{ fontSize: 10.5 }}>{f.categoryLetter}. {f.categoryTitle}</span>
                      <strong style={{ fontSize: 14, display: "block", marginTop: 2 }}>{f.title}</strong>
                    </div>
                    <SevBadge severity={f.severity} />
                  </div>

                  <div className="scMetaRow">
                    <span className={`saStatusBadge saTone-${f.statusMeta.tone}`}>
                      <StatusIcon status={f.status} size={11} /> {f.status}
                    </span>
                    <span className="tbBadge">Confidence: {f.confidence}</span>
                    <span className="tbBadge">{f.sourceTag}</span>
                  </div>

                  <div className="sdField">
                    <strong>Observed result:</strong>
                    <span>{f.summary}</span>
                  </div>
                  <div className="sdField">
                    <strong>Affected resource:</strong>
                    <span className="mono" style={{ fontSize: 11.5 }}>{f.affectedResource}</span>
                  </div>

                  {showEv && (
                    <div className="scExpandedBody">
                      <div><strong>Why it matters:</strong> <span>{f.whyItMatters}</span></div>
                      <div><strong>Potential impact:</strong> <span>{f.impact}</span></div>
                      {f.expected && <div><strong>Expected protection:</strong> <span>{f.expected}</span></div>}
                      {f.evidence.length > 0 && (
                        <div>
                          <strong>Evidence:</strong>
                          <ul className="saEvList">{f.evidence.map((ev, i) => <li key={i}>{ev}</li>)}</ul>
                        </div>
                      )}
                      {f.remediation.length > 0 && (
                        <div className="scFixBox">
                          <strong>Recommended solution:</strong>
                          <ul>{f.remediation.map((r, i) => <li key={i}>{r}</li>)}</ul>
                        </div>
                      )}
                      {f.references.length > 0 && (
                        <div className="row gap wrap" style={{ gap: 10 }}>
                          {f.references.map((doc) => (
                            <a key={doc.id} href={doc.url} target="_blank" rel="noopener noreferrer" className="textLink" style={{ fontSize: 11 }}>
                              {doc.title} <ExternalLink size={10} />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="sdActionBar">
                    <button type="button" className="saCopyChip" onClick={() => toggleEvidence(f.id)}>
                      {showEv ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                      {showEv ? "Hide Evidence" : "View Evidence"}
                    </button>
                    <button type="button" className="saCopyChip" onClick={() => setAiPanel({ finding: f, mode: "review" })}>
                      <Sparkles size={11} /> AI Review
                    </button>
                    <button type="button" className="saCopyChip" onClick={() => setAiPanel({ finding: f, mode: "fix" })}>
                      <Wrench size={11} /> Generate Fix
                    </button>
                    <button type="button" className="saCopyChip" onClick={() => copyText(f.id, formatFindingCopy(f))}>
                      {copiedId === f.id ? <Check size={11} className="saTone-green" /> : <Copy size={11} />}
                      {copiedId === f.id ? "Copied" : "Copy"}
                    </button>
                    {f.fileRef && (
                      <button type="button" className="textLink mono" style={{ fontSize: 11, marginLeft: "auto" }} onClick={() => previewFile(f.fileRef.file, f.fileRef.line)}>
                        Preview code
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. AI Security Recommendations */}
      {dashboard.aiRecommendations.length > 0 && (
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>
                AI Security Recommendations ({dashboard.aiRecommendations.length}){" "}
                <MetricInfo label="AI Security Recommendations">
                  Prioritized fixes generated from your real scan findings. Click Review to open the full evidence-backed breakdown and copy-ready fix prompt.
                </MetricInfo>
              </h3>
              <p>Actionable next steps ordered by impact and verification confidence.</p>
            </div>
            <Sparkles size={18} className="saTone-orange" />
          </div>
          <div className="sdRecGrid">
            {dashboard.aiRecommendations.map((f) => (
              <div key={`rec-${f.id}`} className={`tbCard tint-${f.tint} sdRecCard`}>
                <div className="row spread gap">
                  <strong style={{ fontSize: 13 }}>{f.title}</strong>
                  <SevBadge severity={f.severity} />
                </div>
                <p style={{ fontSize: 12, margin: 0, color: "var(--dim)" }}>{f.remediation[0]}</p>
                <div className="row gap" style={{ gap: 8, marginTop: "auto" }}>
                  <button type="button" className="saCopyChip" onClick={() => setAiPanel({ finding: f, mode: "fix" })}>
                    <Sparkles size={11} /> Open Fix Guide
                  </button>
                  <button type="button" className="saCopyChip" onClick={() => copyText(`rec-${f.id}`, formatFindingCopy(f))}>
                    {copiedId === `rec-${f.id}` ? <Check size={11} className="saTone-green" /> : <Copy size={11} />}
                    {copiedId === `rec-${f.id}` ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 8. Request Protection Flow (Plain-English 4x2 step grid) */}
      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>
              Request Protection Flow{" "}
              <MetricInfo label="Request Protection Flow">
                Shows how a single user request passes through 8 protection layers. Green = protected, amber = needs improvement, purple = not checked yet.
              </MetricInfo>
            </h3>
            <p>Easy visual walkthrough of how your app protects an incoming visitor request.</p>
          </div>
          <Layers size={18} className="saTone-blue" />
        </div>
        <div className="scFlowGrid">
          {dashboard.requestFlow.map((node, idx) => {
            const ft = flowTone(node.status);
            return (
              <div key={node.stage} className={`tbCard tint-${ft.tint} scFlowCard`}>
                <div className="scFlowCardTop">
                  <span className="scFlowNum mono">0{idx + 1}</span>
                  <span className={`scFlowPill is-${ft.tint}`}>
                    <StatusIcon status={node.status === "Verified" ? "Passed" : node.status === "Incomplete" ? "Needs Improvement" : "Unavailable"} size={11} />
                    {ft.label}
                  </span>
                </div>
                <strong className="scFlowTitle">{node.stage}</strong>
                <p className="scFlowDetail">{node.detail}</p>
                <span className="scFlowScope mono">{node.scope}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 9. Scan History (Always at the bottom) */}
      <section className="auditPanel flow">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>
              Scan History ({savedSecurityHistory.length}){" "}
              <MetricInfo label="Scan History">
                Real saved snapshots stored for this project. Click Save Snapshot at the top to record progress across updates and power the Historical Trends chart.
              </MetricInfo>
            </h3>
            <p>Previous saved security results and commit comparisons.</p>
          </div>
          <div className="row gap wrap">
            {comparison && (
              <div className="saComparePill mono">
                <GitCompare size={12} className="saTone-orange" />
                <span>vs {comparison.previousCommit ? comparison.previousCommit.slice(0, 7) : "prev"}:</span>
                <span className="saTone-green">+{comparison.resolvedCount} fixed</span>
                <span className={comparison.newFailuresCount ? "saTone-red" : "dim"}>{comparison.newFailuresCount} new</span>
                {comparison.coverageDelta != null && <span>{comparison.coverageDelta >= 0 ? "+" : ""}{comparison.coverageDelta}% cov</span>}
              </div>
            )}
            <History size={18} />
          </div>
        </div>
        {savedSecurityHistory.length === 0 ? (
          <p className="auditEmpty">No saved scans yet. Click <strong>Save Snapshot</strong> above to begin tracking your history.</p>
        ) : (
          <div className="saTableWrap">
            <table className="saTable">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Revision</th>
                  <th>Source</th>
                  <th>Coverage</th>
                  <th>Passed / Failed / Review</th>
                </tr>
              </thead>
              <tbody>
                {savedSecurityHistory.slice(0, 12).map((h, i) => (
                  <tr key={h.id || i}>
                    <td className="mono" style={{ fontSize: 11.5 }}>{fmtShortTime(h.analyzedAt)}</td>
                    <td className="mono" style={{ fontSize: 11.5 }}>{h.commitSha ? h.commitSha.slice(0, 7) : "—"}</td>
                    <td>{h.sourceMode || "—"}</td>
                    <td className="mono">{h.summary?.evidenceCoverage != null ? `${h.summary.evidenceCoverage}%` : "—"}</td>
                    <td className="mono">
                      <span className="saTone-green">{h.summary?.counts?.passed || 0}</span> /{" "}
                      <span className="saTone-red">{h.summary?.counts?.failed || 0}</span> /{" "}
                      <span className="saTone-orange">{h.summary?.counts?.warning || 0}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Contextual AI Review & Fix Side Panel */}
      <SecurityAiPanel
        finding={aiPanel.finding}
        mode={aiPanel.mode}
        projectName={report?.projectName || "Project"}
        commitSha={dashboard.commitSha}
        readSourceFile={readSourceFile}
        onOpenFile={onOpenFile}
        onOpenWingAi={(finding) => {
          setAiPanel({ finding: null, mode: "review" });
          onOpenWingAi?.(finding);
        }}
        onRecheck={onRefresh}
        rechecking={refreshing}
        onClose={() => setAiPanel({ finding: null, mode: "review" })}
      />
    </section>
  );
}
