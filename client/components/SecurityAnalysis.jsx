"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  FileCode2,
  Package,
  KeyRound,
  UserCheck,
  ShieldAlert,
  Filter,
  Globe,
  Database,
  Lock,
  SlidersHorizontal,
  Activity,
  ClipboardCheck,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  HelpCircle,
  MinusCircle,
  Clock3,
  RefreshCw,
  Upload,
  Copy,
  Check,
  ExternalLink,
  GitCompare,
  Save,
  Trash2,
  ShieldCheck,
  FolderTree,
  Search,
  Layers,
  Cpu,
  ArrowRight,
  ListChecks,
  History,
} from "lucide-react";
import MetricInfo from "./MetricInfo";
import { EditorialStatStrip, MiniDotMatrix, SegmentedPills } from "./DashboardBento";
import {
  STATUS_META,
  compareSecurityReports,
  parseImportedSecurityReport,
} from "../lib/security-analysis.mjs";

const SecurityCharts = dynamic(() => import("./SecurityCharts"), {
  ssr: false,
  loading: () => <div className="auditPanel dim mono" style={{ fontSize: 12 }}>Loading security analytics charts…</div>,
});

const ICON_MAP = {
  FileCode2,
  Package,
  KeyRound,
  UserCheck,
  ShieldAlert,
  Filter,
  Globe,
  Database,
  Lock,
  SlidersHorizontal,
  Activity,
  ClipboardCheck,
};

