"use client";
import { useEffect, useRef, useState } from "react";
import {
  X,
  Copy,
  Check,
  Plus,
  ArrowUp,
  History,
  FileCode2,
  Sparkles,
  Wand2,
  Paperclip,
  Zap,
} from "lucide-react";
import { AgentWorkflow, Markdown, PixelDotsLoader } from "./ui/ai-agent-response";
import { api } from "../lib/api.mjs";

export function WingAiIcon({ size = 16 }) {
  return <Sparkles size={size} />;
}

const makeId = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const newThread = () => ({ id: makeId(), title: "New chat", at: Date.now(), messages: [] });

function restore(scope, section) {
  try {
    const stored = JSON.parse(localStorage.getItem("wing-chat-v2:" + scope) || "null");
    if (Array.isArray(stored) && stored.length) {
      const valid = stored.filter((t) => t?.id && Array.isArray(t.messages)).slice(0, 12);
      if (valid.length) return valid;
    }
    const old = JSON.parse(sessionStorage.getItem("wing-review:" + scope + ":" + section) || "[]");
    if (Array.isArray(old) && old.length) {
      return [
        {
          ...newThread(),
          title: "Previous review",
          messages: old.slice(-10).map((m) => ({
            question: String(m.question || ""),
            answer: String(m.answer || ""),
            at: Date.now(),
          })),
        },
      ];
    }
  } catch {}
  return [newThread()];
}

const fmtTime = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
const sourcePath = (value) =>
  typeof value === "string" &&
  !/^(?:https?|data|blob):/i.test(value) &&
  !value.includes("..") &&
  /\.[cm]?[jt]sx?$/i.test(value);

