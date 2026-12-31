"use client";
import { findingGroup } from "../lib/security-analysis.mjs";

const groups = [
  ["Potential risk", "#ea934d", "Review the evidence to establish impact."],
  ["Best practice", "#c09b49", "Recommended configuration changes."],
  ["Insufficient evidence", "#9296aa", "Checks that need more data or a fresh run."],
  ["Information", "#589bd8", "Context from the scan."]
];

export function FindingReview({ checks, onOpen }) {
  const [selected, select] = useState(null);
  const buckets = groups.map(([label, color, hint]) => ({
    label, color, hint, items: checks.filter(check => findingGroup(check) === label)
  }));
  const active = buckets.find(b => b.label === selected) || buckets.find(b => b.items.length) || buckets[0];
  return (
    <section className="tbCard" aria-label="Security findings" style={{display:"grid",gap:14,minWidth:0}}>
      <div>
        <h3>Security findings</h3>
        <small className="dim">No impact confirmed by automated checks. Counts exclude passed and inapplicable checks.</small>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(155px,100%),1fr))",gap:8}}>
        {buckets.map(b => (
          <button type="button" key={b.label} aria-pressed={active === b} onClick={() => select(b.label)}
            style={{cursor:"pointer",textAlign:"left",padding:12,borderRadius:10,color:"inherit",
              background:active === b ? b.color+"18" : "transparent",
              border:"1px solid "+(active === b ? b.color : "#8884")}}>
            <strong style={{display:"block",fontSize:22,color:b.color}}>{b.items.length}</strong>
            {b.label}
          </button>
        ))}
      </div>
      <small aria-live="polite">{active.hint} {!active.items.length && "No matching checks."}</small>
      <div style={{maxHeight:260,overflowY:"auto"}}>
        {active.items.map(check => (
          <button key={check.category+check.id} type="button" onClick={() => onOpen(check.category)}
            style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,
              textAlign:"left",background:"transparent",color:"inherit",border:0,borderTop:"1px solid #8883",padding:"12px 4px",cursor:"pointer"}}>
            <span style={{overflowWrap:"anywhere"}}><strong>{check.title}</strong>
              <small className="dim" style={{display:"block",marginTop:4}}>{check.evidence?.[0] || check.recorded || "No evidence recorded"}</small>
            </span>
            <span style={{whiteSpace:"nowrap"}}>View domain →</span>
          </button>
        ))}
      </div>
    </section>
  );
}

import { useMemo, useRef, useState } from "react";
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
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import MetricInfo from "./MetricInfo";
import { HalfGaugeTicks, SegmentedPills } from "./DashboardBento";
import {
  STATUS_META,
  compareSecurityReports,
  parseImportedSecurityReport,
} from "../lib/security-analysis.mjs";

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

const SHORT_CAT_LABELS = {
  "code-review": "Code",
  dependencies: "Deps",
  credentials: "Creds",
  authentication: "Auth",
  authorization: "AuthZ",
  "input-validation": "Valid",
  "api-security": "API",
  database: "DB",
  encryption: "TLS",
  configuration: "Config",
  monitoring: "Logs",
  "test-coverage": "Tests",
};