const SAFE_LINE_MASK_RE = /\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|private.?key)\b|-----BEGIN|['"`][A-Za-z0-9+/=_-]{28,}['"`]/i;

function StatusIcon({ status, size = 14 }) {
  switch (status) {
    case "PASSED":
    case "Verified":
      return <CheckCircle2 size={size} className="saTone-green" aria-hidden="true" />;
    case "FAILED":
    case "ERROR":
    case "Failed":
      return <AlertCircle size={size} className="saTone-red" aria-hidden="true" />;
    case "WARNING":
    case "STALE":
    case "Incomplete":
    case "Missing":
    case "Review":
      return <AlertTriangle size={size} className="saTone-orange" aria-hidden="true" />;
    case "INFORMATIONAL":
    case "Declared only":
      return <Info size={size} className="saTone-blue" aria-hidden="true" />;
    case "NOT_APPLICABLE":
    case "Not applicable":
      return <MinusCircle size={size} className="saTone-grey" aria-hidden="true" />;
    default:
      return <HelpCircle size={size} className="saTone-grey" aria-hidden="true" />;
  }
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.UNVERIFIED;
  return (
    <span className={`saStatusBadge saTone-${meta.tone}`}>
      <StatusIcon status={status} size={12} />
      <span>{meta.label}</span>
    </span>
  );
}

function SeverityBadge({ severity }) {
  const s = severity || "Unassigned";
  const cls = s === "Critical" ? "sev-crit" : s === "High" ? "sev-high" : s === "Medium" ? "sev-med" : s === "Low" ? "sev-low" : s === "Informational" ? "sev-info" : "sev-none";
  return <span className={`scSevPill ${cls}`}>{s}</span>;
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
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [expandedCheckId, setExpandedCheckId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [importError, setImportError] = useState("");
  const [codePreview, setCodePreview] = useState(null);
  const [showAllLibs, setShowAllLibs] = useState(false);
  const fileInputRef = useRef(null);

  const comparison = useMemo(
    () => compareSecurityReports(previousReport, report),
    [previousReport, report],
  );

  const categories = report?.categories || [];
  const summary = report?.summary || {
    verifiedPassRate: null,
    evidenceCoverage: null,
    testCoverage: null,
    reviewCount: 0,
    missingCount: 0,
    counts: {},
    verifiedApplicable: 0,
    applicable: 0,
  };
  const apiEndpoints = report?.apiInventory || [];
  const depsInfo = report?.dependencyBreakdown || { total: 0, runtime: 0, dev: 0, imported: 0, lockfiles: [], items: [] };
  const codeStructure = report?.codeStructure || [];
  const timeline = report?.timeline || [];
  const requestFlow = report?.requestFlowPipeline || [];
  const encryption = report?.encryptionBreakdown || { transport: [], application: [] };
  const roadmap = report?.roadmap || { immediate: [], important: [], hardening: [], verification: [], optional: [] };
  const libraries = report?.libraryInventory || [];
  const verifiedFindings = report?.verifiedFindings || [];

  const visibleCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories.filter((c) => {
      if (filter === "review" && !["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status)) return false;
      if (filter === "verified" && !(c.metrics.verifiedApplicable > 0)) return false;
      if (filter === "unverified" && !["UNVERIFIED", "NOT_TESTED"].includes(c.status)) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.shortDesc.toLowerCase().includes(q) ||
        (c.highlight || "").toLowerCase().includes(q) ||
        c.checks.some((k) => k.title.toLowerCase().includes(q))
      );
    });
  }, [categories, filter, query]);

  const expandedCat = useMemo(
    () => categories.find((c) => c.id === expandedId) || null,
    [categories, expandedId],
  );

  function selectCategory(catOrNull) {
    const nextId = catOrNull ? (expandedId === catOrNull.id ? null : catOrNull.id) : null;
    setExpandedId(nextId);
    setExpandedCheckId(null);
    const active = nextId ? categories.find((c) => c.id === nextId) || null : null;
    onSelectCategory?.(active);
  }

  function jumpToCategory(catId, checkId = null) {
    if (!catId) return;
    setFilter("all");
    setQuery("");
    setExpandedId(catId);
    setExpandedCheckId(checkId);
    const active = categories.find((c) => c.id === catId) || null;
    onSelectCategory?.(active);
    requestAnimationFrame(() => {
      document.getElementById(`sa-detail-${catId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  async function previewSourceFile(filePath, lineNum = null) {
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
      const start = Math.max(1, target - 10);
      const end = Math.min(rawLines.length, start + 34);
      const lines = rawLines.slice(start - 1, end).map((text, idx) => ({
        num: start + idx,
        text: SAFE_LINE_MASK_RE.test(text) ? "[redacted sensitive line]" : text.slice(0, 220),
        hit: Boolean(lineNum && start + idx === Number(lineNum)),
      }));
      setCodePreview({ path: filePath, highlightLine: lineNum ? Number(lineNum) : null, lines, loading: false, error: "" });
    } catch (e) {
      setCodePreview({ path: filePath, highlightLine: lineNum ? Number(lineNum) : null, lines: [], loading: false, error: e?.message || "Preview unavailable. Open in CodeMirror 6." });
    }
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError("");
    if (file.size > 2_000_000) {
      setImportError("Report exceeds 2 MB limit. Import a summary JSON file.");
      return;
    }
    try {
      const parsed = parseImportedSecurityReport(await file.text());
      onImportReport?.(parsed);
    } catch (err) {
      setImportError(err?.message || "Could not parse imported report.");
    }
  }

  async function copyText(id, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1400);
    } catch {}
  }

  const runtimePkgs = useMemo(() => depsInfo.items.filter((p) => !p.dev), [depsInfo.items]);
  const devPkgs = useMemo(() => depsInfo.items.filter((p) => p.dev), [depsInfo.items]);
  const shownLibs = showAllLibs ? libraries : libraries.slice(0, 6);
  const executedLibsCount = libraries.filter((l) => l.executionStatus === "Executed").length;

  return (
    <section className="flow wsBlocksApart saSection" id="security-analysis">
      {/* 1. Controls Header */}
      <div className="auditPanel">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>
              Security Intelligence{" "}
              <MetricInfo label="Normalized Security Analysis">
                Single source of truth across 12 domains, API routes, installed analyzer libraries, and historical snapshots. Missing headers are hardening gaps, never fabricated critical vulnerabilities.
              </MetricInfo>
            </h3>
            <p className="mono" style={{ fontSize: 11.5 }}>
              {report?.commitSha
                ? `rev ${report.commitSha.slice(0, 7)}`
                : report?.sourceMode === "local"
                  ? "local snapshot"
                  : "no commit linked"}
              {report?.sourceCoverage
                ? ` · ${report.sourceCoverage.filesRead}${report.sourceCoverage.filesEligible != null ? `/${report.sourceCoverage.filesEligible}` : ""} files${report.sourceCoverage.truncated ? " (partial)" : ""}`
                : ""}
              {` · ${executedLibsCount}/${libraries.length} analyzers executed`}
              {report?.analyzedAt ? ` · ${fmtShortTime(report.analyzedAt)}` : ""}
            </p>
          </div>
          <div className="row gap wrap">
            <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={handleFileSelect} />
            <button type="button" className="btn small secondary" onClick={() => fileInputRef.current?.click()} title="Import npm audit --json or test summary JSON">
              <Upload size={13} /> Import Report
            </button>
            {canSaveSnapshot && (
              <button type="button" className="btn small secondary" onClick={onSaveSnapshot} title="Save snapshot for historical trend & comparison">
                <Save size={13} /> Save Snapshot
              </button>
            )}
            {onRefresh && (
              <button type="button" className="btn small" disabled={refreshing} onClick={onRefresh}>
                <RefreshCw size={13} className={refreshing ? "spin" : ""} /> Refresh
              </button>
            )}
          </div>
        </div>

        {importError && (
          <div role="alert" className="saInlineAlert" style={{ marginTop: 10 }}>
            <AlertCircle size={14} />
            <span>{importError}</span>
            <button type="button" onClick={() => setImportError("")} aria-label="Dismiss import error">×</button>
          </div>
        )}

        {importedReports.length > 0 && (
          <div className="saImportsBar" style={{ marginTop: 10 }}>
            <span className="dim" style={{ fontSize: 11.5 }}>Imported:</span>
            {importedReports.map((r, i) => (
              <span key={`${r.kind}-${i}`} className="saImportChip">
                <ClipboardCheck size={11} />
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
      </div>

      {/* 2. Overview Metrics Strip */}
      <EditorialStatStrip
        items={[
          {
            id: "si-pass",
            value: summary.verifiedPassRate != null ? String(summary.verifiedPassRate) : "—",
            unit: summary.verifiedPassRate != null ? "%" : "",
            title: "Verified pass rate",
            subtitle: summary.verifiedPassRate != null ? `${summary.counts.passed || 0} passed / ${(summary.counts.passed || 0) + (summary.counts.failed || 0)} decided` : "Not measured",
            chart: <MiniDotMatrix filled={summary.verifiedPassRate != null ? Math.round((summary.verifiedPassRate / 100) * 24) : 0} total={24} />,
          },
          {
            id: "si-cov",
            value: summary.evidenceCoverage != null ? String(summary.evidenceCoverage) : "—",
            unit: summary.evidenceCoverage != null ? "%" : "",
            title: "Evidence coverage",
            subtitle: `${summary.verifiedApplicable || 0}/${summary.applicable || 0} applicable checks`,
            chart: <MiniDotMatrix filled={summary.evidenceCoverage != null ? Math.round((summary.evidenceCoverage / 100) * 24) : 0} total={24} />,
          },
          {
            id: "si-vf",
            value: String(verifiedFindings.length),
            unit: "",
            title: "Verified failures",
            subtitle: `${report?.defenseCoverage?.missingControls || 0} hardening gap(s) separate`,
            chart: <AlertCircle size={18} className={verifiedFindings.length ? "saTone-red" : "dim"} />,
          },
          {
            id: "si-apis",
            value: String(apiEndpoints.length),
            unit: "",
            title: "API routes mapped",
            subtitle: `${executedLibsCount}/${libraries.length} analyzers ran`,
            onClick: () => jumpToCategory("api-security"),
            chart: <Globe size={18} className={apiEndpoints.length ? "saTone-blue" : "dim"} />,
          },
        ]}
      />

      {/* 3. Lazy-Loaded Security Charts & Visual Analytics (8 real charts) */}
      <SecurityCharts
        report={report}
        savedSecurityHistory={savedSecurityHistory}
        onSelectCategory={(catId) => jumpToCategory(catId)}
      />

      {/* 4. Verified Security Findings (strictly separated from hardening & unmeasured) */}
      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>Verified Security Findings ({verifiedFindings.length})</h3>
            <p>Confirmed failures &amp; vulnerabilities only — hardening gaps and unverified checks are tracked separately below.</p>
          </div>
          <ShieldCheck size={18} className={verifiedFindings.length ? "saTone-red" : "saTone-green"} />
        </div>
        {verifiedFindings.length === 0 ? (
          <p className="auditEmpty">No confirmed vulnerabilities or failed security tests recorded in the current measured evidence.</p>
        ) : (
          <div className="saCheckGrid">
            {verifiedFindings.map((f) => (
              <article key={f.id} className="tbCard tint-red saCheckCard">
                <div className="tbCardTop">
                  <strong style={{ fontSize: 13 }}>{f.title}</strong>
                  <SeverityBadge severity={f.severityLabel} />
                </div>
                <div className="scMetaRow">
                  <span className="tbBadge">{f.findingType}</span>
                  <span className="tbBadge">{f.verificationStatus}</span>
                  <span className="tbBadge">{f.measurementStatus}</span>
                </div>
                <p style={{ fontSize: 12, margin: 0 }}>{f.whatDetected}</p>
                <div className="saCheckFoot">
                  <span className="mono dim" style={{ fontSize: 11 }}>{f.whereDetected}</span>
                  <button type="button" className="textLink" style={{ fontSize: 11.5 }} onClick={() => jumpToCategory(f.category, f.id)}>
                    Inspect →
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 5. Request Processing Security Flow Timeline + Scan Execution Timeline */}
      <div className="scTwoCol">
        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Request Protection Flow</h3>
              <p>External observations vs internal source evidence</p>
            </div>
            <Layers size={18} />
          </div>
          <div className="scFlowTrack">
            {requestFlow.map((node, idx) => (
              <div key={node.stage} className="scFlowStep">
                <div className="scFlowNode">
                  <StatusIcon status={node.status} size={13} />
                  <div>
                    <strong>{node.stage}</strong>
                    <small>{node.scope} · {node.status}</small>
                    <span>{node.detail}</span>
                  </div>
                </div>
                {idx < requestFlow.length - 1 && <ArrowRight size={13} className="dim scFlowArrow" aria-hidden="true" />}
              </div>
            ))}
          </div>
        </section>

        <section className="auditPanel flow">
          <div className="auditPanelHead">
            <div>
              <h3>Encryption &amp; Transport Split</h3>
              <p>Transport TLS separated from app-level cryptography</p>
            </div>
            <Lock size={18} />
          </div>
          <div className="scEncCols">
            <div>
              <h5 className="scSubHead">Transport Security</h5>
              {encryption.transport.map((row) => (
                <div key={row.label} className="scKvRow">
                  <span><StatusIcon status={row.status} size={12} /> {row.label}</span>
                  <small className="mono">{row.detail}</small>
                </div>
              ))}
            </div>
            <div>
              <h5 className="scSubHead">Application-Level</h5>
              {encryption.application.map((row) => (
                <div key={row.label} className="scKvRow">
                  <span><StatusIcon status={row.status} size={12} /> {row.label}</span>
                  <small className="mono">{row.status}</small>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 6. Analysis Timeline + Comparison */}
      <section className="auditPanel flow">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>Scan Execution Timeline</h3>
            <p>Actual stages completed in this workspace session</p>
          </div>
          {comparison && (
            <div className="row gap wrap mono" style={{ fontSize: 11 }}>
              <GitCompare size={13} className="orange" />
              <span>vs {comparison.previousCommit ? comparison.previousCommit.slice(0, 7) : "prev"}:</span>
              <span className="saTone-green">+{comparison.resolvedCount} resolved</span>
              <span className={comparison.newFailuresCount ? "saTone-red" : "dim"}>{comparison.newFailuresCount} new fail</span>
              {comparison.coverageDelta != null && <span>cov {comparison.coverageDelta >= 0 ? "+" : ""}{comparison.coverageDelta}%</span>}
            </div>
          )}
        </div>
        <div className="timelineList">
          {timeline.map((t) => (
            <div key={t.id} className="timelineRow">
              <span className="timelineDot" data-tone={t.status === "PASSED" ? "good" : ["FAILED", "ERROR"].includes(t.status) ? "bad" : "neutral"} />
              <span className="mono dim timelineTime">{fmtShortTime(t.at)}</span>
              <span className="timelineText"><strong>{t.step}:</strong> {t.detail}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 7. 12 Expandable Security Domain Cards + FilterBar */}
      <div className="row spread gap wrap">
        <SegmentedPills
          ariaLabel="Filter security domains"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            selectCategory(null);
          }}
          options={[
            { value: "all", label: `All (${categories.length})` },
            { value: "review", label: `Review (${categories.filter((c) => ["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status)).length})` },
            { value: "verified", label: `Verified (${categories.filter((c) => c.metrics.verifiedApplicable > 0).length})` },
            { value: "unverified", label: `Unverified (${categories.filter((c) => ["UNVERIFIED", "NOT_TESTED"].includes(c.status)).length})` },
          ]}
        />
        <div className="techSearch">
          <Search size={13} className="dim" />
          <input type="search" placeholder="Filter domains or checks…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter security domains" />
        </div>
      </div>

      <div className="saCardGrid">
        {visibleCategories.map((cat) => {
          const Icon = ICON_MAP[cat.icon] || ShieldAlert;
          const isOpen = expandedId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              className={`tbCard tint-${cat.statusMeta.tint} saOverviewCard ${isOpen ? "is-open" : ""}`}
              aria-expanded={isOpen}
              aria-controls={`sa-detail-${cat.id}`}
              onClick={() => selectCategory(cat)}
            >
              <div className="tbCardTop">
                <span className="row gap" style={{ gap: 7 }}>
                  <Icon size={17} className="tbIcon" />
                  <span className="mono dim" style={{ fontSize: 11 }}>{cat.code}</span>
                </span>
                <StatusBadge status={cat.status} />
              </div>
              <div className="tbMetric" style={{ fontSize: 17 }}>{cat.title}</div>
              <div className="tbLabel mono" style={{ fontSize: 12 }}>{cat.highlight}</div>
              <div className="tbHint">{cat.shortDesc}</div>
              <div className="saCardFoot">
                <span>{cat.metrics.verifiedApplicable}/{cat.metrics.applicable} measured</span>
                {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Category Detail View */}
      {expandedCat && (
        <div id={`sa-detail-${expandedCat.id}`} className="auditPanel flow" role="region" aria-label={`${expandedCat.title} details`}>
          <div className="auditPanelHead wrap gap">
            <div>
              <h3>{expandedCat.code}. {expandedCat.title} <StatusBadge status={expandedCat.status} /></h3>
              <p>{expandedCat.highlight} · {expandedCat.whatReviewed.join(" · ")}</p>
            </div>
            <div className="row gap wrap">
              {expandedCat.recommendations.length > 0 && (
                <button type="button" className="btn small secondary" onClick={() => copyText(expandedCat.id, expandedCat.recommendations.map((r) => `- ${r}`).join("\n"))}>
                  {copiedId === expandedCat.id ? <Check size={12} /> : <Copy size={12} />}
                  {copiedId === expandedCat.id ? "Copied" : "Copy guidance"}
                </button>
              )}
              <button type="button" className="btn small secondary" onClick={() => selectCategory(null)}>Collapse</button>
            </div>
          </div>

          <div className="saCheckGrid">
            {expandedCat.checks.map((chk) => {
              const firstRef = chk.sourceReferences?.[0];
              const meta = STATUS_META[chk.status] || STATUS_META.UNVERIFIED;
              const isChkOpen = expandedCheckId === chk.id || expandedCat.checks.length <= 2;
              return (
                <article key={chk.id} className={`tbCard tint-${meta.tint} saCheckCard`}>
                  <div className="tbCardTop">
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 13 }}>{chk.title}</strong>
                      <div className="scMetaRow" style={{ marginTop: 4 }}>
                        <SeverityBadge severity={chk.severityLabel} />
                        <span className="tbBadge">{chk.findingType}</span>
                        <span className="tbBadge">{chk.verificationStatus}</span>
                        <span className="tbBadge">{chk.measurementStatus}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon"
                      aria-expanded={isChkOpen}
                      aria-label={`Toggle ${chk.title}`}
                      onClick={() => setExpandedCheckId((prev) => (prev === chk.id ? null : chk.id))}
                    >
                      {isChkOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>

                  {isChkOpen && (
                    <div className="scExpandedBody">
                      <div><strong>What was detected:</strong> <span>{chk.whatDetected}</span></div>
                      <div><strong>Why it matters:</strong> <span>{chk.whyItMatters}</span></div>
                      <div><strong>Where:</strong> <span className="mono">{chk.whereDetected}</span></div>
                      <div><strong>Potential impact:</strong> <span>{chk.potentialImpact}</span></div>
                      {chk.evidence?.length > 0 && (
                        <ul className="saEvList">
                          {chk.evidence.map((line, i) => <li key={i}>{line}</li>)}
                        </ul>
                      )}
                      <div><strong>Limitations:</strong> <span className="dim">{chk.analysisLimitations}</span></div>
                      <div className="mono dim" style={{ fontSize: 10.5 }}>
                        Source engine: {(chk.sourceLibraries || []).join(", ")} {chk.measuredAt ? `· ${fmtShortTime(chk.measuredAt)}` : ""}
                      </div>
                    </div>
                  )}

                  <div className="saCheckFoot">
                    {firstRef ? (
                      <button type="button" className="saSourceChip mono" onClick={() => previewSourceFile(firstRef.file, firstRef.line)}>
                        <FileCode2 size={11} />
                        <span>{firstRef.file}{firstRef.line ? `:${firstRef.line}` : ""}</span>
                      </button>
                    ) : (
                      <span className="mono dim" style={{ fontSize: 11 }}>{chk.evidenceType}</span>
                    )}
                    <div className="row gap" style={{ gap: 8 }}>
                      <button type="button" className="textLink mono" style={{ fontSize: 11 }} onClick={() => copyText(chk.id, `${chk.title}\n${chk.whatDetected}\n${(chk.recommendations || []).join("\n")}`)}>
                        {copiedId === chk.id ? "Copied" : "Copy"}
                      </button>
                      {firstRef && (
                        <button type="button" className="textLink" style={{ fontSize: 11.5 }} onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}>
                          CodeMirror 6 →
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Inline Error-Highlighted Masked Code Preview */}
          {codePreview && (
            <div className="saCodePreview">
              <div className="row spread wrap gap">
                <div className="row gap" style={{ gap: 7 }}>
                  <FileCode2 size={14} />
                  <strong className="mono" style={{ fontSize: 12 }}>{codePreview.path}</strong>
                  {codePreview.highlightLine && <span className="tbBadge">Line {codePreview.highlightLine}</span>}
                </div>
                <div className="row gap">
                  <button type="button" className="btn small secondary" onClick={() => onOpenFile?.(codePreview.path, codePreview.highlightLine)}>Open full file</button>
                  <button type="button" className="btn small secondary" onClick={() => setCodePreview(null)}>Close preview</button>
                </div>
              </div>
              {codePreview.loading ? (
                <p className="dim mono" style={{ fontSize: 12 }}>Loading verified snippet…</p>
              ) : codePreview.error ? (
                <p className="dim mono" style={{ fontSize: 12 }}>{codePreview.error}</p>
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

          {expandedCat.id === "code-review" && codeStructure.length > 0 && (
            <div className="saSubBento">
              <div className="row spread wrap gap">
                <h5><FolderTree size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />Code Structure ({codeStructure.reduce((a, g) => a + g.count, 0)} indexed files)</h5>
                <span className="mono dim" style={{ fontSize: 11 }}>Click any file to preview inline</span>
              </div>
              <div className="saStructGrid">
                {codeStructure.map((grp) => (
                  <div key={grp.group} className="saStructGroup">
                    <div className="row spread"><strong>{grp.group}</strong><span className="tbBadge">{grp.count}</span></div>
                    <div className="saStructFiles">
                      {grp.files.slice(0, 6).map((fp) => (
                        <button key={fp} type="button" className="saSourceChip mono" onClick={() => previewSourceFile(fp, 1)}>{fp}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {expandedCat.id === "dependencies" && depsInfo.total > 0 && (
            <div className="saSubBento">
              <h5>Declared &amp; Imported Packages ({depsInfo.total})</h5>
              <p className="dim" style={{ fontSize: 11.5 }}>{depsInfo.runtime} runtime · {depsInfo.dev} dev · {depsInfo.imported} matched static imports · Lockfiles: {depsInfo.lockfiles.length ? depsInfo.lockfiles.join(", ") : "none observed"}</p>
              {runtimePkgs.length > 0 && (
                <div className="techChipGrid">
                  {runtimePkgs.slice(0, 24).map((p, i) => (
                    <div key={`rt-${p.name}-${i}`} className="techPkgChip is-prod">
                      <span className="techPkgName">{p.name}</span>
                      {p.version && <span className="techPkgVer mono">{p.version}</span>}
                      {p.imported && <em className="techPkgTag">imported</em>}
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
            </div>
          )}

          {expandedCat.id === "api-security" && (
            <div className="saSubBento">
              <h5>Discovered APIs &amp; Real Protection Breakdown ({apiEndpoints.length})</h5>
              {apiEndpoints.length === 0 ? (
                <p className="auditEmpty">No API routes indexed in source or captured in API Testing / DevTools yet.</p>
              ) : (
                <div className="saApiGrid">
                  {apiEndpoints.slice(0, 20).map((ep, i) => (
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
                              <span className={ep.guards.auth ? "is-on" : ""}>Auth: {ep.guards.auth ? "static" : "unverified"}</span>
                              <span className={ep.guards.validation ? "is-on" : ""}>Schema: {ep.guards.validation ? "static" : "unverified"}</span>
                              <span className={ep.guards.rateLimit ? "is-on" : ""}>RateLimit: {ep.guards.rateLimit ? "static" : "unverified"}</span>
                            </>
                          ) : (<span>Handler AST guards not verified</span>)}
                          {ep.lastStatus && <span className="is-on">HTTP {ep.lastStatus}</span>}
                        </div>
                        {ep.file && (
                          <button type="button" className="textLink mono" style={{ fontSize: 11 }} onClick={() => previewSourceFile(ep.file, ep.line)}>
                            {ep.file}{ep.line ? `:${ep.line}` : ""}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="saDetailGridTwo">
            <div className="saDetailBox">
              <h5>Recommended improvements</h5>
              {expandedCat.recommendations.length ? (
                <ul>{expandedCat.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}</ul>
              ) : (
                <p className="dim" style={{ fontSize: 12 }}>No immediate gaps recorded for current evidence.</p>
              )}
            </div>
            <div className="saDetailBox">
              <h5>Official documentation</h5>
              <ul className="saDocList">
                {expandedCat.documentation.map((doc) => (
                  <li key={doc.id}>
                    <a href={doc.url} target="_blank" rel="noopener noreferrer" className="textLink">
                      <span>{doc.title}</span><ExternalLink size={11} />
                    </a>
                    <small className="dim">{doc.topic}</small>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 8. WingOS Library & Analyzer Intelligence (real installed versions) */}
      <section className="auditPanel flow">
        <div className="auditPanelHead wrap gap">
          <div>
            <h3>WingOS Analyzer Libraries ({libraries.length})</h3>
            <p>Actual installed server/runtime packages vs which ones executed in this analysis</p>
          </div>
          <div className="row gap">
            <span className="tbBadge">{executedLibsCount} executed</span>
            {libraries.length > 6 && (
              <button type="button" className="btn small secondary" onClick={() => setShowAllLibs((v) => !v)}>
                {showAllLibs ? "Show fewer" : `Show all (${libraries.length})`}
              </button>
            )}
          </div>
        </div>
        <div className="scLibGrid">
          {shownLibs.map((lib) => (
            <article key={lib.name} className="scLibCard">
              <div className="row spread gap">
                <span className="row gap" style={{ gap: 6 }}>
                  <Cpu size={14} className={lib.executionStatus === "Executed" ? "saTone-green" : "dim"} />
                  <strong className="mono" style={{ fontSize: 12.5 }}>{lib.name}</strong>
                </span>
                <span className={`tbBadge ${lib.executionStatus === "Executed" ? "saTone-green" : ""}`}>
                  {lib.executionStatus === "Executed" ? "Executed" : "Installed"}
                </span>
              </div>
              <div className="mono dim" style={{ fontSize: 10.5 }}>v{lib.version} · {lib.category}</div>
              <p style={{ fontSize: 11.5, margin: 0 }}>{lib.purpose}</p>
              <div className="scLibStats mono">
                <span>Checks: {lib.checksPerformed}</span>
                <span>Findings: {lib.findingsCount}</span>
                <span>Warn: {lib.warningsCount}</span>
              </div>
              <small className="dim" style={{ fontSize: 10.5 }}>{lib.limitation}</small>
            </article>
          ))}
        </div>
      </section>

      {/* 9. Prioritized Security Improvement Roadmap */}
      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>Security Improvement Roadmap</h3>
            <p>Prioritized from real evidence — click any item to inspect its full card</p>
          </div>
          <ListChecks size={18} />
        </div>
        <div className="scRoadmapGrid">
          {[
            ["immediate", "Immediate attention", "saTone-red"],
            ["important", "Important improvements", "saTone-orange"],
            ["hardening", "Security hardening", "saTone-blue"],
            ["verification", "Further verification", "saTone-grey"],
            ["optional", "Optional best practices", "saTone-grey"],
          ].map(([key, label, tone]) => {
            const items = roadmap[key] || [];
            return (
              <div key={key} className="scRoadCol">
                <div className="row spread">
                  <strong className={tone} style={{ fontSize: 12 }}>{label}</strong>
                  <span className="tbBadge">{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <p className="dim" style={{ fontSize: 11.5, margin: 0 }}>None flagged.</p>
                ) : (
                  <div className="scRoadList">
                    {items.slice(0, 5).map((it) => (
                      <button key={it.id} type="button" className="scRoadItem" onClick={() => jumpToCategory(it.category, it.id)}>
                        <strong>{it.title}</strong>
                        <small>{it.type}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 10. Analysis History (Bottom of Security Page — real saved snapshots only) */}
      <section className="auditPanel flow">
        <div className="auditPanelHead">
          <div>
            <h3>Analysis History ({savedSecurityHistory.length})</h3>
            <p>Saved Security Analysis snapshots stored for this project</p>
          </div>
          <History size={18} />
        </div>
        {savedSecurityHistory.length === 0 ? (
          <p className="auditEmpty">No saved Security Analysis snapshots yet. Click <strong>Save Snapshot</strong> above to track progress over time.</p>
        ) : (
          <div className="saTableWrap">
            <table className="saTable">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Revision</th>
                  <th>Source Mode</th>
                  <th>Coverage</th>
                  <th>Passed / Failed / Review</th>
                </tr>
              </thead>
              <tbody>
                {savedSecurityHistory.slice(0, 12).map((h, i) => (
                  <tr key={h.id || i}>
                    <td className="mono" style={{ fontSize: 11 }}>{fmtShortTime(h.analyzedAt)}</td>
                    <td className="mono" style={{ fontSize: 11 }}>{h.commitSha ? h.commitSha.slice(0, 7) : "—"}</td>
                    <td>{h.sourceMode || "unknown"}</td>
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

      {/* Scope & Limitations */}
      {report?.limitations?.length > 0 && (
        <div className="saLimits">
          {report.limitations.map((lim, i) => (
            <span key={i} className="saLimitItem"><Info size={11} /> {lim}</span>
          ))}
        </div>
      )}
    </section>
  );
}
