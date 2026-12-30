"use client";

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
  Sparkles,
  GitCompare,
  Save,
  Trash2,
} from "lucide-react";
import MetricInfo from "./MetricInfo";
import { EditorialStatStrip, MiniDotMatrix, SegmentedPills } from "./DashboardBento";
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

function CategoryMiniGraphic({ checks = [] }) {
  const total = Math.max(checks.length, 1);
  return (
    <div className="saSegBar" aria-hidden="true">
      {checks.length ? (
        checks.map((c) => {
          const meta = STATUS_META[c.status] || STATUS_META.UNVERIFIED;
          return (
            <span
              key={c.id}
              className={`saSeg saSeg-${meta.tone}`}
              style={{ width: `${100 / total}%` }}
              title={`${c.title}: ${meta.label}`}
            />
          );
        })
      ) : (
        <span className="saSeg saSeg-grey" style={{ width: "100%" }} />
      )}
    </div>
  );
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
  onReviewWithAi,
  onSaveSnapshot,
  canSaveSnapshot = false,
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [copiedId, setCopiedId] = useState("");
  const [importError, setImportError] = useState("");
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
      ...(cat.verificationSteps || []).map((v) => `Verify: ${v}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedId(cat.id);
      setTimeout(() => setCopiedId(""), 1400);
    } catch {}
  }

  return (
    <section className="auditPanel flow saSection" id="security-analysis">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>
            Security Analysis{" "}
            <MetricInfo label="Evidence-based Security Analysis">
              Evaluates 12 defensive review categories strictly from verified repository metadata, live HTTP/TLS measurements, and authorized imported reports. Unverified checks are never counted as passed.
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
            {report?.analyzedAt ? ` · Updated ${fmtShortTime(report.analyzedAt)}` : ""}
            {report?.stale ? " · Stale revision" : ""}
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
              className="btn small secondary"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={13} className={refreshing ? "spin" : ""} /> Refresh
            </button>
          )}
          {onReviewWithAi && (
            <button
              type="button"
              className="btn small"
              onClick={() => onReviewWithAi(null)}
            >
              <Sparkles size={13} /> Review with Wing AI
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

      {/* 4 Evidence-Based Summary Metrics (reusing EditorialStatStrip) */}
      <EditorialStatStrip
        items={[
          {
            id: "sa-pass",
            value: summary.verifiedPassRate != null ? String(summary.verifiedPassRate) : "—",
            unit: summary.verifiedPassRate != null ? "%" : "",
            title: "Verified pass rate",
            subtitle:
              summary.verifiedPassRate != null
                ? `${summary.counts.passed || 0} passed / ${(summary.counts.passed || 0) + (summary.counts.failed || 0)} decided`
                : "Not measured",
            chart: (
              <MiniDotMatrix
                filled={summary.verifiedPassRate != null ? Math.round((summary.verifiedPassRate / 100) * 24) : 0}
                total={24}
              />
            ),
          },
          {
            id: "sa-cov",
            value: summary.evidenceCoverage != null ? String(summary.evidenceCoverage) : "—",
            unit: summary.evidenceCoverage != null ? "%" : "",
            title: "Evidence coverage",
            subtitle: `${summary.verifiedApplicable || 0}/${summary.applicable || 0} applicable checks verified`,
            chart: (
              <MiniDotMatrix
                filled={summary.evidenceCoverage != null ? Math.round((summary.evidenceCoverage / 100) * 24) : 0}
                total={24}
              />
            ),
          },
          {
            id: "sa-rev",
            value: String(summary.reviewCount || 0),
            unit: "",
            title: "Needs review",
            subtitle: `${summary.counts.failed || 0} failed · ${summary.counts.warning || 0} review · ${summary.counts.stale || 0} stale`,
            chart: <AlertTriangle size={18} className={summary.reviewCount ? "saTone-orange" : "dim"} />,
          },
          {
            id: "sa-tests",
            value: summary.testCoverage != null ? String(summary.testCoverage) : "—",
            unit: summary.testCoverage != null ? "%" : "",
            title: "Test coverage",
            subtitle: summary.testCoverage != null ? `${summary.testedChecks} check(s) backed by reports` : "Not tested",
            chart: <ClipboardCheck size={18} className={summary.testCoverage != null ? "saTone-green" : "dim"} />,
          },
        ]}
      />

      {/* Historical Comparison Strip (only when previous saved snapshot exists) */}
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
            {comparison.coverageDelta != null && (
              <span>
                Coverage {comparison.coverageDelta >= 0 ? "+" : ""}
                {comparison.coverageDelta}%
              </span>
            )}
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="row spread gap wrap">
        <SegmentedPills
          ariaLabel="Filter security categories"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setExpandedId(null);
          }}
          options={[
            { value: "all", label: `All (${categories.length})` },
            { value: "review", label: `Review (${categories.filter((c) => ["FAILED", "WARNING", "STALE", "ERROR"].includes(c.status)).length})` },
            { value: "verified", label: `Verified (${categories.filter((c) => c.metrics.verifiedApplicable > 0).length})` },
            { value: "unverified", label: `Unverified (${categories.filter((c) => ["UNVERIFIED", "NOT_TESTED"].includes(c.status)).length})` },
          ]}
        />
        <span className="dim" style={{ fontSize: 11.5 }}>
          Click any card to expand evidence, references &amp; guidance
        </span>
      </div>

      {/* 12-Card Responsive Grid (4 desktop / 2-3 tablet / 1-2 mobile) */}
      <div className="saCardGrid">
        {visibleCategories.map((cat) => {
          const Icon = ICON_MAP[cat.icon] || ShieldAlert;
          const isOpen = expandedId === cat.id;
          const cov = cat.metrics.evidenceCoverage;
          return (
            <button
              key={cat.id}
              type="button"
              className={`saCard saCard-${cat.statusMeta.tint} ${isOpen ? "is-open" : ""}`}
              aria-expanded={isOpen}
              aria-controls={`sa-detail-${cat.id}`}
              onClick={() => setExpandedId((prev) => (prev === cat.id ? null : cat.id))}
            >
              <div className="saCardHead">
                <span className="saCardTitleRow">
                  <span className="saCardIcon">
                    <Icon size={15} />
                  </span>
                  <span className="saCardCode mono">{cat.code}</span>
                </span>
                <StatusBadge status={cat.status} />
              </div>

              <div className="saCardTitle">{cat.title}</div>

              <div className="saCardValueRow">
                <strong className="saCardValue">
                  {cat.metrics.verifiedPassRate != null
                    ? `${cat.metrics.verifiedPassRate}%`
                    : cat.statusMeta.label}
                </strong>
                <span className="saCardCov mono">
                  {cat.metrics.verifiedApplicable}/{cat.metrics.applicable}
                </span>
              </div>

              <p className="saCardDesc">{cat.shortDesc}</p>

              <CategoryMiniGraphic checks={cat.checks} />

              <div className="saCardFoot">
                <span>
                  {cov != null ? `${cov}% coverage` : "Not measured"}
                  {cat.latestAt ? ` · ${fmtShortTime(cat.latestAt)}` : ""}
                </span>
                {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Inline Expanded Category Details (no modal overlay) */}
      {expandedCat && (
        <div
          id={`sa-detail-${expandedCat.id}`}
          className="saDetailPanel"
          role="region"
          aria-label={`${expandedCat.title} details`}
        >
          <div className="saDetailHead wrap gap">
            <div>
              <div className="row gap" style={{ gap: 8 }}>
                <span className="mono dim" style={{ fontSize: 11.5 }}>{expandedCat.code}</span>
                <h4>{expandedCat.title}</h4>
                <StatusBadge status={expandedCat.status} />
              </div>
              <p className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>
                Reviewed: {expandedCat.whatReviewed.join(" · ")}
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
              {onReviewWithAi && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => onReviewWithAi(expandedCat)}
                >
                  <Sparkles size={12} /> Review with Wing AI
                </button>
              )}
              <button
                type="button"
                className="btn small secondary"
                onClick={() => setExpandedId(null)}
              >
                Collapse
              </button>
            </div>
          </div>

          {/* Compact Evidence Table: Check | Status | Evidence | Source | Updated | Action */}
          <div className="saTableWrap">
            <table className="saTable">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Status</th>
                  <th>Evidence</th>
                  <th>Source</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {expandedCat.checks.map((chk) => {
                  const firstRef = chk.sourceReferences?.[0];
                  return (
                    <tr key={chk.id}>
                      <td>
                        <strong>{chk.title}</strong>
                        {chk.expected && <small className="saSubText">Expected: {chk.expected}</small>}
                        {chk.recorded && <small className="saSubText">Recorded: {chk.recorded}</small>}
                      </td>
                      <td>
                        <StatusBadge status={chk.status} />
                      </td>
                      <td>
                        <ul className="saEvList">
                          {chk.evidence.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="mono" style={{ fontSize: 11 }}>
                        {firstRef ? (
                          <button
                            type="button"
                            className="textLink mono"
                            onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}
                          >
                            {firstRef.file}
                            {firstRef.line ? `:${firstRef.line}` : ""}
                          </button>
                        ) : (
                          <span className="dim">{chk.evidenceType}</span>
                        )}
                      </td>
                      <td className="mono dim" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                        {chk.measuredAt ? (
                          <span className="row gap" style={{ gap: 4 }}>
                            <Clock3 size={11} />
                            {fmtShortTime(chk.measuredAt)}
                          </span>
                        ) : (
                          "Not yet"
                        )}
                      </td>
                      <td>
                        {firstRef ? (
                          <button
                            type="button"
                            className="btn small secondary"
                            onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}
                          >
                            Open
                          </button>
                        ) : onReviewWithAi ? (
                          <button
                            type="button"
                            className="btn small secondary"
                            onClick={() => onReviewWithAi(expandedCat)}
                          >
                            Ask AI
                          </button>
                        ) : (
                          <span className="dim">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Recommendations, Verification Steps & Official Documentation */}
          <div className="saDetailGrid">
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
              <h5>Verification steps</h5>
              {expandedCat.verificationSteps.length ? (
                <ul>
                  {expandedCat.verificationSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              ) : (
                <p className="dim" style={{ fontSize: 12 }}>Re-run analysis after code or header updates.</p>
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
