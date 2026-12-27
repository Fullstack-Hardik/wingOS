"use client";
import { useEffect, useRef, useState } from "react";
import { Plus, X, Copy, Sparkles, Send, Loader2 } from "lucide-react";
import SafeMarkdown from "../features/api-testing/SafeMarkdown";
import { api } from "../lib/api.mjs";

const priorities = {
  overview: "Rank the measured issues by user impact.",
  devtools: "Explain failed requests and separate HTTP errors from missing captures.",
  "api-testing": "Explain this response, latency and failed assertions.",
  performance: "Prioritize measured SEO and performance issues.",
  security: "Explain failed header checks and TLS status.",
  "source-mindmap": "Describe the available source coverage and route checks.",
  reports: "Summarize the latest evidence and identify missing checks.",
  "monitoring-sdk": "Assess the measured availability samples.",
  "traffic-testing": "Explain what remains untested while traffic testing is paused.",
};

function restore(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) || []; }
  catch { return []; }
}

export default function QuickReview({ scope, section, label, data, details = {}, onAdvanced }) {
  const key = "wing-review:" + scope + ":" + section;
  const [chat, setChat] = useState(() => restore(key));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef(null);
  const thread = useRef(null);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [open, chat, pending]);

  const { headers, http, requests, failures, unknown, seo, tls, files, reports, samples } = data;
  const checks = [
    ["Website HTTP", http > 0, http >= 400],
    ["Security headers", headers.length, headers.some(c => !c.pass)],
    ["TLS", typeof tls === "boolean", tls === false],
    ["Network", requests && !unknown, failures],
    ["API response", (section === "api-testing" ? details.status : data.apiStatus) > 0, details.localReadFailed || (section === "api-testing" ? details.status : data.apiStatus) >= 400 || details.failed?.length],
    ["SEO issues", Number.isInteger(seo), seo > 0],
    ["Source imported", files, false],
    ["Monitoring samples", samples, false],
    ["Report saved", reports, false],
  ].map(([name, measured, failed]) => ({name, state: failed ? "Fix" : measured ? "Complete" : "Pending"}));
  const prompt = [
    "Review " + label + " for this project.",
    priorities[section],
    "HTTP status: " + (http || "unmeasured"),
    "Network: " + requests + " records, " + failures + " failures",
    "Needs attention: " + (checks.filter(c => c.state === "Fix").map(c => c.name).join(", ") || "none flagged"),
    "Use only recorded results.",
    "Separate missing evidence from failures.",
    "Show findings in a compact table.",
    "Explain the most important cause in simple terms.",
    "Give the smallest useful fix.",
    "Finish with a verification checklist.",
  ].join("\n");
  const question = draft ?? (chat.length ? "" : prompt);
  function save(next) {
    setChat(next);
    try { sessionStorage.setItem(key, JSON.stringify(next)); }
    catch { setError("Chat could not be saved in this tab."); }
  }
  async function send(e) {
    e.preventDefault();
    if (controller.current || !question.trim()) return;
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setError("");
    try {
      const previous = chat.at(-1);
      const result = await api("ai/repair", {
        mode: "workspace-review", category: section === "api-testing" ? "API" : label,
        prompt: question.trim(),
        evidence: JSON.stringify({details, ...data, headers: headers.filter(c=>!c.pass).map(c=>c.id).slice(0,10),
          previous: previous && [previous.question.slice(0,180),previous.answer.slice(0,400)]}).slice(0,2000)
      }, "POST", request.signal);
      if (!result.output) throw Error("No answer returned. Try again.");
      save([...chat, {question, answer: result.output}].slice(-10));
      setDraft("");
    } catch (err) {
      if (!request.signal.aborted) setError(err.message);
    } finally {
      controller.current = null;
      setPending(false);
    }
  }
  return <>
    <button type="button" className="wingNextToggle no-print" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <Sparkles size={16}/> AI review
    </button>
    {open && <dialog ref={dialog} className="labReview quickPanel" aria-label={label+" AI review"}
      onClick={e=>{if(e.target===dialog.current && e.clientX<dialog.current.getBoundingClientRect().left) dialog.current.close()}}
      onClose={()=>setOpen(false)}>
      <header className="row gap"><strong>{label} · AI review</strong>
        <button className="icon push" aria-label="New chat" title="New chat" disabled={pending} onClick={()=>{save([]);setDraft(null);setError("")}}><Plus size={17}/></button>
        <button className="icon" aria-label="Close review" onClick={()=>dialog.current.close()}><X size={17}/></button>
      </header>
      <div className="quickThread" ref={thread}>
        <details open={!chat.length}>
          <summary>Project checkpoints · {checks.filter(c=>c.state==="Complete").length}/{checks.length} complete</summary>
          {checks.map(c=><div className="quickCheck" key={c.name}>{c.name}<span data-state={c.state}>{c.state}</span></div>)}
          <button className="btn secondary small" onClick={()=>{setOpen(false);onAdvanced()}}>Repair tasks &amp; source Q&amp;A</button>
        </details>
        {chat.map((m,i)=><section key={i}>
          <details><summary>{m.question.split("\n")[0]}</summary><p>{m.question}</p></details>
          <SafeMarkdown text={m.answer}/>
          <button className="icon" aria-label="Copy answer" onClick={()=>navigator.clipboard.writeText(m.answer).catch(()=>setError("Copy unavailable"))}><Copy size={15}/></button>
        </section>)}
        {pending && <div role="status" className="row gap"><Loader2 size={16} className="spin"/> Reviewing {label} evidence…</div>}
        {error && <p role="alert">{error}</p>}
      </div>
      <form onSubmit={send}>
        <textarea aria-label="Editable review prompt" maxLength={2200} disabled={pending} value={question} rows={chat.length?3:6}
          placeholder="Ask a follow-up…" onChange={e=>setDraft(e.target.value)}/>
        <button className="btn small" disabled={pending || !question.trim()}><Send size={14}/> Ask Wing AI</button>
      </form>
    </dialog>}
  </>;
}
