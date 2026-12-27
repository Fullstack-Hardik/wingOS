"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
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
  const [question, setQuestion] = useState(initiallyOpen ? suggestion : null);
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  async function review() {
    setPending(true);
    onPending?.(true);
    onError?.("");
    setAnswer("");
    try {
      const result = await api("ai/repair", {
        category,
        title: category + " review",
        prompt: question.trim(),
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
    <section className="auditPanel flow inlineReview">
      <div className="row spread gap wrap">
        <strong className="row gap">
          <Sparkles size={16} className="orange" /> Wing AI · {category}
        </strong>
        <button
          type="button"
          className="btn small secondary"
          disabled={pending}
          aria-expanded={question !== null}
          onClick={onClose || (() => setQuestion(question === null ? suggestion : null))}
        >
          {question === null ? "AI review" : "Close"}
        </button>
      </div>
      {question !== null && (
        <>
          <textarea
            aria-label="Review question"
            rows={3}
            maxLength={3000}
            value={question}
            disabled={pending}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <div className="row spread wrap gap">
            <small>Only the question and measurement summary are sent. Keep secrets out.</small>
            <button className="btn small" type="button" disabled={pending || !question.trim()} onClick={review}>
              {pending ? "Reviewing…" : "Ask Wing AI"}
            </button>
          </div>
          {answer && (
            <p role="status" className="auditEmpty" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {answer}
            </p>
          )}
        </>
      )}
    </section>
  );
}