const SAFE_LINE_MASK_RE = /\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|private.?key)\b|-----BEGIN|['"`][A-Za-z0-9+/=_-]{28,}['"`]/i;

function StatusIcon({ status, size = 14 }) {
  switch (status) {
    case "PASSED":
      return <CheckCircle2 size={size} className="saTone-green" aria-hidden="true" />;
    case "FAILED":
    case "ERROR":
      return <AlertCircle size={size} className="saTone-red" aria-hidden="true" />;
    case "WARNING":
    case "STALE":
      return <AlertTriangle size={size} className="saTone-orange" aria-hidden="true" />;
    case "INFORMATIONAL":
      return <Info size={size} className="saTone-blue" aria-hidden="true" />;
    case "NOT_APPLICABLE":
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
  const [filter, setFilter] = useState("all");
  const [copiedId, setCopiedId] = useState("");
  const [importError, setImportError] = useState("");
  const [codePreview, setCodePreview] = useState(null); // { path, highlightLine, lines, loading, error }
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

  const chartData = useMemo(
    () =>
      categories.map((c) => {
        const ct = c.metrics.counts || {};
        return {
          id: c.id,
          name: SHORT_CAT_LABELS[c.id] || c.title,
          fullTitle: c.title,
          coverage: c.metrics.evidenceCoverage ?? 0,
          Passed: ct.passed || 0,
          Review: (ct.warning || 0) + (ct.stale || 0),
          Failed: (ct.failed || 0) + (ct.error || 0),
          Info: ct.informational || 0,
          Unverified: (ct.unverified || 0) + (ct.notTested || 0),
        };
      }),
    [categories],
  );

  const visibleCategories = useMemo(() => {
    if (filter === "review") return categories.filter((c) => ["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status));
    if (filter === "verified") return categories.filter((c) => c.metrics.verifiedApplicable > 0);
    if (filter === "unverified") return categories.filter((c) => ["UNVERIFIED", "NOT_TESTED"].includes(c.status));
    return categories;
  }, [categories, filter]);

  const expandedCat = useMemo(
    () => categories.find((c) => c.id === expandedId) || null,
    [categories, expandedId],
  );

  function selectCategory(catOrNull) {
    const nextId = catOrNull ? (expandedId === catOrNull.id ? null : catOrNull.id) : null;
    setExpandedId(nextId);
    const active = nextId ? categories.find((c) => c.id === nextId) || null : null;
    onSelectCategory?.(active);
  }

  function jumpToCategory(catId) {
    if (!catId) return;
    setFilter("all");
    setExpandedId(catId);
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

  async function copyRecs(cat) {
    const lines = [
      `${cat.code}. ${cat.title} — ${STATUS_META[cat.status]?.label || cat.status}`,
      ...(cat.recommendations || []).map((r) => `- ${r}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedId(cat.id);
      setTimeout(() => setCopiedId(""), 1400);
    } catch {}
  }

  const runtimePkgs = useMemo(() => depsInfo.items.filter((p) => !p.dev), [depsInfo.items]);
  const devPkgs = useMemo(() => depsInfo.items.filter((p) => p.dev), [depsInfo.items]);

  return (
    <section className="auditPanel flow saSection" id="security-analysis">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>
            Security Analysis{" "}
            <MetricInfo label="Evidence-based Security Analysis">
              Evaluates 12 defensive review domains strictly from verified repository code, HTTP/TLS measurements, and imported reports. Never fabricates security outcomes.
            </MetricInfo>
          </h3>
          <p>
            {report?.commitSha
              ? `Revision ${report.commitSha.slice(0, 7)}`
              : report?.sourceMode === "local"
                ? "Local folder snapshot"
                : "No repository commit linked"}
            {report?.sourceCoverage
              ? ` · ${report.sourceCoverage.filesRead}${report.sourceCoverage.filesEligible != null ? `/${report.sourceCoverage.filesEligible}` : ""} files${report.sourceCoverage.truncated ? " (partial)" : ""}`
              : ""}
            {apiEndpoints.length ? ` · ${apiEndpoints.length} API route(s)` : ""}
            {report?.analyzedAt ? ` · Updated ${fmtShortTime(report.analyzedAt)}` : ""}
          </p>
        </div>

        <div className="row gap wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleFileSelect}
          />
          <button
            type="button"
            className="btn small secondary"
            onClick={() => fileInputRef.current?.click()}
            title="Import npm audit --json or a test summary JSON"
          >
            <Upload size={13} /> Import Report
          </button>
          {canSaveSnapshot && (
            <button
              type="button"
              className="btn small secondary"
              onClick={onSaveSnapshot}
              title="Save a Security Analysis snapshot for history comparison"
            >
              <Save size={13} /> Save Snapshot
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              className="btn small"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={13} className={refreshing ? "spin" : ""} /> Refresh
            </button>
          )}
        </div>
      </div>

      {importError && (
        <div role="alert" className="saInlineAlert">
          <AlertCircle size={14} />
          <span>{importError}</span>
          <button type="button" onClick={() => setImportError("")} aria-label="Dismiss import error">×</button>
        </div>
      )}

      {importedReports.length > 0 && (
        <div className="saImportsBar">
          <span className="dim" style={{ fontSize: 11.5 }}>Imported evidence:</span>
          {importedReports.map((r, i) => (
            <span key={`${r.kind}-${i}`} className="saImportChip">
              <ClipboardCheck size={11} />
              <span>{r.label}</span>
              {r.commitSha && <small className="mono">{r.commitSha.slice(0, 7)}</small>}
            </span>
          ))}
          {onClearImports && (
            <button
              type="button"
              className="saClearBtn"
              onClick={onClearImports}
              title="Clear imported reports"
            >
              <Trash2 size={11} /> Clear
            </button>
          )}
        </div>
      )}

      <FindingReview checks={report?.checks || []} onOpen={jumpToCategory} />

      {/* Overview-matched 3-column Dashboard Row: Domain BarChart + HalfGauge Coverage + Real Timeline */}
      <div className="auditDashboardGrid">
        <section className="auditPanel auditTrend">
          <div className="auditPanelHead">
            <div>
              <h3>Security checks by domain</h3>
              <p>Click any domain bar to inspect evidence &amp; code</p>
            </div>
            <ShieldAlert size={19} />
          </div>
          <div className="auditGraph">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 6, left: -24, bottom: 0 }}
                onClick={(state) => {
                  const catId = state?.activePayload?.[0]?.payload?.id;
                  if (catId) jumpToCategory(catId);
                }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 5" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip
                  contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", fontSize: 11.5 }}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.fullTitle} (${p.coverage}% verified)` : "";
                  }}
                />
                <Bar dataKey="Passed" stackId="s" fill="#34d399" />
                <Bar dataKey="Review" stackId="s" fill="#fb923c" />
                <Bar dataKey="Failed" stackId="s" fill="#f87171" />
                <Bar dataKey="Info" stackId="s" fill="#60a5fa" />
                <Bar dataKey="Unverified" stackId="s" fill="#52525b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="saGraphLegend mono">
            <span><i style={{ background: "#34d399" }} /> Passed ({summary.counts.passed || 0})</span>
            <span><i style={{ background: "#fb923c" }} /> Review ({summary.counts.warning || 0})</span>
            <span><i style={{ background: "#f87171" }} /> Failed ({summary.counts.failed || 0})</span>
            <span><i style={{ background: "#60a5fa" }} /> Info ({summary.counts.informational || 0})</span>
            <span><i style={{ background: "#52525b" }} /> Unverified ({summary.missingCount || 0})</span>
          </div>
        </section>

        <section className="auditPanel auditCoverage">
          <div className="auditPanelHead">
            <div>
              <h3>Security coverage</h3>
              <p>Verified applicable checks vs remaining gaps</p>
            </div>
            <ShieldCheck size={19} />
          </div>
          <HalfGaugeTicks
            percent={summary.evidenceCoverage}
            label="Evidence coverage"
            sublabel={`${summary.verifiedApplicable}/${summary.applicable} verified`}
            warnColor="#52525b"
          />
          <div className="auditLedger">
            {categories.slice(0, 6).map((cat) => (
              <div key={cat.id} onClick={() => jumpToCategory(cat.id)} style={{ cursor: "pointer" }}>
                <span>
                  <StatusIcon status={cat.status} size={14} />
                  {cat.title}
                </span>
                <small>{cat.highlight}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="auditPanel auditActivity">
          <div className="auditPanelHead">
            <div>
              <h3>Security timeline</h3>
              <p>What ran &amp; what needs attention next</p>
            </div>
            <Clock3 size={19} />
          </div>
          <div className="auditActivityNumbers">
            <div>
              <strong>{summary.applicable ? `${Math.floor(100*summary.counts.passed/summary.applicable)}%` : "—"}</strong>
              <small>Passed / applicable · {summary.counts.passed}/{summary.applicable}</small>
            </div>
            <div>
              <strong>{apiEndpoints.length}</strong>
              <small>API routes</small>
            </div>
            <div>
              <strong>{summary.reviewCount || 0}</strong>
              <small>Need review</small>
            </div>
          </div>
          <div className="timelineList">
            {timeline.map((t) => (
              <div key={t.id} className="timelineRow">
                <span
                  className="timelineDot"
                  data-tone={t.status === "PASSED" ? "good" : ["FAILED", "ERROR"].includes(t.status) ? "bad" : "neutral"}
                />
                <span className="mono dim timelineTime">{fmtShortTime(t.at)}</span>
                <span className="timelineText">
                  <strong>{t.step}:</strong> {t.detail}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Historical Comparison Strip */}
      {comparison && (
        <div className="saCompareStrip">
          <span className="row gap" style={{ gap: 6 }}>
            <GitCompare size={14} className="orange" />
            <strong>Compared to {comparison.previousCommit ? comparison.previousCommit.slice(0, 7) : "previous snapshot"}</strong>
          </span>
          <div className="saCompareMetrics">
            <span>+{comparison.newlyVerifiedCount} newly verified</span>
            <span className="saTone-green">{comparison.resolvedCount} resolved</span>
            <span className={comparison.newFailuresCount ? "saTone-red" : ""}>{comparison.newFailuresCount} new failures</span>
            {comparison.missingFindingsCount > 0 && (
              <span className="saTone-orange">{comparison.missingFindingsCount} missing (not closed)</span>
            )}
          </div>
        </div>
      )}

      {/* Filter Pills */}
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
        <span className="dim" style={{ fontSize: 11.5 }}>
          Click any card to inspect details, then use AI review for a fix prompt
        </span>
      </div>

      {/* 12 Overview-matched Static Bento Cards (no animation, no orange hover effect) */}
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
                <span>
                  {cat.metrics.verifiedApplicable}/{cat.metrics.applicable} checked
                </span>
                {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Detail Panel */}
      {expandedCat && (
        <div
          id={`sa-detail-${expandedCat.id}`}
          className="auditPanel flow"
          role="region"
          aria-label={`${expandedCat.title} details`}
        >
          <div className="auditPanelHead wrap gap">
            <div>
              <h3>
                {expandedCat.code}. {expandedCat.title} <StatusBadge status={expandedCat.status} />
              </h3>
              <p>
                {expandedCat.highlight} · {expandedCat.whatReviewed.join(" · ")}
              </p>
            </div>
            <div className="row gap wrap">
              {expandedCat.recommendations.length > 0 && (
                <button
                  type="button"
                  className="btn small secondary"
                  onClick={() => copyRecs(expandedCat)}
                >
                  {copiedId === expandedCat.id ? <Check size={12} /> : <Copy size={12} />}
                  {copiedId === expandedCat.id ? "Copied" : "Copy guidance"}
                </button>
              )}
              <button
                type="button"
                className="btn small secondary"
                onClick={() => selectCategory(null)}
              >
                Collapse
              </button>
            </div>
          </div>

          {/* Evidence Cards */}
          <div className="saCheckGrid">
            {expandedCat.checks.map((chk) => {
              const firstRef = chk.sourceReferences?.[0];
              const meta = STATUS_META[chk.status] || STATUS_META.UNVERIFIED;
              return (
                <article key={chk.id} className={`tbCard tint-${meta.tint} saCheckCard`}>
                  <div className="tbCardTop">
                    <div>
                      <strong style={{ fontSize: 13 }}>{chk.title}</strong>
                      <div className="mono dim" style={{ fontSize: 10.5, marginTop: 2 }}>
                        {findingGroup(chk) && findingGroup(chk) + " · "}
                        {chk.measuredAt ? `Updated ${fmtShortTime(chk.measuredAt)}` : "Not yet measured"}
                      </div>
                    </div>
                    <StatusBadge status={chk.status} />
                  </div>

                  <ul className="saEvList">
                    {chk.evidence.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>

                  <div className="saCheckFoot">
                    {firstRef ? (
                      <button
                        type="button"
                        className="saSourceChip mono"
                        onClick={() => previewSourceFile(firstRef.file, firstRef.line)}
                      >
                        <FileCode2 size={11} />
                        <span>{firstRef.file}{firstRef.line ? `:${firstRef.line}` : ""}</span>
                      </button>
                    ) : (
                      <span className="mono dim" style={{ fontSize: 11 }}>Source: {chk.evidenceType}</span>
                    )}
                    {firstRef && (
                      <button
                        type="button"
                        className="textLink"
                        style={{ fontSize: 11.5 }}
                        onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}
                      >
                        CodeMirror 6 →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Inline Error-Highlighted Code Preview (when clicking any source reference) */}
          {codePreview && (
            <div className="saCodePreview">
              <div className="row spread wrap gap">
                <div className="row gap" style={{ gap: 7 }}>
                  <FileCode2 size={14} />
                  <strong className="mono" style={{ fontSize: 12 }}>{codePreview.path}</strong>
                  {codePreview.highlightLine && (
                    <span className="tbBadge">Line {codePreview.highlightLine}</span>
                  )}
                </div>
                <div className="row gap">
                  <button
                    type="button"
                    className="btn small secondary"
                    onClick={() => onOpenFile?.(codePreview.path, codePreview.highlightLine)}
                  >
                    Open full file
                  </button>
                  <button
                    type="button"
                    className="btn small secondary"
                    onClick={() => setCodePreview(null)}
                  >
                    Close preview
                  </button>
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

          {/* Code Structure View inside 01. Code Review */}
          {expandedCat.id === "code-review" && codeStructure.length > 0 && (
            <div className="saSubBento">
              <div className="row spread wrap gap">
                <h5><FolderTree size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />Code Structure ({codeStructure.reduce((a, g) => a + g.count, 0)} indexed files)</h5>
                <span className="mono dim" style={{ fontSize: 11 }}>Click any file to inspect code inline</span>
              </div>
              <div className="saStructGrid">
                {codeStructure.map((grp) => (
                  <div key={grp.group} className="saStructGroup">
                    <div className="row spread">
                      <strong>{grp.group}</strong>
                      <span className="tbBadge">{grp.count}</span>
                    </div>
                    <div className="saStructFiles">
                      {grp.files.slice(0, 6).map((fp) => (
                        <button
                          key={fp}
                          type="button"
                          className="saSourceChip mono"
                          onClick={() => previewSourceFile(fp, 1)}
                        >
                          {fp}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Clean Package Cards inside 02. Dependencies (matches Overview TechnologyInventory style) */}
          {expandedCat.id === "dependencies" && depsInfo.total > 0 && (
            <div className="saSubBento">
              <div className="row spread wrap gap">
                <div>
                  <h5>Declared &amp; Imported Packages ({depsInfo.total})</h5>
                  <p className="dim" style={{ fontSize: 11.5 }}>
                    {depsInfo.runtime} runtime · {depsInfo.dev} dev · {depsInfo.imported} matched static imports · Lockfiles: {depsInfo.lockfiles.length ? depsInfo.lockfiles.join(", ") : "none observed"}
                  </p>
                </div>
              </div>
              {runtimePkgs.length > 0 && (
                <div>
                  <small className="dim" style={{ display: "block", marginBottom: 6 }}>Runtime packages ({runtimePkgs.length})</small>
                  <div className="techChipGrid">
                    {runtimePkgs.slice(0, 24).map((p, i) => (
                      <div key={`rt-${p.name}-${i}`} className="techPkgChip is-prod">
                        <span className="techPkgName">{p.name}</span>
                        {p.version && <span className="techPkgVer mono">{p.version}</span>}
                        {p.imported && <em className="techPkgTag">imported</em>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {devPkgs.length > 0 && (
                <div>
                  <small className="dim" style={{ display: "block", marginBottom: 6 }}>Dev dependencies ({devPkgs.length})</small>
                  <div className="techChipGrid">
                    {devPkgs.slice(0, 18).map((p, i) => (
                      <div key={`dv-${p.name}-${i}`} className="techPkgChip is-dev">
                        <span className="techPkgName">{p.name}</span>
                        {p.version && <span className="techPkgVer mono">{p.version}</span>}
                        <em className="techPkgTag">dev</em>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Discovered APIs View inside 07. API Security */}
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
                        <span className={`saPosturePill ${ep.posture === "Needs review" ? "is-warn" : ep.posture === "Guarded (static)" ? "is-good" : "is-muted"}`}>
                          {ep.posture}
                        </span>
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
                          ) : (
                            <span>Handler AST guards not verified</span>
                          )}
                          {ep.lastStatus && <span className="is-on">HTTP {ep.lastStatus}</span>}
                        </div>
                        {ep.file && (
                          <button
                            type="button"
                            className="textLink mono"
                            style={{ fontSize: 11 }}
                            onClick={() => previewSourceFile(ep.file, ep.line)}
                          >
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

          {/* Recommendations & Official Documentation (Verification Steps live inside AI Prompt) */}
          <div className="saDetailGridTwo">
            <div className="saDetailBox">
              <h5>Recommended improvements</h5>
              {expandedCat.recommendations.length ? (
                <ul>
                  {expandedCat.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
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
                      <span>{doc.title}</span>
                      <ExternalLink size={11} />
                    </a>
                    <small className="dim">{doc.topic}</small>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Honest Scope & Limitations Disclosure */}
      {report?.limitations?.length > 0 && (
        <div className="saLimits">
          {report.limitations.map((lim, i) => (
            <span key={i} className="saLimitItem">
              <Info size={11} /> {lim}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