export default function WingAiDrawer({
  open,
  onClose,
  syncing,
  syncError,
  project,
  scope,
  section,
  label,
  audit,
  details = {},
  findings = [],
  knowledge = {},
  refreshStatus = {},
  autoSync,
  onToggleSync,
  activeFile,
  highlightLines = [],
  repoCode,
  linked,
  onOpenSource,
  onOpenCodeInEditor,
}) {
  const [threads, setThreads] = useState(() => restore(scope, section));
  const [threadId, setThreadId] = useState(() => threads[0]?.id);
  const [draft, setDraft] = useState("");
  const [speedMode, setSpeedMode] = useState("balanced");
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const [promptBusyIdx, setPromptBusyIdx] = useState(-1);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [includeSource, setIncludeSource] = useState(true);
  const [attachments, setAttachments] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [selectedFinding, setSelectedFinding] = useState(null);

  const dialog = useRef(null);
  const closing = useRef(false);
  const [expanded,expand]=useState(false);
  const [picker, setPicker] = useState(false);
  const modes = { fast: "Quick", balanced: "Balanced", deep: "Deep" };
  function animatePanel(reverse) {
    const el = dialog.current;
    if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = el.getBoundingClientRect();
    const source = document.querySelector(".wingNextToggle");
    const origin = source?.getBoundingClientRect();
    const x = (origin ? origin.left + origin.width/2 : innerWidth-50) - box.left - box.width/2;
    const y = (origin ? origin.top + origin.height/2 : innerHeight-40) - box.top - box.height/2;
    return el.animate([
      {transform:"translate("+x+"px,"+y+"px) scale(.08)",opacity:0},
      {transform:"translate(0,0) scale(1)",opacity:1}
    ],{duration:reverse?200:320,easing:reverse?"ease-in":"cubic-bezier(.2,.8,.2,1)",direction:reverse?"reverse":"normal",fill:"both"});
  }
  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    const motion = animatePanel(true);
    if (motion) motion.finished.then(onClose,onClose);
    else onClose();
  }
  const threadRef = useRef(null);
  const controller = useRef(null);
  const input = useRef(null);
  const attachRef = useRef(null);

  const active = threads.find((t) => t.id === threadId) || threads[0];
  const messages = active?.messages || [];
  const canReadSource = Boolean(linked && !syncError && /^[a-f0-9]{40}$/i.test(repoCode?.commit || ""));

  const revision = section === "performance"
    ? [repoCode?.commit, audit?.measuredAt || knowledge.seo?.at, audit?.provider, audit?.focus, audit?.source].join(":")
    : section === "security"
      ? [repoCode?.commit, knowledge.security?.analyzedAt, knowledge.security?.focusCategory?.id, knowledge.revision].join(":")
      : knowledge.revision;
  const projectKnowledge = { ...knowledge, source:syncError ? {status:"Refresh failed. Source unverified."} : knowledge.source, threadGoals: messages.filter(m=>m.section===section).slice(-3).map(m=>m.question.slice(0,150)), audit, api: section === "api-testing" ? details : undefined };

  const save = (next) => {
    setThreads(next);
    try {
      localStorage.setItem("wing-chat-v2:" + scope, JSON.stringify(next));
    } catch {
      setError("Chat could not be saved in browser storage.");
    }
  };

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) { dialog.current.showModal(); animatePanel(false); }
    if (open && details?.seoFocus && !draft.trim()) {
      const f = details.seoFocus;
      setDraft(`Review the current ${f.category} report. Prioritize failures and warnings by impact. Separate measurement errors and manual checks. Suggest minimal fixes with evidence and retest steps. Preserve passing checks.`);
    } else if (open && details?.securityFocus) {
      const s = details.securityFocus;
      setDraft(`Review opened card "${s.title}" (${s.status}${s.highlight ? ` · ${s.highlight}` : ""}). Show observed facts, code structure / highlighted issues, compatible fixes, and explicit Verification Steps in the generated fix prompt.`);
    } else if (open && section === "security" && !draft.trim()) {
      setDraft("Analyze the repository code structure, discovered API routes, dependencies, HTTP headers, TLS health, and Security Analysis cards. Explain where gaps are and include exact Verification Steps in a ready-to-paste fix prompt.");
    }
    return () => controller.current?.abort();
  }, [open, details?.seoFocus, details?.securityFocus]);

  const scrollToBottom = () => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  useEffect(() => {
    const raf = requestAnimationFrame(scrollToBottom);
    return () => cancelAnimationFrame(raf);
  }, [messages.length, pending, promptBusyIdx, threadId, open]);

  async function handleAttachFiles(e) {
    const files = Array.from(e.target.files || []).slice(0, 5);
    e.target.value = "";
    if (!files.length) return;
    const loaded = [];
    for (const f of files) {
      if (f.size > 150_000) {
        setError(`"${f.name}" exceeds 150 KB text limit.`);
        continue;
      }
      if (/(\.env|\.pem|\.key|id_rsa)/i.test(f.name)) {
        setError(`Skipped sensitive file "${f.name}".`);
        continue;
      }
      try {
        const content = await f.text();
        loaded.push({ id: makeId(), name: f.name, size: f.size, content: content.slice(0, 6000) });
      } catch {
        setError(`Could not read "${f.name}".`);
      }
    }
    if (loaded.length) {
      setAttachments((prev) => [...prev, ...loaded].slice(0, 5));
    }
  }

  function startNew() {
    const thread = newThread();
    save([thread, ...threads.filter((t) => t.messages.length)].slice(0, 12));
    setThreadId(thread.id);
    setDraft("");
    setSelectedFinding(null);
    setHistoryOpen(false);
    setAttachments([]);
    setError("");
  }

  async function send(e) {
    e.preventDefault();
    const question = draft.trim();
    if (syncing || !question || pending || controller.current || !active) return;
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setError("");

    const chosen = findings.find((f) => f.id === selectedFinding);
    const safeFinding = chosen
      ? knowledge.findings?.find((f) => f.title === chosen.title) || {
          title: chosen.title,
          category: chosen.category,
          severity: chosen.severity,
        }
      : null;
    const candidate = chosen?.sourceRef;
    const selectedSource =
      sourcePath(candidate?.file) && Number.isInteger(candidate.line)
        ? { file: candidate.file, line: candidate.line }
        : sourcePath(activeFile?.path)
          ? { file: activeFile.path, line: highlightLines[0] || 1 }
          : null;
    const attachedPayload = attachments.map((a) => ({
      name: a.name,
      snippet: a.content.slice(0, 1800),
    }));

    try {
      const result = await api(
        "ai/repair",
        {
          mode: "project-chat",
          speedMode,
          category: section === "api-testing" ? "API" : label || "Project",
          title: chosen?.title || "Project review",
          prompt: question,
          project: { name: project.name, envType: project.envType },
          projectId: project.localOnly ? undefined : project.id,
          projectKnowledge,
          includeSource: includeSource && canReadSource,
          repoRevision: canReadSource ? repoCode.commit : undefined,
          selectedSource,
          activeFile: attachments[0]
            ? { path: attachments[0].name, content: attachments[0].content }
            : undefined,
          evidence: JSON.stringify({
            selectedFinding: safeFinding,
            attachedFiles: attachedPayload.length ? attachedPayload : undefined,
            previous: messages
              .filter((m) => m.revision === revision)
              .slice(-3)
              .map((m) => ({ q: m.question.slice(0, 180), a: m.answer.slice(0, 280) })),
          }).slice(0, 2000),
        },
        "POST",
        request.signal,
      );
      if (!result.output) throw Error("No answer returned.");
      const entry = {
        question,
        section,
        attachedNames: attachments.map((a) => a.name),
        answer: result.output,
        trace: result.trace || [],
        durationMs: result.durationMs || 0,
        speedMode: result.speedMode || speedMode,
        latestCommit: result.latestCommit || null,
        maxTokensUsed: result.maxTokensUsed || 0,
        at: Date.now(),
        revision,
        model: result.model,
        sourceReads: result.sourceReads || [],
      };
      save(
        threads.map((t) =>
          t.id === active.id
            ? {
                ...t,
                title: t.messages.length ? t.title : question.slice(0, 60),
                at: Date.now(),
                messages: [...t.messages, entry].slice(-20),
              }
            : t,
        ),
      );
      setDraft("");
      setSelectedFinding(null);
    } catch (err) {
      if (!request.signal.aborted) setError(err.message || "AI review failed.");
    } finally {
      controller.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  async function generatePromptFor(msg, idx) {
    if (pending || promptBusyIdx >= 0 || !active) return;
    setPromptBusyIdx(idx);
    setError("");
    try {
      const result = await api("ai/repair", {
        mode: "generate-prompt",
        speedMode: speedMode === "fast" ? "balanced" : speedMode,
        category: section === "api-testing" ? "API" : section === "security" ? "Security" : label || "Project",
        title: `Prompt for: ${String(msg.question || "").slice(0, 60)}`,
        prompt: [
          `User goal: ${String(msg.question || "").slice(0, 1600)}`,
          (msg.revision !== revision || section === "performance")
            ? "Use only the current report and source evidence. Treat any measurements in the old question as historical. Prioritize actionable checks, preserve passes and give a retest for each change."
            : section === "security"
              ? "Use only verified project evidence and defensive security references. List observed gaps, missing evidence, compatible fixes, strict constraints (do not break unrelated features), and exact verification tests."
              : `Prior analysis summary: ${String(msg.answer || "").slice(0, 1000)}`,
          "Emit final ready-to-paste engineering instructions directly (never ask another AI to write a prompt).",
        ].join("\n\n"),
        project: { name: project.name, envType: project.envType },
        projectId: project.localOnly ? undefined : project.id,
        projectKnowledge,
        selectedSource: sourcePath(activeFile?.path) ? {file:activeFile.path,line:highlightLines[0] || 1} : undefined,
        includeSource: includeSource && canReadSource,
        repoRevision: canReadSource ? repoCode.commit : undefined,
        evidence: JSON.stringify({
          activePage: label || section,
          sourceRevision: canReadSource ? repoCode.commit : undefined,
        }),
      });
      if (!result.output) throw Error("Could not generate prompt.");
      save(
        threads.map((t) =>
          t.id === active.id
            ? {
                ...t,
                messages: t.messages.map((item, mi) =>
                  mi === idx
                    ? {
                        ...item,
                        promptRevision: revision,
                        generatedPrompt: result.output,
                        generatedPromptModel: result.model,
                        generatedPromptMs: result.durationMs,
                      }
                    : item,
                ),
              }
            : t,
        ),
      );
    } catch (err) {
      setError(err.message || "Prompt generation failed.");
    } finally {
      setPromptBusyIdx(-1);
    }
  }

  async function buildQuickPromptText() {
    const f = details?.securityFocus;
    const steps = (f?.verificationSteps || knowledge?.security?.focusCategory?.verificationSteps || [])
      .map((s, i) => `${i + 1}. ${s}`)
      .join("\n");
    return [
      `# Fix Security Domain: ${f?.title || "Project Security"}`,
      `Project: ${project.name} · Revision: ${repoCode?.commit?.slice(0, 7) || "unlinked"} · Status: ${f?.status || "Review"}`,
      `Scope: Analyze the real code and runtime evidence in ${f?.title || "Security Analysis"} and fix only verified gaps without breaking unrelated features.`,
      steps ? `Verification Steps:\n${steps}` : "Verification Steps:\n1. Re-run Security Analysis and confirm zero regressions on existing tests.",
    ].join("\n\n");
  }

  async function copy(value, idx = -1) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(-1), 1400);
    } catch {
      setError("Clipboard unavailable.");
    }
  }

  if (!open) return null;

  return (
    <dialog
      className={"wingAiChatShell wingAiDarker"+(expanded?" expanded":"")}
      ref={dialog}
      onCancel={e=>{e.preventDefault();dismiss()}}
      onClick={(e) => {
        if (e.target === dialog.current && e.clientX < dialog.current.getBoundingClientRect().left) {
          dismiss();
        }
      }}
      aria-label="Wing AI"
    >

      <div className="wingAiChatHead wingInlineTools">
        <div className="wingAiHeaderLabel">

          <strong>Wing AI</strong>
        </div>

        <div className="wingAiHeadActions">
          <button
            type="button"
            className={`wingAiAutoSenseBtn ${autoSync ? "is-on" : ""}`}
            aria-pressed={autoSync}
            onClick={onToggleSync}
            title="Automatically keep repository and page context updated"
          >
            <Zap size={11} className={refreshStatus.state === "refreshing" ? "spin" : ""} />
            <span>Auto sense</span>
          </button>
          <button
            type="button"
            className="wingAiIconBtn"
            title="History"
            aria-label="Chat history"
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <History size={14} />
          </button>
          <button
            type="button"
            className="wingAiIconBtn"
            title="New chat"
            aria-label="New chat"
            disabled={pending}
            onClick={startNew}
          >
            <Plus size={15} />
          </button>
          <button type="button" className="wingAiIconBtn" title="Toggle fullscreen" aria-label="Toggle fullscreen" aria-pressed={expanded} onClick={()=>expand(!expanded)}>{expanded?"↙":"⛶"}</button>
          <button type="button" className="wingAiIconBtn" aria-label="Close Wing AI" onClick={dismiss}>
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Expandable Chat History popover */}
      {historyOpen && (
        <div className="wingAiGatePanel wingAiNoScroll">
          {threads.some((t) => t.messages.length > 0) && (
            <div className="row spread" style={{ padding: "2px 6px 6px", borderBottom: "1px solid var(--line)", marginBottom: 4 }}>
              <span className="dim" style={{ fontSize: 11 }}>Project chat history</span>
              <button
                type="button"
                className="textLink"
                style={{ fontSize: 11 }}
                disabled={pending}
                onClick={() => {
                  const fresh = newThread();
                  save([fresh]);
                  setThreadId(fresh.id);
                  setDraft("");
                  setSelectedFinding(null);
                  setHistoryOpen(false);
                }}
              >
                Clear project history
              </button>
            </div>
          )}
          {threads.map((t) => (
            <div className="wingAiHistItem" key={t.id}>
              <button
                type="button"
                className={`wingAiHistBtn ${t.id === active?.id ? "is-active" : ""}`}
                disabled={pending}
                onClick={() => {
                  setThreadId(t.id);
                  setDraft("");
                  setSelectedFinding(null);
                  setHistoryOpen(false);
                }}
              >
                <span>{t.title}</span>
                <small>{t.messages.length} msg</small>
              </button>
              <button
                type="button"
                className="wingAiIconBtn"
                aria-label={"Delete " + t.title}
                onClick={() => {
                  const next = threads.filter((x) => x.id !== t.id);
                  if (!next.length) next.push(newThread());
                  save(next);
                  if (active?.id === t.id) setThreadId(next[0].id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Clean Auto-Scrolling Chat Feed (no subtitle clutter, hidden scrollbar) */}
      <div className="wingAiChatFeed wingAiNoScroll" ref={threadRef} aria-live="polite">
        {!messages.length && !pending && (
          <div className="wingAiWelcome">
            <h2>Review {label || "this project"}</h2>
            <p>{syncing ? "Refreshing source…" : canReadSource && includeSource ? "Relevant code excerpts from "+repoCode.commit.slice(0,8)+" will be sent with your question." : "Using available project evidence."}</p>
            {section === "security" && (
              <button
                type="button"
                className="btn small secondary"
                style={{ marginBottom: 6 }}
                onClick={async () => copy(await buildQuickPromptText(), 9999)}
              >
                {copiedIdx === 9999 ? <Check size={12} /> : <Copy size={12} />}
                {copiedIdx === 9999
                  ? "Copied Fix Prompt"
                  : `Copy ${details?.securityFocus?.title || "Security"} Fix Prompt`}
              </button>
            )}
          </div>
        )}

        {messages.map((m, i) => (
          <article className="wingAiTurn" key={i}>
            <div className="wingAiUserMsg">
              {m.attachedNames?.length > 0 && (
                <div className="wingAiMsgFiles">
                  {m.attachedNames.map((fn) => (
                    <span key={fn} className="wingAiFileChipSmall">
                      <FileCode2 size={10} /> {fn}
                    </span>
                  ))}
                </div>
              )}
              <span>{m.question}</span>
            </div>
            <div className="wingAiBotMsg">
              {m.trace?.length ? (
                <AgentWorkflow
                  phases={[{ trace: m.trace, message: m.answer }]}
                  stream={i === messages.length - 1 && !pending}
                  onOpenInEditor={onOpenCodeInEditor}
                  onProgress={scrollToBottom}
                  defaultExpanded={false}
                />
              ) : (
                <Markdown text={m.answer} onOpenInEditor={onOpenCodeInEditor} />
              )}
              {!!m.sourceReads?.length && (
                <div className="wingAiSources">
                  {m.sourceReads.map((r, n) => (
                    <button
                      key={n}
                      type="button"
                      className="wingAiSourceTag"
                      disabled={r.ref !== repoCode?.commit}
                      onClick={() => onOpenSource?.(r.path, r.startLine)}
                    >
                      <FileCode2 size={11} /> {r.path.split("/").pop()}:{r.startLine}
                    </button>
                  ))}
                </div>
              )}
              <div className="wingAiMsgMeta">
                <span>
                  {m.latestCommit?.shortSha ? `${m.latestCommit.shortSha} · ` : ""}
                  {m.model || "Wing AI"}
                  {m.durationMs ? ` · ${m.durationMs}ms` : ""}
                  {m.maxTokensUsed ? ` · ${m.maxTokensUsed}t` : ""}
                  {m.at ? ` · ${fmtTime(m.at)}` : ""}
                </span>
                <div className="wingAiMetaBtns">
                  <button
                    type="button"
                    className="wingAiGenPromptBtn"
                    disabled={syncing || pending || promptBusyIdx >= 0}
                    onClick={() => generatePromptFor(m, i)}
                    title="Generate a detailed, ready-to-paste coding prompt"
                  >
                    {promptBusyIdx === i ? <PixelDotsLoader /> : <Wand2 size={11} />}
                    <span>{m.generatedPrompt ? "Regenerate Prompt" : "Generate Prompt"}</span>
                  </button>
                  <button
                    type="button"
                    className="wingAiCopyBtn"
                    aria-label="Copy answer"
                    onClick={() => copy(m.answer, i)}
                  >
                    {copiedIdx === i ? <Check size={11} /> : <Copy size={11} />}
                    {copiedIdx === i ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              {m.generatedPrompt && (
                <div className="wingAiPromptCard">
                  <div className="wingAiPromptCardHead">
                    <span>
                      <Wand2 size={11} /> {m.promptRevision !== revision
                        ? "Previous context · Regenerate for current results" : "Engineered Prompt"}
                      {m.generatedPromptMs ? ` · ${m.generatedPromptMs}ms` : ""}
                    </span>
                    <button
                      type="button"
                      className="wingAiCopyBtn"
                      onClick={() => copy(m.generatedPrompt, 1000 + i)}
                    >
                      {copiedIdx === 1000 + i ? <Check size={11} /> : <Copy size={11} />}
                      {copiedIdx === 1000 + i ? "Copied" : "Copy Prompt"}
                    </button>
                  </div>
                  <div className="wingAiPromptCardBody wingAiNoScroll">
                    <Markdown text={m.generatedPrompt} onOpenInEditor={onOpenCodeInEditor} />
                  </div>
                </div>
              )}
            </div>
          </article>
        ))}

        {pending && (
          <div role="status" className="wingAiThinkingRow">
            <PixelDotsLoader />
            <span>Thinking ({speedMode})…</span>
          </div>
        )}

        {error && (
          <p role="alert" className="wingAiErrBox">
            {error}
          </p>
        )}
      </div>

      {/* Attached Files Strip (side-visible right above composer) */}
      {attachments.length > 0 && (
        <div className="wingAiAttachStrip wingAiNoScroll" aria-label="Attached files">
          {attachments.map((a) => (
            <span key={a.id} className="wingAiAttachChip">
              <FileCode2 size={11} />
              <span className="wingAiAttachName">{a.name}</span>
              <button
                type="button"
                aria-label={`Remove ${a.name}`}
                onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Hidden file picker */}
      <input
        ref={attachRef}
        type="file"
        multiple
        hidden
        accept=".js,.jsx,.ts,.tsx,.mjs,.cjs,.json,.css,.html,.md,.txt,.py,.sql,.yml,.yaml,.csv,.log"
        onChange={handleAttachFiles}
      />

      {/* Composer box matching the AI button border + Fast/Smart/Deep + Attach File */}
      <form className="wingAiComposerBox" onSubmit={send}>
        <div className="wingAiComposerInner">
          <textarea
            ref={input}
            aria-label="Ask Wing AI"
            maxLength={2200}
            value={draft}
            disabled={pending}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about a file, an error or a report…"
            rows={2}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="wingAiComposerFoot">
            <div className="wingAiComposerLeft">
              <div className="wingMode" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPicker(false)}}>
                <button type="button" disabled={pending} aria-label={"Analysis depth · "+modes[speedMode]} title="Adjust analysis depth" aria-expanded={picker} onClick={()=>setPicker(!picker)}>
                  <svg width="26" height="21" viewBox="0 0 30 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 17C6 6 14 5 11 12S4 21 6 14Q14 0 18 7Q21 12 14 17Q8 21 13 12Q23 0 24 9Q24 15 19 17Q16 18 20 13T28 10"/>
                  </svg><span>{modes[speedMode]}</span> ⌃</button>
                {picker && <div role="group" aria-label="Model mode"><label className="wingDepth">Analysis depth<input type="range" min="0" max="2" step="1" value={Object.keys(modes).indexOf(speedMode)} aria-valuetext={modes[speedMode]} onChange={e=>setSpeedMode(Object.keys(modes)[Number(e.target.value)])}/></label>{Object.entries(modes).map(([id,name])=>
                  <button type="button" key={id} aria-pressed={speedMode===id} onClick={()=>{setSpeedMode(id);setPicker(false);input.current?.focus()}}>
                    {name}<small>{id==="fast"?"GPT-OSS 20B":id==="balanced"?"Writer · evidence and fixes":"Planner + writer"}</small>
                  </button>)}</div>}
              </div>
              <button
                type="button"
                className="wingAiAttachBtn"
                disabled={pending || attachments.length >= 5}
                onClick={() => attachRef.current?.click()}
                title="Attach code or text files (max 150 KB each)"
              >
                <Paperclip size={12} />
                <span>Attach</span>
              </button>
              {canReadSource && (
                <label className="wingAiSourceCheck" title="Send up to 3 redacted repository excerpts to the AI provider">
                  <input
                    type="checkbox"
                    checked={includeSource}
                    disabled={pending}
                    onChange={(e) => setIncludeSource(e.target.checked)}
                  />
                  <span>Code</span>
                </label>
              )}
            </div>
            <button
              type="submit"
              className="wingAiSendBtn"
              disabled={syncing || pending || !draft.trim()}
              aria-label="Send message"
            >
              <ArrowUp size={19} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
