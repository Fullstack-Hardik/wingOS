"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Globe,Network,TerminalSquare,Code2,ExternalLink,RefreshCw} from "lucide-react";
import {api,trackJob} from "../lib/api.mjs";
import {observedPage,browserSnapshot,projectPage,readInspector,reviewPage} from "../lib/inspector.mjs";
import "./devtools.css";

const tabs=["Network","Console","Elements","Routes","Media","Sources","Performance","Application","Security"];
const ms=n=>Number.isFinite(n)?Math.round(n)+" ms":"—";
const safeUrlObj = (v) => { try { return v ? new URL(v) : null; } catch { return null; } };
const safeHref=value=>{try{const u=new URL(value);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:""}catch{return ""}};
const humanType=r=>{
  const type=r.resourceType || "";
  if (/fetch|xhr/i.test(type)) return "Fetch/XHR";
  if (/script/i.test(type)||/\.m?js$/i.test(r.url)) return "JavaScript";
  if (/\.css$/i.test(r.url)) return "CSS";
  if (/image|img/i.test(type)||/\.(png|webp|jpg|svg|avif|gif)$/i.test(r.url)) return "Images";
  if (/\.woff2?$|\.ttf$/i.test(r.url)) return "Fonts";
  return type==="navigation"?"Document":type || "Other";
};
function Bars({values}) {
  const sorted=Object.entries(values).sort((a,b)=>b[1]-a[1]);
  return <div className="dtBars">{sorted.map(([k,n])=><div key={k}><span>{k}</span><i><b style={{width:100*n/Math.max(1,sorted[0][1])+"%"}}/></i><strong>{n}</strong></div>)}</div>;
}
function NetworkView({rows}) {
  const [query,search]=useState(""), [filter,choose]=useState("All");
  const span=Math.max(1,...rows.map(r=>(r.startOffsetMs||0)+(r.durationMs||0)));
  const filtered=rows.filter(r=>(filter==="All" || humanType(r)===filter) && r.url.toLowerCase().includes(query.toLowerCase()));
  return <>
    <div className="dtLine"><input aria-label="Filter requests" placeholder="Filter by URL" value={query} onChange={e=>search(e.target.value)}/>
    <select aria-label="Filter by resource" value={filter} onChange={e=>choose(e.target.value)}>{[...new Set(["All",...rows.map(humanType)])].map(t=><option key={t}>{t}</option>)}</select>
    <small>{filtered.length} of {rows.length} requests</small></div>
    <div className="dtScroll"><table><thead><tr>{["Resource","Status","Type","Method","Transfer","Time","Waterfall · "+ms(span)].map(k=><th key={k}>{k}</th>)}</tr></thead>
    <tbody>{filtered.map((r,i)=><tr key={i}><td><details><summary title={r.url}>{r.url.split("/").pop() || "/"}</summary>{r.url}<br/>{r.evidenceSource} · {r.initiator || r.resourceType} {r.failureReason}
    {r.timings && Object.entries(r.timings).filter(([,v])=>Number.isFinite(v)).map(([k,v])=><div key={k}>{k} · {ms(v)}</div>)}</details></td>
    <td className={r.failed||r.status>=400?"dtRed":r.status>=200&&r.status<300?"dtGreen":""}>{r.status|| (r.failed?"Failed":"—")}</td>
    <td>{humanType(r)}</td><td>{r.method||"—"}</td><td>{r.transferSize==null?"—":r.transferSize+" B"}</td><td>{ms(r.durationMs)}</td>
    <td><i>{r.durationMs!=null&&<b style={{marginLeft:100*(r.startOffsetMs||0)/span+"%",width:100*r.durationMs/span+"%"}}/>}</i></td></tr>)}</tbody></table></div>
    {!filtered.length&&<p>No matching requests.</p>}
  </>;
}

