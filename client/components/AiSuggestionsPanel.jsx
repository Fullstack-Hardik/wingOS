"use client";
import { useEffect, useState } from "react";
import { Sparkles, Copy, Check, Code2, Loader2, Play } from "lucide-react";

export function FindingItem({ f, onViewSource = null }) {
  const [expanded, setExpanded] = useState(false);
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

export default function AiSuggestionsPanel({ section = "overview", findings = [], execResult = null, aiBusy = "", onRunExecutor, onViewSource }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [instruction, setInstruction] = useState("");
  const [scope, setScope] = useState("All findings");
  const categories = [...new Set(findings.map(f=>f.category).filter(Boolean))];
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (execResult?.answer) setDraft(execResult.answer); }, [execResult]);
  return (
    <aside className="repairDock" aria-label="AI repair assistant">
      <button type="button" className="btn small" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Sparkles size={15} /> {open ? "Minimize assistant" : "AI repair assistant"} {findings.length ? "· " + findings.length : ""}
      </button>
      {open && <section className="surface pad flow repairDrawer">
        <h3>Wing AI · Repair prompts</h3><label>Repair category<select value={scope} onChange={e=>{setScope(e.target.value);setDraft("");}}>{["All findings", ...categories].map(c=><option key={c}>{c}</option>)}</select></label>
        <p className="hint">Generate one editable coding prompt from the current project evidence.</p>
        <textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Optional: focus on a specific issue or request a rewrite" />
        <button type="button" className="btn small" disabled={Boolean(aiBusy)} onClick={() => onRunExecutor?.(["Focus category: "+scope, "Current workspace: "+section, instruction, draft ? "Rewrite previous prompt:\n"+draft : ""].filter(Boolean).join("\n\n"))}>
          {aiBusy ? "Analyzing…" : draft ? "Rewrite prompt" : "Generate prompt"}
        </button>
        {draft && <>
          <textarea rows={10} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Editable repair prompt" />
          <button type="button" className="btn small secondary" onClick={async () => { try { await navigator.clipboard.writeText(draft); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy prompt"}</button>
        </>}
        {findings.length > 0 && <details><summary>Evidence and findings ({findings.length})</summary><div className="flow">{findings.slice(0, 6).map((f) => <FindingItem key={f.id} f={f} onViewSource={onViewSource} />)}</div></details>}
      </section>}
    </aside>
  );
}
