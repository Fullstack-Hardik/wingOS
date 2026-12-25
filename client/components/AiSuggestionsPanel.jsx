"use client";
import { useState } from "react";
import { Sparkles, Copy, Check, Code2, Loader2, Play } from "lucide-react";

export function FindingItem({ f, onViewSource = null }) {
  const [expanded, setExpanded] = useState(f.severity === "critical" || f.severity === "high");
  const [copied, setCopied] = useState(false);

  async function copyPrompt(e) {
    e.stopPropagation();
    await navigator.clipboard.writeText(f.repairPrompt || "").catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <article className="outcomeCard">
      <button
        type="button"
        className="outcomeHead"
        onClick={() => setExpanded((o) => !o)}
        aria-expanded={expanded}
      >
        <div className="row gap wrap" style={{ flex: 1, textAlign: "left" }}>
          <span className={"sevTag " + f.severity}>{f.severity}</span>
          <span className={"certTag " + (f.confidence || "confirmed").toLowerCase()}>
            {f.confidence}
          </span>
          <span className="pillBadge" style={{ fontSize: 10 }}>{f.category}</span>
          <strong>{f.title}</strong>
        </div>
        <span className="mono dim" style={{ fontSize: 11 }}>
          {expanded ? "Hide" : "Details"}
        </span>
      </button>

      {expanded && (
        <div className="outcomeBody">
          <dl className="outcomeGrid">
            <div>
              <dt>Simple Explanation</dt>
              <dd>{f.simpleExplanation}</dd>
            </div>
            <div>
              <dt>Technical Evidence</dt>
              <dd className="mono">{f.evidence}</dd>
            </div>
            {f.affectedUrl && (
              <div>
                <dt>Affected URL / File</dt>
                <dd className="mono">{f.affectedUrl}</dd>
              </div>
            )}
            <div>
              <dt>{f.rootCause ? "Verified Root Cause" : "Possible Root Cause"}</dt>
              <dd>{f.rootCause || f.possibleRootCause || "Further runtime evidence needed."}</dd>
            </div>
            <div>
              <dt>Suggested Fix</dt>
              <dd className="orange">{f.suggestedFix}</dd>
            </div>
            <div>
              <dt>Expected Benefit</dt>
              <dd>{f.expectedBenefit}</dd>
            </div>
            {f.sourceRef?.file && (
              <div>
                <dt>Source Reference ({f.sourceRef.status || "Mapped"})</dt>
                <dd className="mono">
                  {f.sourceRef.file}
                  {f.sourceRef.line ? `:${f.sourceRef.line}` : ""}
                </dd>
              </div>
            )}
          </dl>

          <div className="row gap wrap" style={{ paddingTop: 12 }}>
            <button type="button" className="btn small secondary" onClick={copyPrompt}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Prompt Copied" : "Copy Repair Prompt"}
            </button>
            {onViewSource && f.sourceRef?.file && !f.sourceRef.file.startsWith("http") && (
              <button
                type="button"
                className="btn small secondary"
                onClick={() => onViewSource(f.sourceRef.file, f.sourceRef.line)}
              >
                <Code2 size={13} /> View Source
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

export default function AiSuggestionsPanel({
  title = "AI Suggestions & Repair Prompts",
  findings = [],
  aiStatus = {},
  planResult = null,
  execResult = null,
  aiBusy = "",
  onRunPlanner = null,
  onRunExecutor = null,
  onViewSource = null,
}) {
  const plannerState = aiStatus?.planner || "Unknown";
  const execState = aiStatus?.executor || aiStatus?.manager || "Unknown";

  return (
    <section className="surface pad flow aiSuggestionsBox">
      <div className="row spread wrap gap">
        <div className="row gap">
          <Sparkles size={16} className="orange" />
          <h3>{title}</h3>
        </div>
        <div className="row gap wrap">
          <span className={"statusPill " + (plannerState === "Available" ? "ok" : "warn")}>
            Planner: {plannerState}
          </span>
          <span className={"statusPill " + (execState === "Available" ? "ok" : "warn")}>
            Executor: {execState}
          </span>
          {onRunPlanner && (
            <button
              type="button"
              className="btn small secondary"
              disabled={Boolean(aiBusy)}
              onClick={onRunPlanner}
            >
              {aiBusy === "plan" ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
              Auto Plan
            </button>
          )}
          {onRunExecutor && (
            <button
              type="button"
              className="btn small"
              disabled={Boolean(aiBusy)}
              onClick={onRunExecutor}
            >
              {aiBusy === "exec" ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
              Run AI Executor
            </button>
          )}
        </div>
      </div>

      {planResult?.plan && (
        <div className="aiOutputBox">
          <div className="row spread">
            <span className="label">AI Planner ({planResult.model}{planResult.fallbackUsed ? " · fallback" : ""})</span>
          </div>
          <p className="answer">{planResult.plan}</p>
        </div>
      )}

      {execResult?.answer && (
        <div className="aiOutputBox">
          <div className="row spread">
            <span className="label">AI Executor ({execResult.model}{execResult.fallbackUsed ? " · fallback" : ""})</span>
          </div>
          <p className="answer">{execResult.answer}</p>
        </div>
      )}

      {findings.length > 0 ? (
        <div className="flow">
          {findings.slice(0, 6).map((f) => (
            <FindingItem key={f.id} f={f} onViewSource={onViewSource} />
          ))}
        </div>
      ) : (
        <p className="hint" style={{ marginTop: 0 }}>
          No actionable issues flagged for this section yet. Run inspection or click Auto Plan once telemetry is collected.
        </p>
      )}
    </section>
  );
}
