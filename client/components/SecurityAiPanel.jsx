"use client";

import { useEffect, useState } from "react";
import {
  X,
  Sparkles,
  Copy,
  Check,
  FileCode2,
  RefreshCw,
  ShieldAlert,
  Wrench,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Info,
} from "lucide-react";
import { buildFindingAiPrompt } from "../lib/security-dashboard.mjs";

const SAFE_LINE_MASK_RE = /\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|private.?key)\b|-----BEGIN|['"`][A-Za-z0-9+/=_-]{28,}['"`]/i;

export default function SecurityAiPanel({
  finding,
  mode = "review", // "review" | "fix"
  projectName = "Project",
  commitSha = null,
  readSourceFile,
  onOpenFile,
  onOpenWingAi,
  onRecheck,
  rechecking = false,
  onClose,
}) {
  const [copiedId, setCopiedId] = useState("");
  const [snippet, setSnippet] = useState(null);
  const [tab, setTab] = useState(mode);

  useEffect(() => {
    setTab(mode);
  }, [mode, finding?.id]);

  useEffect(() => {
    if (!finding?.fileRef?.file || !readSourceFile) {
      setSnippet(null);
      return;
    }
    let cancelled = false;
    setSnippet({ loading: true, lines: [], error: "" });
    readSourceFile({ path: finding.fileRef.file, size: 1000, sensitive: false })
      .then((content) => {
        if (cancelled) return;
        const raw = String(content || "").split(/\r?\n/);
        const target = finding.fileRef.line ? Number(finding.fileRef.line) : 1;
        const start = Math.max(1, target - 6);
        const end = Math.min(raw.length, start + 18);
        const lines = raw.slice(start - 1, end).map((text, idx) => ({
          num: start + idx,
          text: SAFE_LINE_MASK_RE.test(text) ? "[redacted sensitive line]" : text.slice(0, 220),
          hit: Boolean(finding.fileRef.line && start + idx === Number(finding.fileRef.line)),
        }));
        setSnippet({ loading: false, lines, error: "" });
      })
      .catch(() => {
        if (cancelled) return;
        setSnippet({ loading: false, lines: [], error: "Source preview unavailable. Use configuration guidance below or open the file in the editor." });
      });
    return () => {
      cancelled = true;
    };
  }, [finding?.id, finding?.fileRef?.file, finding?.fileRef?.line, readSourceFile]);

  if (!finding) return null;

  const aiPrompt = buildFindingAiPrompt(finding, projectName, commitSha);
  const fixSummaryText = finding.remediation.length
    ? finding.remediation.map((r, i) => `${i + 1}. ${r}`).join("\n")
    : "Review this finding against your project configuration and security requirements.";

  async function copy(id, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1600);
    } catch {}
  }

  return (
    <div className="saiBackdrop" role="dialog" aria-modal="true" aria-label={`Security review: ${finding.title}`} onClick={onClose}>
      <aside className="saiDrawer" onClick={(e) => e.stopPropagation()}>
        <div className="saiHead">
          <div className="saiTitleWrap">
            <span className="saiBadgeRow">
              <span className={`scSevPill sev-${finding.severity === "Critical" ? "crit" : finding.severity === "High" ? "high" : finding.severity === "Medium" ? "med" : finding.severity === "Low" ? "low" : finding.severity === "Informational" ? "info" : "none"}`}>
                {finding.severity}
              </span>
              <span className={`saStatusBadge saTone-${finding.statusMeta?.tone || "grey"}`}>
                {finding.status}
              </span>
              <span className="tbBadge">Confidence: {finding.confidence}</span>
            </span>
            <h3>{finding.title}</h3>
            <small className="dim">{finding.categoryTitle} · {finding.affectedResource}</small>
          </div>
          <button type="button" className="icon" onClick={onClose} aria-label="Close AI review panel">
            <X size={18} />
          </button>
        </div>

        <div className="saiTabs" role="tablist" aria-label="Review mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "review"}
            className={tab === "review" ? "is-active" : ""}
            onClick={() => setTab("review")}
          >
            <Sparkles size={13} /> Review with AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "fix"}
            className={tab === "fix" ? "is-active" : ""}
            onClick={() => setTab("fix")}
          >
            <Wrench size={13} /> Fix Guidance
          </button>
        </div>

        <div className="saiBody">
          {tab === "review" ? (
            <>
              <div className="saiBlock">
                <h4><ShieldAlert size={14} /> 1. What is the problem?</h4>
                <p>{finding.summary}</p>
              </div>

              <div className="saiBlock">
                <h4><FileCode2 size={14} /> 2. Where does it exist?</h4>
                <p className="mono" style={{ fontSize: 12 }}>{finding.affectedResource}</p>
                {finding.fileRef && (
                  <button type="button" className="textLink" style={{ fontSize: 11.5 }} onClick={() => onOpenFile?.(finding.fileRef.file, finding.fileRef.line)}>
                    Open in editor →
                  </button>
                )}
              </div>

              <div className="saiBlock">
                <h4><Info size={14} /> 3. Supporting evidence</h4>
                <p><strong>Observed:</strong> {finding.observed}</p>
                {finding.expected && <p><strong>Expected:</strong> {finding.expected}</p>}
                {finding.evidence?.length > 0 && (
                  <ul>
                    {finding.evidence.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                )}
              </div>

              <div className="saiBlock">
                <h4><AlertTriangle size={14} /> 4. Why this matters &amp; practical impact</h4>
                <p>{finding.whyItMatters}</p>
                <p className="dim">{finding.impact}</p>
              </div>

              <div className="saiBlock">
                <h4><CheckCircle2 size={14} /> 5. How to verify after fixing</h4>
                {finding.verificationSteps?.length ? (
                  <ul>{finding.verificationSteps.map((v, i) => <li key={i}>{v}</li>)}</ul>
                ) : (
                  <p className="dim">After applying the change, click <strong>Recheck Security</strong> below to confirm the updated result.</p>
                )}
              </div>

              {finding.references?.length > 0 && (
                <div className="saiBlock">
                  <h4>References</h4>
                  <ul className="saDocList">
                    {finding.references.map((ref) => (
                      <li key={ref.id}>
                        <a href={ref.url} target="_blank" rel="noopener noreferrer" className="textLink">
                          <span>{ref.title}</span> <ExternalLink size={11} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="saiBlock">
                <div className="row spread gap">
                  <h4><Wrench size={14} /> Recommended Remediation</h4>
                  <button type="button" className="saCopyChip" onClick={() => copy("fix-sol", fixSummaryText)}>
                    {copiedId === "fix-sol" ? <Check size={11} className="saTone-green" /> : <Copy size={11} />}
                    {copiedId === "fix-sol" ? "Copied" : "Copy Solution"}
                  </button>
                </div>
                {finding.remediation?.length ? (
                  <ul>{finding.remediation.map((r, i) => <li key={i}>{r}</li>)}</ul>
                ) : (
                  <p className="dim">No automated change required for this item right now. Verify manually if this resource is sensitive.</p>
                )}
              </div>

              {finding.fileRef ? (
                <div className="saiBlock">
                  <div className="row spread gap">
                    <h4><FileCode2 size={14} /> Observed Code ({finding.fileRef.file}{finding.fileRef.line ? `:${finding.fileRef.line}` : ""})</h4>
                    {snippet?.lines?.length > 0 && (
                      <button type="button" className="saCopyChip" onClick={() => copy("fix-code", snippet.lines.map((l) => l.text).join("\n"))}>
                        {copiedId === "fix-code" ? <Check size={11} className="saTone-green" /> : <Copy size={11} />}
                        {copiedId === "fix-code" ? "Copied" : "Copy Code"}
                      </button>
                    )}
                  </div>
                  {snippet?.loading ? (
                    <p className="dim mono" style={{ fontSize: 11.5 }}>Loading source snippet…</p>
                  ) : snippet?.error ? (
                    <p className="dim" style={{ fontSize: 12 }}>{snippet.error}</p>
                  ) : snippet?.lines?.length ? (
                    <pre className="saCodePre mono">
                      {snippet.lines.map((l) => (
                        <div key={l.num} className={`saCodeLine ${l.hit ? "is-hit" : ""}`}>
                          <span className="saLineNo">{l.num}</span>
                          <span>{l.text || " "}</span>
                        </div>
                      ))}
                    </pre>
                  ) : null}
                  <p className="dim" style={{ fontSize: 11 }}>
                    WingOS never modifies your project files automatically. Review and apply changes explicitly in your editor or repository.
                  </p>
                </div>
              ) : (
                <div className="saiBlock">
                  <h4>Configuration Guidance</h4>
                  <p className="dim">
                    Source code line references are not linked for this finding. Use the remediation steps above or click <strong>Ask Wing AI</strong> for stack-specific configuration examples without fabricating missing files.
                  </p>
                </div>
              )}

              <div className="saiBlock">
                <div className="row spread gap">
                  <h4><Sparkles size={14} /> Ready-to-Use AI Fix Prompt</h4>
                  <button type="button" className="saCopyChip" onClick={() => copy("fix-prompt", aiPrompt)}>
                    {copiedId === "fix-prompt" ? <Check size={11} className="saTone-green" /> : <Copy size={11} />}
                    {copiedId === "fix-prompt" ? "Copied!" : "Copy Prompt"}
                  </button>
                </div>
                <pre className="saiPromptPre mono">{aiPrompt}</pre>
              </div>
            </>
          )}
        </div>

        <div className="saiFoot">
          {onOpenWingAi && (
            <button type="button" className="btn small" onClick={() => onOpenWingAi(finding, aiPrompt)}>
              <Sparkles size={13} /> Ask Wing AI
            </button>
          )}
          <button type="button" className="btn small secondary" onClick={() => copy("foot-sol", aiPrompt)}>
            {copiedId === "foot-sol" ? <Check size={12} className="saTone-green" /> : <Copy size={12} />}
            {copiedId === "foot-sol" ? "Copied!" : "Copy Solution"}
          </button>
          {onRecheck && (
            <button type="button" className="btn small secondary" disabled={rechecking} onClick={onRecheck}>
              <RefreshCw size={12} className={rechecking ? "spin" : ""} /> Recheck Security
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
