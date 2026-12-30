"use client";
import { useEffect, useRef, useState } from "react";
import {
  X,
  Copy,
  Check,
  Plus,
  Send,
  History,
  FileCode2,
  RefreshCw,
  Sparkles,
  ChevronDown,
  ShieldCheck,
  Wand2,
} from "lucide-react";
import { AgentWorkflow, AiSpeedToggle, Markdown, PixelDotsLoader } from "./ui/ai-agent-response";
import { api } from "../lib/api.mjs";

export function WingAiIcon({ size = 17 }) {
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

const suggestions = {
  overview: "Summarize this project's health, prioritize measured issues, and recommend next checks.",
  devtools: "Review this DevTools capture. Explain failed requests, console errors, and likely causes.",
  "api-testing": "Review the latest API response, latency, and failed assertions.",
  security: "Review observed security headers, TLS status, and source findings.",
  performance: "Explain measured performance and SEO issues with prioritized fixes.",
  "source-mindmap": "Explain this repository structure, routes, and key files.",
  "monitoring-sdk": "Explain what the current monitoring checks show and what to configure next.",
};

const fmtTime = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
const sourcePath = (value) =>
  typeof value === "string" &&
  !/^(?:https?|data|blob):/i.test(value) &&
  !value.includes("..") &&
  /\.[cm]?[jt]sx?$/i.test(value);

export default function WingAiDrawer({
  open,
  onClose,
  project,
  scope,
  section,
  label,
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
  const [speedMode, setSpeedMode] = useState("fast");
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const [promptBusyIdx, setPromptBusyIdx] = useState(-1);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [includeSource, setIncludeSource] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [selectedFinding, setSelectedFinding] = useState(null);

  const dialog = useRef(null);
  const threadRef = useRef(null);
  const controller = useRef(null);
  const input = useRef(null);

  const active = threads.find((t) => t.id === threadId) || threads[0];
  const messages = active?.messages || [];
  const prompt = suggestions[section] || "Review the latest project evidence and suggest next actions.";
  const canReadSource = Boolean(linked && /^[a-f0-9]{40}$/i.test(repoCode?.commit || ""));

  const save = (next) => {
    setThreads(next);
    try {
      localStorage.setItem("wing-chat-v2:" + scope, JSON.stringify(next));
    } catch {
      setError("Chat could not be saved in browser storage.");
    }
  };

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
    return () => controller.current?.abort();
  }, [open]);

  const scrollToBottom = () => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  // Auto-scroll smoothly to the newest message / streaming state
  useEffect(() => {
    const raf = requestAnimationFrame(scrollToBottom);
    return () => cancelAnimationFrame(raf);
  }, [messages.length, pending, promptBusyIdx, threadId, open]);

  function selectFinding(f) {
    setSelectedFinding(f.id);
    setContextOpen(false);
    setDraft(
      `Investigate ${f.title}. Summarize what happened, why it matters, smallest safe fix, and one verification step.`,
    );
    input.current?.focus();
  }

  function startNew() {
    const thread = newThread();
    save([thread, ...threads.filter((t) => t.messages.length)].slice(0, 12));
    setThreadId(thread.id);
    setDraft("");
    setSelectedFinding(null);
    setHistoryOpen(false);
    setError("");
  }

  async function send(e) {
    e.preventDefault();
    const question = draft.trim();
    if (!question || pending || controller.current || !active) return;
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setError("");
    const revision = knowledge.revision;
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
          projectKnowledge: { ...knowledge, api: section === "api-testing" ? details : undefined },
          includeSource: includeSource && canReadSource,
          repoRevision: canReadSource ? repoCode.commit : undefined,
          selectedSource,
          evidence: JSON.stringify({
            selectedFinding: safeFinding,
            previous: messages
              .filter((m) => section !== "devtools" || m.revision === revision)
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
        category: section === "api-testing" ? "API" : label || "Project",
        title: `Prompt for: ${String(msg.question || "").slice(0, 60)}`,
        prompt: [
          `User goal: ${msg.question}`,
          `Prior analysis summary: ${String(msg.answer || "").slice(0, 1200)}`,
          "First check the latest commit and verified source excerpts, then analyze this page and cross-check all other project pages before crafting a complete, ready-to-paste engineering prompt with exact logical code changes and a verification checklist.",
        ].join("\n\n"),
        project: { name: project.name, envType: project.envType },
        projectId: project.localOnly ? undefined : project.id,
        projectKnowledge: { ...knowledge, api: section === "api-testing" ? details : undefined },
        includeSource: includeSource && canReadSource,
        repoRevision: canReadSource ? repoCode.commit : undefined,
        evidence: JSON.stringify({
          activePage: label || section,
          latestCommit: msg.latestCommit || null,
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

  const gatedBits = [
    knowledge.http?.status ? `HTTP ${knowledge.http.status}` : null,
    knowledge.browser ? `${knowledge.browser.requests} req` : null,
    knowledge.source ? `${knowledge.source.filesRead} files` : null,
    findings.length ? `${findings.length} finding${findings.length === 1 ? "" : "s"}` : null,
  ].filter(Boolean);

  return (
    <dialog
      className="wingAiChatShell"
      ref={dialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current && e.clientX < dialog.current.getBoundingClientRect().left) {
          onClose();
        }
      }}
      aria-label="Wing AI project assistant"
    >
      {/* Sleek button-matched header */}
      <header className="wingAiChatHead">
        <div className="wingAiChatBrand">
          <span className="wingAiGlowIcon">
            <WingAiIcon size={15} />
          </span>
          <div className="wingAiBrandText">
            <strong>Wing AI</strong>
            <small>{label || section}</small>
          </div>
        </div>
        <div className="wingAiHeadActions">
          <button
            type="button"
            className="wingAiIconBtn"
            title="History"
            aria-label="Chat history"
            aria-expanded={historyOpen}
            onClick={() => {
              setHistoryOpen((v) => !v);
              setContextOpen(false);
            }}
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
          <button type="button" className="wingAiIconBtn" aria-label="Close Wing AI" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
      </header>

      {/* Minimal single-line "Context gated" bar */}
      <div className="wingAiGateBar">
        <button
          type="button"
          className="wingAiGateToggle"
          aria-expanded={contextOpen}
          onClick={() => {
            setContextOpen((v) => !v);
            setHistoryOpen(false);
          }}
        >
          <span className="wingAiGateDot" data-state={refreshStatus.state === "refreshing" ? "sync" : "ok"} />
          <ShieldCheck size={12} />
          <span className="wingAiGateLabel">
            Context gated
            {gatedBits.length ? ` · ${gatedBits.join(" · ")}` : " · ready"}
          </span>
          <ChevronDown size={12} className={contextOpen ? "is-rot" : ""} />
        </button>
        <button
          type="button"
          className="wingAiGateSync"
          aria-pressed={autoSync}
          onClick={onToggleSync}
          title="Auto sync repository context"
        >
          <RefreshCw size={10} className={refreshStatus.state === "refreshing" ? "spin" : ""} />
          Auto {autoSync ? "on" : "off"}
        </button>
      </div>

      {/* Expandable Findings dropdown (collapsed by default to keep chat spotless!) */}
      {contextOpen && (
        <div className="wingAiGatePanel wingAiNoScroll">
          {findings.length ? (
            findings.slice(0, 8).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`wingAiFindingChip ${selectedFinding === f.id ? "is-active" : ""}`}
                onClick={() => selectFinding(f)}
              >
                <span className={"sevTag " + f.severity}>{f.severity}</span>
                <span className="wingAiFindingTitle">{f.title}</span>
              </button>
            ))
          ) : (
            <p className="wingAiEmptyHint">No active findings in current evidence.</p>
          )}
        </div>
      )}

      {/* Expandable Chat History popover */}
      {historyOpen && (
        <div className="wingAiGatePanel wingAiNoScroll">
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

      {/* Pure, spotless, auto-scrolling chat canvas (scrollbar hidden!) */}
      <div className="wingAiChatFeed wingAiNoScroll" ref={threadRef} aria-live="polite">
        {!messages.length && !pending && (
          <div className="wingAiWelcome">
            <span className="wingAiWelcomeOrb">
              <WingAiIcon size={20} />
            </span>
            <h2>Ask anything about {project.name}</h2>
            <p>Clean answers backed strictly by gated page &amp; repository evidence.</p>
            <button
              type="button"
              className="wingAiStarterBtn"
              onClick={() => {
                setDraft(prompt);
                input.current?.focus();
              }}
            >
              Review {label || "project"}
            </button>
          </div>
        )}

        {messages.map((m, i) => (
          <article className="wingAiTurn" key={i}>
            <div className="wingAiUserMsg">{m.question}</div>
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
                    disabled={pending || promptBusyIdx >= 0}
                    onClick={() => generatePromptFor(m, i)}
                    title="Generate a detailed, ready-to-paste coding prompt based on latest commit, code & all page evidence"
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
                      <Wand2 size={11} /> Engineered Prompt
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
            <span>Analyzing gated context ({speedMode})…</span>
          </div>
        )}

        {error && (
          <p role="alert" className="wingAiErrBox">
            {error}
          </p>
        )}
      </div>

      {/* Button-matched floating composer */}
      <form className="wingAiComposerBox" onSubmit={send}>
        <div className="wingAiComposerInner">
          <textarea
            ref={input}
            aria-label="Ask Wing AI"
            maxLength={2200}
            value={draft}
            disabled={pending}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Ask about ${label || "this project"}…`}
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
              <AiSpeedToggle value={speedMode} onChange={setSpeedMode} disabled={pending} />
              <label className="wingAiSourceCheck" title="Read up to 3 relevant repository excerpts">
                <input
                  type="checkbox"
                  checked={includeSource && canReadSource}
                  disabled={!canReadSource || pending}
                  onChange={(e) => setIncludeSource(e.target.checked)}
                />
                <span>Code</span>
              </label>
            </div>
            <button
              type="submit"
              className="wingAiSendBtn"
              disabled={pending || !draft.trim()}
              aria-label="Send message"
            >
              <Send size={12} /> Send
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
