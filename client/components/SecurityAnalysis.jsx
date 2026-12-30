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
import { ChartCard } from "./charts/ChartsSuite";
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

function handleSpotlightMove(e) {
  if (e.pointerType && e.pointerType !== "mouse") return;
  const grid = e.currentTarget;
  for (const card of grid.children) {
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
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
  const apiEndpoints = report?.apiInventory || [];
  const depsInfo = report?.dependencyBreakdown || { total: 0, runtime: 0, dev: 0, imported: 0, lockfiles: [], items: [] };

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

  const topProblemSpots = useMemo(() => {
    const spots = [];
    for (const c of categories) {
      for (const chk of c.checks) {
        if (["FAILED", "ERROR", "WARNING", "STALE", "NOT_TESTED", "UNVERIFIED"].includes(chk.status)) {
          spots.push({
            catId: c.id,
            catTitle: c.title,
            checkId: chk.id,
            title: chk.title,
            status: chk.status,
            recorded: chk.recorded || "",
          });
        }
      }
    }
    const order = { FAILED: 0, ERROR: 1, WARNING: 2, STALE: 3, NOT_TESTED: 4, UNVERIFIED: 5 };
    return spots.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)).slice(0, 6);
  }, [categories]);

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

  function focusCategoryFromGraph(catId) {
    if (!catId) return;
    setFilter("all");
    setExpandedId(catId);
    requestAnimationFrame(() => {
      document.getElementById(`sa-detail-${catId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  return (
    <section className="auditPanel flow saSection" id="security-analysis">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>
            Security Analysis{" "}
            <MetricInfo label="Evidence-based Security Analysis">
              Evaluates 12 defensive review categories, discovered API routes, and dependencies strictly from verified source metadata, live HTTP/TLS probes, and imported reports. Never fabricates results.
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
              onClick={() => onReviewWithAi(expandedCat || null)}
              title="Analyze full repository code, APIs, headers, and security gaps with Wing AI"
            >
              <Sparkles size={13} /> Analyze Full Security with Wing AI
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
            id: "sa-apis",
            value: String(apiEndpoints.length),
            unit: "",
            title: "API routes mapped",
            subtitle: apiEndpoints.length ? "View 07 API Security for details" : "Load repo or capture APIs",
            onClick: () => focusCategoryFromGraph("api-security"),
            chart: <Globe size={18} className={apiEndpoints.length ? "saTone-blue" : "dim"} />,
          },
        ]}
      />

      {/* Real Problem & Coverage Visualizer Graph */}
      <div className="saVisualGrid">
        <ChartCard
          title="Security checks by domain"
          unit="checks"
          source="Measured HTTP, TLS, source guards & imports"
          period="Current snapshot"
        >
          <div className="saChartWrap">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                onClick={(state) => {
                  const catId = state?.activePayload?.[0]?.payload?.id;
                  if (catId) focusCategoryFromGraph(catId);
                }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--dim)" }} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  contentStyle={{
                    background: "var(--tile)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    fontSize: 11.5,
                  }}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.fullTitle} (${p.coverage}% coverage)` : "";
                  }}
                />
                <Bar dataKey="Passed" stackId="a" fill="#34d399" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Review" stackId="a" fill="#fb923c" />
                <Bar dataKey="Failed" stackId="a" fill="#f87171" />
                <Bar dataKey="Info" stackId="a" fill="#60a5fa" />
                <Bar dataKey="Unverified" stackId="a" fill="#52525b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="saGraphLegend mono">
            <span><i style={{ background: "#34d399" }} /> Passed</span>
            <span><i style={{ background: "#fb923c" }} /> Review</span>
            <span><i style={{ background: "#f87171" }} /> Failed</span>
            <span><i style={{ background: "#60a5fa" }} /> Info</span>
            <span><i style={{ background: "#52525b" }} /> Unverified / Not tested</span>
          </div>
        </ChartCard>

        <section className="surface pad saGapCard">
          <div className="row spread">
            <div>
              <h3>Where gaps &amp; problems sit</h3>
              <p className="mono dim" style={{ fontSize: 11 }}>
                Click any item to jump to its full evidence card
              </p>
            </div>
            <ShieldAlert size={18} className="orange" />
          </div>
          <div className="saSpotList">
            {topProblemSpots.length ? (
              topProblemSpots.map((spot) => (
                <button
                  key={`${spot.catId}:${spot.checkId}`}
                  type="button"
                  className="saSpotRow"
                  onClick={() => focusCategoryFromGraph(spot.catId)}
                >
                  <div className="saSpotLeft">
                    <StatusIcon status={spot.status} size={13} />
                    <div>
                      <strong>{spot.title}</strong>
                      <small>{spot.catTitle}{spot.recorded ? ` · ${spot.recorded}` : ""}</small>
                    </div>
                  </div>
                  <StatusBadge status={spot.status} />
                </button>
              ))
            ) : (
              <p className="auditEmpty">All measured checks currently pass with no pending review gaps.</p>
            )}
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
          Click any card or graph bar to inspect real evidence, APIs &amp; dependencies
        </span>
      </div>

      {/* 12-Card Responsive Bento Grid with Feature-Bento Spotlight */}
      <div className="saCardGrid saSpotlightGrid" onPointerMove={handleSpotlightMove}>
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

      {/* Inline Expanded Category Details — Bento Card Redesign */}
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
                  <Sparkles size={12} /> Ask Wing AI about {expandedCat.title}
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

          {/* Structured Bento Check Cards (replaces cramped HTML table) */}
          <div className="saCheckGrid saSpotlightGrid" onPointerMove={handleSpotlightMove}>
            {expandedCat.checks.map((chk) => {
              const firstRef = chk.sourceReferences?.[0];
              const meta = STATUS_META[chk.status] || STATUS_META.UNVERIFIED;
              return (
                <article key={chk.id} className={`saCheckCard saCard-${meta.tint}`}>
                  <div className="saCheckTop">
                    <div>
                      <strong>{chk.title}</strong>
                      <span className="saCheckTime mono dim">
                        <Clock3 size={11} /> {chk.measuredAt ? fmtShortTime(chk.measuredAt) : "Not yet measured"}
                      </span>
                    </div>
                    <StatusBadge status={chk.status} />
                  </div>

                  <div className="saSpecPair">
                    {chk.expected && (
                      <div className="saSpecBox">
                        <small>Expected</small>
                        <span>{chk.expected}</span>
                      </div>
                    )}
                    {chk.recorded && (
                      <div className="saSpecBox">
                        <small>Recorded</small>
                        <span className="mono">{chk.recorded}</span>
                      </div>
                    )}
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
                        onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}
                      >
                        <FileCode2 size={11} />
                        <span>
                          {firstRef.file}
                          {firstRef.line ? `:${firstRef.line}` : ""}
                        </span>
                      </button>
                    ) : (
                      <span className="mono dim" style={{ fontSize: 11 }}>Evidence: {chk.evidenceType}</span>
                    )}
                    {firstRef && (
                      <button
                        type="button"
                        className="textLink"
                        style={{ fontSize: 11.5 }}
                        onClick={() => onOpenFile?.(firstRef.file, firstRef.line)}
                      >
                        Open source →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Rich Real Ecosystem View inside 02. Dependencies */}
          {expandedCat.id === "dependencies" && depsInfo.total > 0 && (
            <div className="saSubBento">
              <div className="row spread wrap gap">
                <div>
                  <h5>Package Ecosystem &amp; Verification State</h5>
                  <p className="dim" style={{ fontSize: 11.5 }}>
                    {depsInfo.imported} actively imported · {Math.max(0, depsInfo.total - depsInfo.imported)} declared only · {depsInfo.runtime} runtime · {depsInfo.dev} dev · Lockfiles: {depsInfo.lockfiles.length ? depsInfo.lockfiles.join(", ") : "none observed"}
                  </p>
                </div>
                <span className="mono dim" style={{ fontSize: 11 }}>
                  Installed state &amp; CVEs require an audit report
                </span>
              </div>
              <div className="saPkgVisBar" aria-label="Imported vs declared ratio">
                <span
                  className="saPkgSegImported"
                  style={{ width: `${Math.round((depsInfo.imported / Math.max(1, depsInfo.total)) * 100)}%` }}
                  title={`${depsInfo.imported} imported`}
                />
                <span
                  className="saPkgSegDeclared"
                  style={{ width: `${Math.max(0, 100 - Math.round((depsInfo.imported / Math.max(1, depsInfo.total)) * 100))}%` }}
                  title="Declared in package.json only"
                />
              </div>
              <div className="saPkgChipWrap">
                {depsInfo.items.slice(0, 24).map((pkg, idx) => (
                  <span
                    key={`${pkg.name}-${idx}`}
                    className={`saPkgChip ${pkg.imported ? "is-imported" : ""}`}
                    title={`${pkg.file} · ${pkg.dev ? "devDependency" : "runtime"} · ${pkg.imported ? "matched static import" : "not matched in scanned imports"}`}
                  >
                    <strong>{pkg.name}</strong>
                    {pkg.version && <small className="mono">{pkg.version}</small>}
                    <em>{pkg.imported ? "imported" : pkg.dev ? "dev" : "declared"}</em>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Rich Real Discovered API Endpoints View inside 07. API Security */}
          {expandedCat.id === "api-security" && (
            <div className="saSubBento">
              <div className="row spread wrap gap">
                <div>
                  <h5>Discovered APIs &amp; Real Protection Breakdown ({apiEndpoints.length})</h5>
                  <p className="dim" style={{ fontSize: 11.5 }}>
                    Lists every discovered route from source code &amp; captured traffic with observed guards and exact reasoning.
                  </p>
                </div>
              </div>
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
                            onClick={() => onOpenFile?.(ep.file, ep.line)}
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

          {/* Recommendations, Verification Steps & Official Documentation Bento Cards */}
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
