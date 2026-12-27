"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, ArrowUpRight } from "lucide-react";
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
  const [pending, setPending] = useState(false);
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

  async function review() {
    const trimmed = question.trim();
    if (!trimmed || pending) return;
    setPending(true);
    onPending?.(true);
    onError?.("");
    setAnswer("");
    try {
      const result = await api("ai/repair", {
        category,
        title: category + " review",
        prompt: trimmed,
        evidence: JSON.stringify(evidence),
      });
      setAnswer(result.output || "No review returned.");
    } catch (e) {
      if (onError) onError(e.message);
      else setAnswer(e.message);
    } finally {
      setPending(false);
      onPending?.(false);
    }
  }

  return (
    <section
      className="wingAiCard inlineReview"
      aria-label={`${category} AI review`}
    >
      <div className="wingAiCardHead">
        <span className="wingAiCardEyebrow">Wing AI · {category} Review</span>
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
          <div
            ref={promptRef}
            className="wingAiInlinePrompt"
            role="textbox"
            aria-multiline="true"
            aria-label="Editable review prompt"
            contentEditable={!pending}
            suppressContentEditableWarning
            data-placeholder="Write or refine what you want Wing AI to review…"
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

          <div className="wingAiCardActions">
            <button
              className="dpGlowBtn wingAiAskBtn"
              type="button"
              disabled={pending || !question.trim()}
              onClick={review}
            >
              <span className="dpGlowBtnText">
                {pending ? (
                  <>
                    <Loader2 size={14} className="spin" /> Reviewing…
                  </>
                ) : (
                  <>
                    Ask AI <ArrowUpRight size={14} />
                  </>
                )}
              </span>
            </button>
          </div>

          {answer && (
            <div role="status" className="wingAiCardAnswer">
              {answer}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
