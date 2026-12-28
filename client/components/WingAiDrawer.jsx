"use client";
import { useEffect, useRef, useState } from "react";
import { X, Copy, Check, Plus, Send, History, FileCode2, RefreshCw, Sparkles, ChevronDown, ChevronRight } from "lucide-react";
import { AgentWorkflow, AiSpeedToggle, Markdown, PixelDotsLoader } from "./ui/ai-agent-response";
import { api } from "../lib/api.mjs";

export function WingAiIcon({ size = 18 }) {
  return <Sparkles size={size}/>;
}
const id = () => globalThis.crypto?.randomUUID?.() || String(Date.now())+"-"+Math.random().toString(36).slice(2);
const newThread = () => ({id:id(),title:"New conversation",at:Date.now(),messages:[]});
function restore(scope, section) {
  try {
    const stored=JSON.parse(localStorage.getItem("wing-chat-v2:"+scope)||"null");
    if (Array.isArray(stored) && stored.length) { const valid=stored.filter(t=>t?.id&&Array.isArray(t.messages)).slice(0,12); if(valid.length)return valid; }
    // Carry forward the latest legacy per-page chat without overwriting other project history.
    const old=JSON.parse(sessionStorage.getItem("wing-review:"+scope+":"+section)||"[]");
    if(Array.isArray(old)&&old.length) return [{...newThread(), title:"Previous review",messages:old.slice(-10).map(m=>({question:String(m.question||""),answer:String(m.answer||""),at:Date.now()}))}];
  } catch {}
  return [newThread()];
}
const suggestions = {
  overview:"Summarize this project’s health, prioritize the most important measured issues, and recommend the next checks.",
  devtools:"Review the selected DevTools page. Separate HTTP samples from live Inspector events. Explain failed network requests, console exceptions and likely source locations. Distinguish missing evidence.",
  "api-testing":"Review the latest API response, failed assertions and candidate route. Explain the cause and how to verify a fix.",
  security:"Review the observed security headers, TLS and relevant source findings. Suggest safe fixes without weakening protections.",
  performance:"Explain the measured performance and SEO issues. Prioritize fixes with verification steps.",
  "source-mindmap":"Explain the current repository structure, routes and source findings. Identify relevant files and uncertain behavior.",
  "web-preview":"Review the site inventory and browser capture. Suggest concrete improvements.",
};
const labelTime = value=>value ? new Date(value).toLocaleString() : "Not measured";
const sourcePath = value=>typeof value==="string" && !/^(?:https?|data|blob):/i.test(value) && !value.includes("..") && /\.[cm]?[jt]sx?$/i.test(value);