export default function DevToolsPage({project,code,onInspection,onSource}) {
  const initialRoot=projectPage(project.url,project.url?.split(/[?#]/)[0]);
  const [root,setRoot]=useState(initialRoot);
  const [target,setTarget]=useState(root), [address,edit]=useState(root), [preview,show]=useState(false);
  const [queued,queue]=useState(""), [reload,bump]=useState(0), [tab,select]=useState("Network");
  const [live,connect]=useState(null), [docs,save]=useState({}), [scan,setScan]=useState(null);
  const [waiting,wait]=useState(false), [error,fail]=useState(""), [sampling,sample]=useState(false);
  const [host,setHost]=useState(""), frame=useRef(null), channel=useRef(null), run=useRef(0), request=useRef(null);
  const url=live?.url || target, doc=docs[url], current=scan?.url===url?scan:null;
  const paths=useMemo(()=>[...new Set([root,url,...(live?.links || []),...Object.keys(docs),...Object.values(docs).flatMap(p=>p.discoveredLinks||[])].filter(v=>projectPage(root,v)))],[docs,root,url,live]);
  const rows=useMemo(()=>live?.network || current?.rows || (doc?[{url,status:doc.status,method:"GET",durationMs:doc.ms,resourceType:"Document",evidenceSource:"Public HTML",startOffsetMs:0}]:[]),[live,current,doc,url]);
  const tags=live?.tags || doc?.tagCounts || {};
  const elements=live?.elements || doc?.elements || [];
  const policy=doc?.policy;
  const snippet='<script src="'+host+'/wing-inspector.js"></script>';
  function resetFrame() {
    channel.current?.close();
    channel.current=null;
    connect(null);
  }
  function handshake() {
    resetFrame();
    if (!frame.current || !target) return;
    const {port1,port2}=new MessageChannel();
    channel.current=port1;
    port1.onmessage=e=>{
      if(channel.current!==port1) return;
      const data=readInspector(root,e.data);
      if(data) connect(data);
    };
    frame.current.contentWindow.postMessage("wing-inspect-v2",new URL(target).origin,[port2]);
  }
  async function inspect(value,all=true) {
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    wait(true); fail("");
    try {
      const result=await api("seo/content-audit",{url:value,single:!all},"POST",controller.signal);
      if(controller.signal.aborted) return;
      const first=result.pages?.[0];
      if (!first) throw Error("No HTML document returned. Check the page address.");
      const finalPage=observedPage(root,first.url);
      if(!finalPage) throw Error("Redirected outside this project. Connect the final URL to inspect it.");
      if (value!==finalPage) {
        resetFrame();if(!projectPage(root,finalPage)) setRoot(finalPage);setTarget(finalPage);edit(finalPage);
      }
      const next={};
      result.pages.forEach((p,i)=>{
        if(projectPage(finalPage,p.url)) next[p.url]={...p,at:result.scannedAt,ms:i?null:result.documentMs,policy:i?null:result.policy};
      });
      save(old=>({...(all ? {} : old),...next,[value]:next[first.url]}));
      if(all) queue(first.url);
    } catch(e){if(!controller.signal.aborted) {save(old=>{const next={...old};delete next[value];return next});fail(e.message)}}
    finally {if(!controller.signal.aborted) wait(false)}
  }
  function navigate(value) {
    const next=projectPage(root,value);
    if(!next || new URL(next).origin===location.origin) return fail("Use a page on the connected website without a query or fragment.");
    run.current++;queue("");show(false);sample(false);resetFrame(); setTarget(next); edit(next); bump(n=>n+1); setScan(null); inspect(next);
  }
  useEffect(()=>{
    setHost(location.origin);
    const timer=setTimeout(()=>{if(root && !request.current) inspect(root)},50);
    return ()=>{clearTimeout(timer);channel.current?.close();request.current?.abort();run.current++};
  },[initialRoot]);
  useEffect(()=>{
    edit(url);setScan(null);sample(false);run.current++;
    if(url!==target) {request.current?.abort();wait(false);fail("")}
  },[url,target]);
  useEffect(()=>{
    if(url) onInspection(reviewPage(project,code,url,doc,live,rows,paths));
    else onInspection(null);
  },[url,doc,live,rows,paths,project,code,onInspection]);
  const [stage,setStage]=useState("");
  useEffect(()=>{
    if (queued && queued===url && !waiting) {
      queue("");
      capture();
    }
  },[queued,url,waiting]);
  async function capture() {
    const id=++run.current;
    sample(true); fail(""); show(false); channel.current?.close(); channel.current=null;
    try {
      setStage("Starting capture…");
      const job=await api("inspect/deep",{url,devtools:true,background:true,device:"desktop"});
      const response=job.id ? await trackJob(job.id,"devtools",{url},stage=>{
        if (id===run.current) setStage(stage);
      }) : {capture:job};
      if (id!==run.current) return;
      if (response.http) {
        connect(null);
        setScan({...response.http,url});
        fail(response.warning?.startsWith("HTTP sample only.") ? "" : response.warning || "");
        return;
      }
      const result=response.capture;
      if (id!==run.current) return;
      const snapshot=browserSnapshot(root,result);
      if (!projectPage(root,snapshot.url)) { setRoot(snapshot.url); setTarget(snapshot.url); }
      connect(snapshot);
      if (response.warning || result.warning) fail(response.warning || result.warning);
      else if (!snapshot.image) fail("Viewport unavailable. Captured data is shown below.");
    } catch (err) {
      if (id===run.current) {
        if (!doc) await inspect(url,false);
        if (id===run.current) fail(err.message+" Browser capture unavailable. Showing available HTTP evidence.");
      }
    } finally { if (id===run.current) {sample(false);setStage("");} }
  }
  const assets=[...new Map([...(doc?.assets||[]),...(doc?.images||[]).map(i=>({url:i.url,tag:"img"})),...rows.filter(r=>/Images|Fonts|Media|audio|video|JavaScript|CSS/i.test(humanType(r))).map(r=>({tag:humanType(r),url:r.url}))].filter(a=>safeHref(a.url)).map(a=>[a.url,a])).values()];
  const missing=<p>Console logs require the connected site script or an isolated browser. HTTP samples do not contain JavaScript logs.</p>;
  const stats=[
    [Globe,"Known pages",paths.length,"Routes","blue"],
    [Network,"Requests",rows.length || (live?0:"—"),"Network","green"],
    [TerminalSquare,"Console errors",live?live.events.filter(e=>e.level==="error").length:"—","Console","orange"],
    [Code2,"Elements",Object.keys(tags).length?Object.values(tags).reduce((a,b)=>a+b,0):"—","Elements","blue"]
  ];
  if(!root) return <div className="auditPanel"><h1>DevTools</h1><p>Connect a website URL to inspect pages.</p></div>;
  return <div className="flow wingDT">
    <div className="flatBar overviewActions"><h1>DevTools</h1><small>{new Set(Object.values(docs).map(p=>p.url)).size} pages read · {paths.length} known</small></div>
    <section className="auditPanel">
      <form className="dtLine" onSubmit={e=>{e.preventDefault();if(!waiting&&!sampling)navigate(address)}}>
        <Globe size={16}/><input aria-label="Page address" value={address} onChange={e=>edit(e.target.value)} list="wingPages"/>
        <datalist id="wingPages">{paths.map(p=><option key={p} value={p}/>)}</datalist>
        <button className="btn small" disabled={waiting||sampling}><RefreshCw className={waiting||sampling?"spin":""} size={14}/> {waiting||sampling?"Inspecting…":"Inspect"}</button>
        <a href={url} target="_blank" rel="noreferrer" aria-label="Open page in new tab"><ExternalLink size={16}/></a>
      </form>
      {sampling&&stage&&<p role="status">{stage}</p>}
      {live?.light&&<p className="dtAmber">Partial browser capture · images, media, fonts and external scripts excluded to limit memory. Inspect again for public asset checks.</p>}
      {live?.image&&<details open><summary>Browser snapshot · {new Date(live.at).toLocaleTimeString()}</summary><img alt="Captured viewport" src={live.image} style={{maxWidth:"100%",maxHeight:"54vh",display:"block",margin:"auto"}}/></details>}
      {tab==="Console" && host && safeUrlObj(target)?.origin && host!==safeUrlObj(target).origin && !live?.snapshot && <details className="dtSetup" onToggle={e=>{show(e.currentTarget.open);if(!e.currentTarget.open)resetFrame()}}>
        <summary>Connect a development site for live logs</summary>
        <p>Include this script in the site head and expand this panel. Only use test data.</p><code>{snippet}</code>
        {preview&&<iframe key={target+reload} ref={frame} onLoad={handshake} title="Inspector connection" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" src={target}/>}
      </details>}
      {error?.startsWith("HTTP sample only.")?<p role="status" className="dtAmber">{error}</p>:error&&<div role="alert" className="dtRed row spread gap wrap"><span>{error}</span><button type="button" className="btn small secondary" onClick={() => inspect(url || root, true)}>Retry inspect</button></div>}
    </section>
    <div className="techStatRow">{stats.map(([Icon,label,value,name,tint])=><button key={name} className={"tbCard techMiniStat tint-"+tint} onClick={()=>select(name)}>
      <div className="tbCardTop"><Icon size={16} className="tbIcon"/><span>{label}</span></div><div className="tbMetric">{value}</div></button>)}</div>
    <section className="auditPanel">
      <nav aria-label="Inspection panels">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{t}</button>)}</nav>
      <div className="dtLine"><strong>{safeUrlObj(url)?.pathname || "/"}</strong><small role="status">{waiting?"Reading public HTML…":live?.snapshot?"Browser snapshot":live?"Inspector · live":current?"Public asset sample · browser logs unmeasured":doc?"Public HTML · "+new Date(doc.at).toLocaleTimeString():"Page not measured"}{(live?.limited||current?.limited)?" · partial":""}</small>
        {doc?.url&&doc.url!==url&&<small>Redirected to {doc.path}</small>}
      </div>
      {tab==="Network"&&<NetworkView key={url+!!live} rows={rows}/>}
      {tab==="Console"&&(!live?missing:!live.events.length?<p>No console events recorded on this page.</p>:live.events.map((e,i)=><div className={"dtEntry "+(e.level==="error"?"dtRed":e.level==="warn"?"dtAmber":"")} key={i}><b>{e.level}</b> {e.message} {e.url} {e.line?" · line "+e.line:""}</div>))}
      {tab==="Elements"&&<><Bars values={tags}/><details open><summary>Document tree · first 200 elements</summary><div className="dtScroll">{elements.map((e,i)=><div key={i} style={{paddingLeft:e.depth*12}}><code>&lt;{e.tag}&gt;</code> <small>{e.role} {e.display}</small></div>)}</div></details>
        {doc&&<><h3>Public HTML · {doc.wordCount} words</h3><strong>{doc.title}</strong><p>{doc.description}</p>{doc.headings.map((h,i)=><div key={i} className="dtEntry">{h.tag} · {h.text}</div>)}{doc.excerpt.map((t,i)=><p key={i}>{t}</p>)}</>}</>}
      {tab==="Routes"&&<><h3>{paths.length} known pages · public HTML only · up to 30 pages per inspection</h3>
        <div className="dtTree">{paths.map(p=><button key={p} aria-current={p===url?"page":undefined} disabled={waiting||sampling} onClick={()=>navigate(p)}>{safeUrlObj(p)?.pathname || p} <small>{docs[p]?.status || "Discovered"}</small></button>)}</div>
        <h3>Source routes · {code.routes?.length||0}</h3>{code.routes?.map((r,i)=><div className="dtEntry" key={i}>{r.method} {r.path} {r.file&&<button className="textLink" onClick={()=>onSource(r.file,r.line)}>{r.file}:{r.line}</button>}</div>)}</>}
      {["Media","Sources"].includes(tab)&&<>
        {tab==="Media"&&<p>{doc?.fonts?.map(f=>f.name).join(" · ")}</p>}
        {assets.filter(a=>/script|css|link/i.test(a.tag)===(tab==="Sources")).map(a=><div key={a.url} className="dtEntry">{a.tag} · <a target="_blank" rel="noreferrer" href={a.url}>{a.url}</a></div>)}
        {!assets.some(a=>/script|css|link/i.test(a.tag)===(tab==="Sources"))&&<p>No matching assets recorded.</p>}
        {tab==="Sources"&&<><h3>Indexed project files</h3>{code.paths?.map((p,i)=><button className="dtEntry textLink" onClick={()=>onSource(p,1)} key={i}>{p}</button>)}</>}</>}
      {tab==="Performance"&&<><p>Document HTTP · {ms(doc?.ms)}　 Browser first byte · {ms(live?.ttfb)}　 Window load · {ms(live?.load)}</p><h3>Total measured duration by type (ms)</h3><Bars values={rows.reduce((acc,r)=>{if(r.durationMs!=null)acc[humanType(r)]=(acc[humanType(r)]||0)+r.durationMs;return acc},Object.create(null))}/></>}
      {tab==="Application"&&(live?.snapshot?<p>Service workers blocked in isolated capture　 Cache stores · {live.caches ?? "Unmeasured"}</p>:live?<p>Browser · {live.online?"Online":"Offline"}　 Service worker · {live.worker?"Controlling page":"No active controller"}</p>:missing)}
      {tab==="Security"&&(policy?<>{Object.entries(policy).map(([k,v])=><div className="dtEntry" key={k}>{k} · {typeof v==="boolean"?(v?"Present":"Absent"):v||"Not declared"}</div>)}</>:<p>Inspect this page directly to read its response policies.</p>)}
    </section>
  </div>;
}
