"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, ArrowUpRight, Pencil } from "lucide-react";
import { AgentWorkflow, Markdown } from "./ui/ai-agent-response";
import { api } from "../lib/api.mjs";

export default function InlineReview({
  category,
  evidence,
  suggestion,
  initiallyOpen = false,
  onClose,
  onPending,
  onError,
}) {
  const [question, setQuestion] = useState(suggestion || "");
  const [open, setOpen] = useState(initiallyOpen);
  const [answer, setAnswer] = useState("");
  const [trace, setTrace] = useState([]);
  const [meta, setMeta] = useState(null);
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const promptRef = useRef(null);

  useEffect(() => {
    setQuestion(suggestion || "");
    if (promptRef.current && promptRef.current.textContent !== (suggestion || "")) {
      promptRef.current.textContent = suggestion || "";
    }
  }, [suggestion]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !pending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, pending]);

  function focusPrompt() {
    const el = promptRef.current;
    if (!el) return;
    el.focus();
    try {
      const range = document.createRange();
      const sel = window.getSelection();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {}
  }

  async function review() {
    const trimmed = question.trim();
    if (!trimmed || pending) return;
    setPending(true);
    onPending?.(true);
    onError?.("");
    setAnswer("");
    setTrace([]);
    setMeta(null);
    try {
      request.current = new AbortController();
      const result = await api(
        "ai/repair",
        {
          speedMode: "fast",
          category,
          title: category + " review",
          prompt: category === "API" ? trimmed.slice(0, 900) : trimmed,
          evidence: JSON.stringify(evidence),
        },
        "POST",
        request.current.signal,
      );
      setAnswer(result.output || "No review returned.");
      setTrace(result.trace || []);
      setMeta({ model: result.model, durationMs: result.durationMs });
    } catch (e) {
      if (request.current?.signal.aborted) return;
      onError?.(e.message);
      setAnswer(e.message);
    } finally {
      setPending(false);
      if (!request.current?.signal.aborted) onPending?.(false);
    }
  }

  return (
    <section className="wingAiCard inlineReview" aria-label={`${category} AI review`}>
      <div className="wingAiCardHead">
        <span className="wingAiCardEyebrow">Wing AI · {category}</span>
        {!initiallyOpen && (
          <button
            type="button"
            className="wingAiCardToggle"
            disabled={pending}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Hide" : "Review"}
          </button>
        )}
      </div>

      {open && (
        <div className="wingAiCardBody">
          <div className="wingAiPromptRow">
            <div
              ref={promptRef}
              className="wingAiInlinePrompt"
              role="textbox"
              aria-multiline="true"
              aria-label="Editable review prompt"
              contentEditable={!pending}
              suppressContentEditableWarning
              data-placeholder="Ask anything about this page or response…"
              onInput={(e) => setQuestion(e.currentTarget.textContent || "")}
              onPaste={(e) => {
                e.preventDefault();
                const text = e.clipboardData.getData("text/plain");
                document.execCommand("insertText", false, text);
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  review();
                }
              }}
            >
              {suggestion || ""}
            </div>
            <button
              type="button"
              className="wingAiEditBtn"
              title="Edit prompt"
              aria-label="Edit prompt"
              onClick={focusPrompt}
              disabled={pending}
            >
              <Pencil size={13} />
            </button>
          </div>

          {category === "API" && <small className="dim">{question.length}/900 · Ctrl + Enter</small>}
          <div className="wingAiCardActions">
            <button
              className="dpGlowBtn wingAiAskBtn"
              type="button"
              disabled={pending || !question.trim() || (category === "API" && question.length > 900)}
              onClick={review}
            >
              <span className="dpGlowBtnText">
                {pending ? (
                  <>
                    <Loader2 size={14} className="spin" /> Reviewing…
                  </>
                ) : (
                  <>
                    Ask Wing AI <ArrowUpRight size={14} />
                  </>
                )}
              </span>
            </button>
          </div>

          {answer && (
            <div role="status" className="wingAiCardAnswer">
              {trace.length ? (
                <AgentWorkflow phases={[{ trace, message: answer }]} defaultExpanded={false} />
              ) : (
                <Markdown text={answer} />
              )}
              {meta?.model && (
                <div className="mono dim" style={{ fontSize: 10, marginTop: 6 }}>
                  {meta.model}{meta.durationMs ? ` · ${meta.durationMs}ms` : ""}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
