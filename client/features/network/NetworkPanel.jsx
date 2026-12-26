"use client";
import { useMemo, useState } from "react";
import { Search, Trash2, Download, RefreshCw, Upload, X, ArrowUpDown, Globe2, Activity, FileText, Copy, Check, ChevronDown } from "lucide-react";
import { api } from "../../lib/api.mjs";
import { Sparkles } from "lucide-react";
import { resourceType } from "../../lib/network-evidence.mjs";

const TYPES=["All","Fetch/XHR","Document","CSS","JavaScript","Fonts","Images","Media","Manifest","WebSocket","Wasm","Other"];
const COLORS={"Fetch/XHR":"#f2a56c",Document:"#7eafff",CSS:"#b5a0ff",JavaScript:"#eac978",Fonts:"#c7a0ec",Images:"#7acdbb",Media:"#f18bb9",Manifest:"#b6bfcc",WebSocket:"#61bddd",Wasm:"#e4b1aa",Other:"#8b95a5"};
const PHASES=[["queueingMs","Queueing","#8b95a5"],["dnsMs","DNS","#c1a6fa"],["connectMs","Connection","#e7c372"],["sslMs","TLS","#ee94be"],["sendMs","Sending","#a5b8ca"],["ttfbMs","Waiting / headers","#77d4b0"],["downloadMs","Receiving","#7eafff"]];
const measured=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const time=v=>measured(v)?(v>=1000?(v/1000).toFixed(2)+" s":Math.round(v)+" ms"):"—";
const bytes=v=>measured(v)?(v<1024?v+" B":v<1048576?(v/1024).toFixed(1)+" KB":(v/1048576).toFixed(2)+" MB"):"—";
const bad=r=>r.failed===true||r.status>=400;
const statusText=r=>r.status>0?String(r.status):r.failed?"Failed":"Pending / unknown";
const cacheText=r=>r.fromCache===true?(r.cacheKind||"Cache"):r.fromCache===false?"Network":"Unknown";
const safeHeaders=h=>Object.entries(h||{}).map(([name,value])=>({name,value:/authorization|cookie|token|secret|password|api[-_]?key|session|credential/i.test(name)?"[redacted]":String(value)}));
function exportHar(rows,name){
  const entries=rows.filter(r=>r.startedDateTime&&/^https?:|^wss?:/i.test(r.url||"")).map(r=>({
    startedDateTime:r.startedDateTime,time:r.durationMs??-1,
    request:{method:r.method||"GET",url:r.url,httpVersion:r.protocol||"",headers:safeHeaders(r.requestHeaders),queryString:[],cookies:[],headersSize:-1,bodySize:-1},
    response:{status:r.status||0,statusText:r.statusText||r.failureReason||"",httpVersion:r.protocol||"",headers:safeHeaders(r.responseHeaders),cookies:[],content:{size:r.resourceSize??-1,mimeType:r.mimeType||""},redirectURL:"",headersSize:-1,bodySize:-1,_transferSize:r.transferSize??-1},
    cache:{},timings:{blocked:r.timings?.queueingMs??-1,dns:r.timings?.dnsMs??-1,connect:r.timings?.connectMs??-1,ssl:r.timings?.sslMs??-1,send:r.timings?.sendMs??-1,wait:r.timings?.ttfbMs??-1,receive:r.timings?.downloadMs??-1},_resourceType:r.resourceType,_source:r.evidenceSource,_sampledBytes:r.sampledBytes??null,_partial:r.partial===true
  }));
  const blob=new Blob([JSON.stringify({log:{version:"1.2",creator:{name:"WingOS Network",version:"3.0"},entries}},null,2)],{type:"application/json"});
  const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download=name.toLowerCase().replace(/[^a-z0-9]+/g,"-")+"-network.har";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
const axisMax=n=>{if(n<=0)return 100;const p=10**Math.floor(Math.log10(n));return Math.ceil(n/p*2)/2*p;};
function Waterfall({r,max}){
  if(!r.timingGroup||!measured(r.startOffsetMs)||!measured(r.durationMs)||!max)return <span className="netUnknown">Not timed</span>;
  return <div className="wnWaterfall" title={"Start "+time(r.startOffsetMs)+" · "+time(r.durationMs)+" · "+r.evidenceSource}><span style={{left:(r.startOffsetMs/max*100)+"%",width:Math.min(100-r.startOffsetMs/max*100,r.durationMs/max*100)+"%",background:bad(r)?"#f47280":COLORS[resourceType(r)],minWidth:2}}/></div>;
}
function DataPairs({data,empty="Not captured"}){
  const pairs=Object.entries(data||{});
  return pairs.length?<dl className="wnPairs">{pairs.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>:<p className="wnMuted">{empty}</p>;
}
function Details({r,onClose}){
  const [tab,setTab]=useState("headers"),[copied,setCopied]=useState(false);
  const tabs=[["headers","Headers"],["payload","Payload"],["preview","Preview"],["response","Response"],["timing","Timing"],["context","Context"]];
  const copy=async()=>{try{await navigator.clipboard.writeText(r.url||"");setCopied(true);setTimeout(()=>setCopied(false),1200);}catch{}};
  let preview=r.responsePreview||"";if(tab==="preview"&&preview)try{preview=JSON.stringify(JSON.parse(preview),null,2)}catch{}
  return <aside className="wnInspector" aria-label="Request details">
    <header className="wnInspectorHead"><span className="wnResourceMark" style={{background:COLORS[resourceType(r)]}}/><div><strong>{r.name||r.url}</strong><small>{r.method} · {statusText(r)} · {r.evidenceSource}</small></div><button className="wnIcon" title="Copy URL" aria-label="Copy URL" onClick={copy}>{copied?<Check size={16}/>:<Copy size={16}/>}</button><button className="wnIcon" aria-label="Close request details" onClick={onClose}><X size={17}/></button></header>
    <div className="wnDetailTabs" role="tablist" aria-label="Request information">{tabs.map(([id,label])=><button type="button" role="tab" aria-selected={tab===id} key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
    <div className="wnInspectorBody">
      {tab==="headers"&&<><h4>General</h4><DataPairs data={{"Request URL":r.url||"Unknown","Request method":r.method||"Unknown","Status":statusText(r)+(r.statusText?" "+r.statusText:""),"Protocol":r.protocol||"Not captured","Content type":r.mimeType||"Not captured","Initiator":r.initiator||"Not captured","Cache":cacheText(r)}}/>{r.failureReason&&<p className="wnError">{r.failureReason}</p>}<h4>Response headers</h4><DataPairs data={r.responseHeaders}/><h4>Request headers</h4><DataPairs data={r.requestHeaders}/></>}
      {tab==="payload"&&<><h4>Query parameters</h4><DataPairs data={Object.fromEntries((r.queryParams||[]).map(q=>[q.key||q.name,q.value]))} empty="No query parameters captured"/><h4>Request body</h4>{r.postData?<pre>{r.postData}</pre>:<p className="wnMuted">No body captured. HTTP sampling uses GET; HAR bodies are omitted for privacy.</p>}</>}
      {(tab==="preview"||tab==="response")&&<>{r.responsePreviewAvailable&&preview?<pre>{preview}</pre>:<div className="wnEmptySmall"><FileText size={23}/><strong>Response content not captured</strong><p>HTTP sampling and HAR import store request metadata, not private or binary response content. Browser capture can provide a capped text preview.</p></div>}</>}
      {tab==="timing"&&<><h4>Timing measurements</h4><p className="wnMuted">{r.evidenceSource==="HTTP resource scan"?"HTTP waiting time includes connection setup. Media and large responses may be sampled.":"Only recorded phases are shown. TLS can overlap connection time."}</p>{PHASES.map(([id,label,color])=><div key={id} className="wnPhase"><span><i style={{background:color}}/>{label}</span><div><b style={{width:measured(r.timings?.[id])&&r.durationMs?Math.min(100,r.timings[id]/r.durationMs*100)+"%":"0%",background:color}}/></div><strong>{time(r.timings?.[id])}</strong></div>)}<DataPairs data={{"Capture offset":time(r.startOffsetMs),"Total duration":time(r.durationMs),"Transferred":bytes(r.transferSize),"Resource size":bytes(r.resourceSize),"Body sampled":bytes(r.sampledBytes),"Declared content length":bytes(r.contentLength)}}/>{r.partial&&<p className="wnMuted">Partial response sample; full resource size is not measured.</p>}</>}
      {tab==="context"&&<><DataPairs data={{"Evidence source":r.evidenceSource||"Unknown","Started":r.startedDateTime?new Date(r.startedDateTime).toLocaleString():"Not captured","Type":resourceType(r),"Cache":cacheText(r),"Initiator":r.initiator||"Not captured","Remote address":r.remoteAddress||"Not captured","Capture status":r.failed?"Failed":r.status>0?"Response observed":"Unknown"}}/><h4>Privacy</h4><p className="wnMuted">Sensitive authentication and cookie values are redacted. Cookie values are not stored from HAR files.</p></>}
    </div>
  </aside>;
}

function CaptureReview({capture}) {
  const [answer,setAnswer]=useState("");
  const [pending,setPending]=useState(false);
  const rows=capture.network;
  const counts={};
  const codes={};
  let slowest=null;
  for (const row of rows) {
    const type=resourceType(row);
    counts[type]=(counts[type]||0)+1;
    const code=row.status??(row.failed?"failed":"unavailable");
    codes[code]=(codes[code]||0)+1;
    if(measured(row.durationMs)) slowest=Math.max(slowest??0,row.durationMs);
  }
  async function review() {
    setPending(true);
    try {
      const res=await api("ai/repair",{
        category:"Network",title:"Chromium request summary",
        evidence:JSON.stringify({counts,codes,slowestMs:slowest,dropped:capture.dropped,partial:!!capture.partial}),
        prompt:"Explain only measured counts, status codes and slowest duration. Label hypotheses. Give one concrete next check. Do not invent file names, server causes or missing measurements."
      });
      setAnswer(res.output || "No explanation returned.");
    } catch(error) {setAnswer(error.message);}
    finally {setPending(false);}
  }
  return <section style={{padding:"12px 16px",display:"grid",gap:10}}>
    <div className="row gap wrap">
      <strong>Chromium · {rows.length} retained requests</strong>
      <small>{new Date(capture.observedAt).toLocaleString()}</small>
      <button className="btn small secondary" onClick={review} disabled={pending}><Sparkles size={14}/>{pending?"Analyzing…":"Explain with AI"}</button>
      <small>Shares counts and timing only</small>
    </div>
    {capture.warning && <p role="status">Partial capture · {capture.warning}</p>}
    {capture.dropped>0 && <small>Latest run omitted {capture.dropped} requests after the 300-row limit.</small>}
    <div style={{display:"flex",height:8,borderRadius:6,overflow:"hidden"}}>
      {Object.entries(counts).map(([type,count])=><div key={type} title={type+" · "+count} style={{flex:count,background:COLORS[type]}}/>)}
    </div>
    <div className="row gap wrap">{Object.entries(counts).map(([type,count])=><span key={type}><span style={{color:COLORS[type]}}>●</span> {type} {count}</span>)}</div>
    {answer && <div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}><strong>AI interpretation</strong><p>{answer}</p></div>}
  </section>;
}

export default function NetworkPanel({capture,requests=[],projectName="wingos",onCapture,onScan,onClear,onImportHar,busy=false,canCapture=false,scan}){
  const [type,setType]=useState("All"),[query,setQuery]=useState(""),[source,setSource]=useState("all"),[status,setStatus]=useState("all"),[sort,setSort]=useState(["startOffsetMs","asc"]),[selectedId,setSelectedId]=useState(null),[settings,setSettings]=useState(false),[throttle,setThrottle]=useState("none"),[device,setDevice]=useState("desktop"),[preserve,setPreserve]=useState(false);
  const groups=useMemo(()=>{const map=new Map();for(const r of requests){const key=r.timingGroup||"untimed";const old=map.get(key)||{key,name:r.evidenceSource||"Recorded requests",max:0,rows:0,at:r.startedDateTime};old.rows++;if(measured(r.startOffsetMs)&&measured(r.durationMs))old.max=Math.max(old.max,r.startOffsetMs+r.durationMs);map.set(key,old);}return [...map.values()].map(g=>({...g,max:axisMax(g.max)}));},[requests]);
  const activeGroup=groups.find(g=>g.key===source);
  const sourceRows=source==="all"?requests:requests.filter(r=>(r.timingGroup||"untimed")===source);
  const counts=Object.fromEntries(TYPES.map(t=>[t,t==="All"?sourceRows.length:sourceRows.filter(r=>resourceType(r)===t).length]));
  const rows=useMemo(()=>{const q=query.trim().toLowerCase();const [key,dir]=sort;return sourceRows.filter(r=>(type==="All"||resourceType(r)===type)&&(status==="all"||status==="failed"&&bad(r)||status==="cached"&&r.fromCache||status==="pending"&&!r.failed&&!r.status||status==="success"&&r.status>=200&&r.status<400)&&(!q||[r.url,r.name,r.method,r.status,r.initiator,r.mimeType].some(v=>String(v??"").toLowerCase().includes(q)))).slice().sort((a,b)=>{const av=a[key],bv=b[key];if(av==null)return bv==null?0:1;if(bv==null)return -1;return (typeof av==="number"&&typeof bv==="number"?av-bv:String(av).localeCompare(String(bv)))*(dir==="asc"?1:-1);});},[sourceRows,type,status,query,sort]);
  const selected=requests.find(r=>r.id===selectedId);
  const visibleGroups=activeGroup?[activeGroup]:groups.filter(g=>g.key!=="untimed");
  const transfer=rows.filter(r=>measured(r.transferSize)),failures=rows.filter(bad).length;
  const capturedDuration=visibleGroups.length===1&&rows.some(r=>measured(r.startOffsetMs)&&measured(r.durationMs))?Math.max(0,...rows.filter(r=>measured(r.startOffsetMs)&&measured(r.durationMs)).map(r=>r.startOffsetMs+r.durationMs)):null;
  const toggleSort=key=>setSort(([old,dir])=>[key,old===key&&dir==="asc"?"desc":"asc"]);
  return <section className="wnPanel">
    <header className="wnHeader"><div><div className="wnHeading"><Activity size={20}/><h2>Network explorer</h2></div></div><div className="wnActions"><button className="btn small" onClick={onScan} disabled={!canCapture||busy}><RefreshCw size={14}/>{busy?"Working…":"Scan resources"}</button><button className="btn small secondary" onClick={()=>setSettings(v=>!v)} disabled={!canCapture||busy}><Globe2 size={14}/> Browser capture <ChevronDown size={13}/></button></div></header>
    {settings&&<div className="wnCaptureSettings"><span>Browser session</span><select aria-label="Browser device" value={device} onChange={e=>setDevice(e.target.value)}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select><select aria-label="Browser network throttle" value={throttle} onChange={e=>setThrottle(e.target.value)}><option value="none">No throttle</option><option value="fast4g">Fast 4G</option><option value="slow4g">Slow 4G</option></select><small className="wnMuted">Isolated fresh browser context</small><label><input type="checkbox" checked={preserve} onChange={e=>setPreserve(e.target.checked)}/> Keep previous capture</label><button className="btn small" disabled={busy} onClick={()=>onCapture?.({device,throttle,disableCache:true,preserve})}>Start capture</button></div>}
    {!!capture?.network?.length && <CaptureReview capture={capture}/>}
    <div className="wnStats"><div><small>Visible requests</small><strong>{rows.length}<em> / {requests.length}</em></strong></div><div><small>Failed</small><strong className={failures?"wnError":""}>{failures}</strong></div><div><small>Measured transfer</small><strong>{transfer.length?bytes(transfer.reduce((s,r)=>s+r.transferSize,0)):"—"}</strong><small>{transfer.length} of {rows.length} records</small></div><div><small>Capture span</small><strong>{time(capturedDuration)}</strong></div><div className="wnSourceNote"><strong>{scan?"HTTP scan available":"Capture sources"}</strong><small>{scan?"Static same-origin resources; runtime requests need HAR or browser.":"HTTP audit, HAR import and optional browser telemetry."}</small></div></div>
    <div className="wnToolbar"><div className="wnSearch"><Search size={15}/><input aria-label="Filter network requests" placeholder="Search URL, method, status, initiator…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="wnIcon" onClick={()=>setQuery("")} aria-label="Clear search"><X size={14}/></button>}</div><select aria-label="Capture source" value={source} onChange={e=>setSource(e.target.value)}><option value="all">All captures</option>{groups.map(g=><option key={g.key} value={g.key}>{g.name} · {g.at?new Date(g.at).toLocaleTimeString():"No time"} ({g.rows})</option>)}</select><select aria-label="Request status filter" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="success">Successful HTTP</option><option value="failed">Failed</option><option value="cached">Cached</option><option value="pending">Pending / unknown</option></select><div className="wnToolbarIcons"><button className="wnIcon" title="Import HAR" aria-label="Import HAR" onClick={onImportHar}><Upload size={17}/></button><button className="wnIcon" title="Export visible HAR metadata" aria-label="Export HAR" disabled={!rows.some(r=>r.startedDateTime&&/^https?:|^wss?:/i.test(r.url||""))} onClick={()=>exportHar(rows,projectName)}><Download size={17}/></button><button className="wnIcon" title="Clear network records" aria-label="Clear network requests" disabled={!requests.length||busy} onClick={()=>{onClear?.();setSelectedId(null);setSource("all");}}><Trash2 size={17}/></button></div></div>
    <div className="wnFilters" role="group" aria-label="Resource types">{TYPES.map(t=><button key={t} type="button" aria-pressed={type===t} className={type===t?"active":""} onClick={()=>setType(t)}>{t!=="All"&&<i style={{background:COLORS[t]}}/>}{t}<small>{counts[t]}</small></button>)}</div>
    {visibleGroups.length>0&&<div className="wnTimeline"><div className="wnTimelineLabel"><span><Activity size={13}/> Capture timeline</span><small>Independent clock for each capture · resource colors</small></div>{visibleGroups.slice(-8).map(g=><div className="wnTimelineGroup" key={g.key}><span title={g.name}>{g.name} <small>{g.rows}</small></span><div className="wnRuler"><div className="wnRulerTicks">{[0,1,2,3,4,5].map(i=><span key={i}>{time(g.max*i/5)}</span>)}</div><div className="wnOverviewTrack">{rows.filter(r=>r.timingGroup===g.key&&measured(r.startOffsetMs)&&measured(r.durationMs)).slice(0,300).map((r,i)=><button key={r.id} aria-label={"Inspect "+r.name} title={r.name+" · "+time(r.durationMs)} onClick={()=>setSelectedId(r.id)} style={{left:r.startOffsetMs/g.max*100+"%",width:Math.max(.35,r.durationMs/g.max*100)+"%",top:(i%5)*5+"px",background:bad(r)?"#f47280":COLORS[resourceType(r)]}}/>)}</div></div></div>)}</div>}
    <div className={"wnSplit "+(selected?"withDetails":"")}>
      <div className="wnTableScroll">{rows.length?<table className="wnTable"><thead><tr>{[["name","Name"],["status","Status"],["resourceType","Type"],["method","Method"],["initiator","Initiator"],["transferSize","Transferred"],["resourceSize","Size"],["durationMs","Time"]].map(([key,label])=><th key={key}><button onClick={()=>toggleSort(key)} title={"Sort by "+label}>{label}<ArrowUpDown size={11}/></button></th>)}<th>Waterfall</th></tr></thead><tbody>{rows.map(r=><tr key={r.id} onClick={()=>setSelectedId(r.id)} className={(selectedId===r.id?"active ":"")+(bad(r)?"failed":"")}><td><button className="wnName" title={r.url} onClick={()=>setSelectedId(r.id)}><i style={{background:COLORS[resourceType(r)]}}/><span>{r.name||r.url}<small>{r.evidenceSource||"Observed request"}</small></span></button></td><td><span className={"wnStatus "+(bad(r)?"error":r.status>=200&&r.status<400?"success":"neutral")}>{statusText(r)}</span></td><td>{resourceType(r)}</td><td>{r.method||"—"}</td><td className="wnTruncate" title={r.initiator}>{r.initiator||"—"}</td><td>{r.fromCache?cacheText(r):bytes(r.transferSize)}</td><td title={r.partial?"Partial sample":""}>{measured(r.resourceSize)?bytes(r.resourceSize):measured(r.sampledBytes)?bytes(r.sampledBytes)+" sampled":"—"}</td><td>{time(r.durationMs)}</td><td><Waterfall r={r} max={groups.find(g=>g.key===r.timingGroup)?.max}/></td></tr>)}</tbody></table>:<div className="wnEmpty"><Globe2 size={32}/><h3>{requests.length?"No matching requests":"No captured requests yet"}</h3><p>{requests.length?"Change the resource type, status or search filter.":"Scan the URL for its declared assets, import a browser HAR, or start optional browser capture."}</p>{!requests.length&&canCapture&&<button className="btn small" onClick={onScan} disabled={busy}>Scan resources</button>}</div>}</div>
      {selected&&<Details key={selected.id} r={selected} onClose={()=>setSelectedId(null)}/>}
    </div>
    <footer className="wnFooter"><span>{rows.length} shown · {requests.length} recorded · unknown data stays unmeasured</span>{scan&&<span>{scan.skipped?.length||0} out-of-scope references · {scan.limited?"bounded sample":"sample completed"}</span>}</footer>
    {scan?.skipped?.length>0&&<details className="wnSkipped"><summary>Declared but not probed ({scan.skipped.length})</summary>{scan.skipped.map((r,i)=><div key={i}><span>{r.resourceType}</span><span title={r.url}>{r.url}</span><small>{r.reason}</small></div>)}</details>}
  </section>;
}