export default function WingAiDrawer({open,onClose,project,scope,section,label,details={},findings=[],knowledge={},refreshStatus={},autoSync,onToggleSync,activeFile,highlightLines=[],repoCode,linked,onOpenSource}) {
  const [threads,setThreads]=useState(()=>restore(scope,section));
  const [threadId,setThreadId]=useState(()=>threads[0]?.id);
  const [draft,setDraft]=useState("");
  const [speedMode,setSpeedMode]=useState("fast");
  const [copiedIdx,setCopiedIdx]=useState(-1);
  const [historyOpen,setHistoryOpen]=useState(false);
  const [findingsOpen,setFindingsOpen]=useState(true);
  const [includeSource,setIncludeSource]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [selectedFinding,setSelectedFinding]=useState(null);
  const dialog=useRef(null), threadRef=useRef(null), controller=useRef(null), input=useRef(null);
  const active=threads.find(t=>t.id===threadId)||threads[0];
  const messages=active?.messages||[];
  const prompt=suggestions[section]||"Review the latest project evidence and list the most useful next actions.";
  const canReadSource=Boolean(linked && /^[a-f0-9]{40}$/i.test(repoCode?.commit||""));

  function save(next) {
    setThreads(next);
    try { localStorage.setItem("wing-chat-v2:"+scope,JSON.stringify(next)); }
    catch {setError("Chat is available in this session but could not be saved in browser storage.");}
  }
  useEffect(()=>{
    if(open && dialog.current && !dialog.current.open) dialog.current.showModal();
    return ()=>controller.current?.abort();
  },[open]);
  useEffect(()=>{if(threadRef.current)threadRef.current.scrollTop=threadRef.current.scrollHeight},[messages.length,pending,threadId]);
  function selectFinding(f) {
    setSelectedFinding(f.id);
    setDraft("Investigate "+f.title+". Explain the observation, likely cause, relevant code, smallest safe fix and a verification step.");
    input.current?.focus();
  }
  function startNew() {
    const thread=newThread();
    save([thread,...threads.filter(t=>t.messages.length)].slice(0,12));
    setThreadId(thread.id);setDraft("");setSelectedFinding(null);setHistoryOpen(false);setError("");
  }
  async function send(e) {
    e.preventDefault();
    const question=draft.trim();
    if(!question||pending||controller.current||!active) return;
    const request=new AbortController();
    controller.current=request;setPending(true);setError("");
    const revision=knowledge.revision;
    const chosen=findings.find(f=>f.id===selectedFinding);
    const safeFinding=chosen?knowledge.findings?.find(f=>f.title===chosen.title)||{title:chosen.title,category:chosen.category,severity:chosen.severity}:null;
    const candidate=chosen?.sourceRef;
    const selectedSource=sourcePath(candidate?.file) && Number.isInteger(candidate.line) ? {file:candidate.file,line:candidate.line} :
      sourcePath(activeFile?.path) ? {file:activeFile.path,line:highlightLines[0]||1} : null;
    try {
      const result=await api("ai/repair",{
        mode:"project-chat",
        speedMode,
        category:section==="api-testing"?"API":label||"Project",
        title:chosen?.title||"Project review",prompt:question,
        project:{name:project.name,envType:project.envType},
        projectId:project.localOnly?undefined:project.id,
        projectKnowledge:{...knowledge,api:section==="api-testing"?details:undefined},
        includeSource:includeSource&&canReadSource,repoRevision:canReadSource?repoCode.commit:undefined,selectedSource,
        evidence:JSON.stringify({selectedFinding:safeFinding,
          previous:messages.filter(m=>section!=="devtools"||m.revision===revision).slice(-3).map(m=>({q:m.question.slice(0,200),a:m.answer.slice(0,300)}))}).slice(0,2000),
      },"POST",request.signal);
      if(!result.output)throw Error("No answer returned.");
      const entry={
        question,
        answer:result.output,
        trace:result.trace||[],
        durationMs:result.durationMs||0,
        speedMode:result.speedMode||speedMode,
        at:Date.now(),
        revision,
        model:result.model,
        sourceReads:result.sourceReads||[],
      };
      save(threads.map(t=>t.id===active.id?{...t,title:t.messages.length?t.title:question.slice(0,68),at:Date.now(),messages:[...t.messages,entry].slice(-20)}:t));
      setDraft("");setSelectedFinding(null);
    } catch(e){if(!request.signal.aborted)setError(e.message||"AI review failed.")}
    finally {controller.current=null;if(!request.signal.aborted)setPending(false)}
  }
  async function copy(value, idx=-1){
    try{
      await navigator.clipboard.writeText(value);
      setCopiedIdx(idx);
      setTimeout(()=>setCopiedIdx(-1),1400);
    }catch{setError("Clipboard unavailable.")}
  }
  if(!open)return null;
  return <dialog className="projectAiDialog" ref={dialog} onClose={onClose} onClick={e=>{if(e.target===dialog.current && e.clientX<dialog.current.getBoundingClientRect().left)onClose()}} aria-label="Wing AI project assistant">
    <header className="projectAiHeader">
      <span className="projectAiMark"><WingAiIcon size={20}/></span>
      <div><strong>Wing AI</strong><p>{project.name} · {label||section}</p></div>
      <span className="push" />
      <AiSpeedToggle value={speedMode} onChange={setSpeedMode} disabled={pending} />
      <button type="button" className="icon" title="Chat history" aria-label="Chat history" aria-expanded={historyOpen} onClick={()=>setHistoryOpen(v=>!v)}><History size={16}/></button>
      <button type="button" className="icon" title="New chat" aria-label="New chat" disabled={pending} onClick={startNew}><Plus size={17}/></button>
      <button type="button" className="icon" aria-label="Close Wing AI" onClick={onClose}><X size={17}/></button>
    </header>
    {historyOpen && <section className="projectAiHistory" aria-label="Project chat history">
      <div className="row spread"><strong>Chat history</strong><small>Saved on this browser</small></div>
      {threads.map(t=><div className="projectAiHistoryRow" key={t.id}>
        <button type="button" disabled={pending} aria-pressed={t.id===active?.id} onClick={()=>{setThreadId(t.id);setDraft("");setSelectedFinding(null);setHistoryOpen(false)}}><strong>{t.title}</strong><small>{labelTime(t.at)} · {t.messages.length} messages</small></button>
        <button type="button" className="icon" aria-label={"Delete "+t.title} disabled={pending} onClick={()=>{if(!confirm("Delete this conversation from this browser?"))return;const next=threads.filter(x=>x.id!==t.id);if(!next.length)next.push(newThread());save(next);if(active?.id===t.id)setThreadId(next[0].id)}}><X size={14}/></button>
      </div>)}
    </section>}
    <div className="projectAiContext">
      <div className="row spread gap"><strong><RefreshCw size={13} className={refreshStatus.state==="refreshing"?"spin":""}/> Project context</strong>
        <button type="button" className="btn small secondary" aria-pressed={autoSync} onClick={onToggleSync}>Auto sync {autoSync?"on":"off"}</button></div>
      <div className="projectAiContextGrid">
        <div><small>HTTP</small><b>{knowledge.http?.status||"Not measured"}</b><small title={labelTime(knowledge.http?.at)}>{knowledge.http?.at?new Date(knowledge.http.at).toLocaleTimeString():"Awaiting check"}</small></div>
        <div><small>Browser</small><b>{knowledge.browser?knowledge.browser.requests+" requests":"Not captured"}</b><small>{knowledge.browser?.at?new Date(knowledge.browser.at).toLocaleTimeString():section==="devtools"?"Connect Inspector":"No live data"}</small></div>
        <div><small>Source</small><b>{knowledge.source?knowledge.source.filesRead+" / "+(knowledge.source.filesEligible??"?"):"Not indexed"}</b><small>{knowledge.source?.truncated?"Partial coverage":"Files read"}</small></div>
      </div>
      {refreshStatus.state==="unavailable" && <small role="status" className="orange">Refresh unavailable; last recorded evidence retained.</small>}
      <button className="projectAiFindToggle" type="button" onClick={()=>setFindingsOpen(v=>!v)} aria-expanded={findingsOpen}>{findingsOpen?<ChevronDown size={14}/>:<ChevronRight size={14}/>} Current findings <span>{findings.length}</span></button>
      {findingsOpen && <div className="projectAiFindings">
        {findings.length ? findings.slice(0,8).map(f=><button type="button" disabled={pending} className={selectedFinding===f.id?"active":""} key={f.id} onClick={()=>selectFinding(f)}><span className={"sevTag "+f.severity}>{f.severity}</span><span>{f.title}<small>{f.sourceRef?.file ? f.sourceRef.file+(f.sourceRef.line?":"+f.sourceRef.line:"") : f.category}</small></span><ChevronRight size={13}/></button>) : <p className="hint">No issues in current evidence. Unmeasured checks still need inspection.</p>}
      </div>}
    </div>
    <div className="projectAiThread" ref={threadRef} aria-live="polite">
      {!messages.length && <section className="projectAiWelcome"><WingAiIcon size={26}/><h2>What would you like to investigate?</h2><p>Ask about project routes, captured errors, security or performance. Each answer uses the latest recorded evidence.</p><button className="btn small secondary" type="button" onClick={()=>{setDraft(prompt);input.current?.focus()}}>Review {label||"project"}</button></section>}
      {messages.map((m,i)=><section className="projectAiMessage" key={i}>
        <div className="projectAiQuestion">{m.question}</div>
        <div className="projectAiAnswer">
          <div className="row spread gap">
            <strong>Wing AI</strong>
            <small>{m.revision&&m.revision!==knowledge.revision?"Earlier evidence":"Recorded analysis"} · {labelTime(m.at)}</small>
          </div>
          {m.trace?.length ? (
            <AgentWorkflow
              phases={[{ trace: m.trace, message: m.answer }]}
              stream={i === messages.length - 1 && !pending}
              defaultExpanded={false}
            />
          ) : (
            <Markdown text={m.answer} />
          )}
          {!!m.sourceReads?.length && <details className="projectAiSource"><summary>{m.sourceReads.length} source excerpts read</summary>{m.sourceReads.map((r,n)=><button key={n} type="button" className="textLink" disabled={r.ref!==repoCode?.commit} onClick={()=>onOpenSource?.(r.path,r.startLine)} title={r.ref===repoCode?.commit?"Open source at this line":"Repository revision has changed"}><FileCode2 size={13}/> {r.path}:{r.startLine}–{r.endLine}</button>)}</details>}
          <div className="quickMsgFoot">
            <span className="mono dim">
              {m.model || "Wing AI"}{m.durationMs ? ` · ${m.durationMs}ms` : ""}{m.speedMode ? ` · ${m.speedMode}` : ""}
            </span>
            <button type="button" className="iconBtnSm" aria-label="Copy answer" onClick={()=>copy(m.answer,i)}>
              {copiedIdx===i?<Check size={12}/>:<Copy size={12}/>} {copiedIdx===i?"Copied":"Copy"}
            </button>
          </div>
        </div>
      </section>)}
      {pending && <div role="status" className="quickPendingRow"><PixelDotsLoader/> Reviewing project evidence ({speedMode} mode)…</div>}
      {error && <p role="alert" className="alert">{error}</p>}
    </div>
    <form className="projectAiComposer" onSubmit={send}>
      <label className="projectAiInclude"><input type="checkbox" checked={includeSource&&canReadSource} disabled={!canReadSource||pending} onChange={e=>setIncludeSource(e.target.checked)}/> Include relevant repository excerpts <small>{canReadSource?"Up to 3 files; sent to AI provider":"Connect and sync a GitHub repository"}</small></label>
      <div className="projectAiInput">
        <textarea ref={input} aria-label="Ask Wing AI" maxLength={2200} value={draft} disabled={pending} onChange={e=>setDraft(e.target.value)} placeholder="Ask about this project…" rows={3} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
        <div className="row spread gap"><small>Enter to send · Shift+Enter for newline</small><button type="submit" className="btn small" disabled={pending||!draft.trim()} aria-label="Send question"><Send size={15}/> Send</button></div>
      </div>
    </form>
  </dialog>;
}
