"use client";
import {useState} from "react";
import {api} from "../lib/api.mjs";
export function ProjectSettings({project,code,branches,branch,changeBranch,auto,toggle}){
 const [error,fail]=useState(""),[busy,wait]=useState(false);
 async function save(e){
   e.preventDefault();wait(true);fail("");
   try{
    const data=Object.fromEntries(new FormData(e.currentTarget));
    if(!data.url.trim()&&!data.repo.trim())throw Error("Provide a website or repository.");
    await api("projects/"+project.id,data,"PATCH");
    location.replace("/workspace?project="+encodeURIComponent(project.id));
   }catch(e){fail(e.message);wait(false)}
 }
 return <section className="auditPanel flow"><h2>Project settings</h2>
 <small>Project ID · {project.id}</small><small>Indexed commit · {code.commit||"Not synced"}</small>
 {project.repo&&<label>Active branch <select value={branch} onChange={e=>changeBranch(e.target.value)}>{[...new Set(["HEAD",branch,...branches.map(b=>b.name)])].map(b=><option key={b}>{b}</option>)}</select></label>}
 <label><input type="checkbox" checked={auto} onChange={toggle}/> Refresh HTTP and repository while visible</label>
 {project.localOnly?<p>Local imports are temporary.</p>:<form className="flow projectFields" onSubmit={save}>
 {Object.entries({name:"Project name",url:"Website URL",repo:"GitHub repository · owner/name",description:"Description"}).map(([name,title])=><label key={name}>{title}<input name={name} required={name==="name"} defaultValue={project[name]||""}/></label>)}
 <label>Environment<select name="envType" defaultValue={project.envType}>{["local","staging","production"].map(v=><option key={v}>{v}</option>)}</select></label>
 <small>Existing reports and monitoring history stay attached to this project ID.</small>
 <button disabled={busy} className="btn small">Save and reopen</button>{error&&<p role="alert">{error}</p>}</form>}</section>
}

export function StatusBars({rows}){
 const [filter,set]=useState("");
 const groups=["2xx","3xx","4xx","5xx","Other"].map((key,i)=>({key,color:["#34d399","#60a5fa","#fb923c","#f87171","#9499a0"][i],items:rows.filter(r=>key==="Other"?!(r.status>=200&&r.status<600):Math.floor(r.status/100)===i+2)})).filter(g=>g.items.length);
 return <div className="flow"><div style={{display:"flex",gap:3,height:34}}>{groups.map(g=><button type="button" key={g.key} title={g.key+" · "+g.items.length} aria-label={g.key} style={{background:g.color,flex:g.items.length,border:0,borderRadius:5}} onClick={()=>set(filter===g.key?"":g.key)}/>)}</div>
 <div className="row gap wrap">{groups.map(g=><button key={g.key} className="textLink" style={{color:g.color}} onClick={()=>set(filter===g.key?"":g.key)}>{g.key} · {g.items.length}</button>)}</div>
 <div style={{maxHeight:155,overflow:"auto"}}>{groups.find(g=>g.key===filter)?.items.map((r,i)=><div key={i}>{r.status||"Unknown"} · {r.method} {r.url?.split(/[?#]/)[0]}</div>)}</div></div>
}

export function Inventory({code,files=[],onOpen}){
 const modules=(code.modules||[]).filter(m=>m.env?.length);
 const hints=files.filter(f=>/(^|\/)(vercel\.json|render\.ya?ml|netlify\.toml|Dockerfile|fly\.toml)$/.test(f.path));
 if(!modules.length&&!hints.length)return null;
 const cards=[
 {label:"Deployment files",items:hints.map(f=>({path:f.path})),tint:"blue"},
 {label:"Environment references",items:modules,tint:"violet"}
 ].filter(c=>c.items.length);
 return <section className="auditPanel techBento">
 <div className="auditPanelHead"><h3>Repository configuration</h3></div>
 <div className="techStatRow">{cards.map(c=><details key={c.label} className={"tbCard tint-"+c.tint+" techMiniStat"}>
 <summary><div className="tbMetric">{c.items.length}</div><div className="tbLabel">{c.label}</div></summary>
 <div className="flow">{c.items.map(m=><div key={m.path}><button type="button" className="textLink" onClick={()=>onOpen(m.path)}>{m.path}</button>{m.env?.length>0&&<small style={{display:"block",overflowWrap:"anywhere"}}>{m.env.join(", ")}</small>}</div>)}</div>
 {c.tint==="violet"&&<small>Variable names only; credential safety requires separate checks.</small>}
 </details>)}</div></section>
}
export function SeoPrompt({project,knowledge,audit}){
 const [result,show]=useState(""),[pending,wait]=useState(false),[error,fail]=useState(""),[copied,mark]=useState(false);
 async function generate(){
   wait(true);fail("");mark(false);
   try{
    const response=await api("ai/repair",{mode:"generate-prompt",category:"SEO",projectId:project.localOnly?undefined:project.id,projectKnowledge:{...knowledge,audit},prompt:"Prepare a developer prompt for the measured SEO issues. Include title, metadata and crawl findings only where evidenced, implementation scope and verification. Never invent measurements."});
    show(response.output);
   }catch(e){fail(e.message)}finally{wait(false)}
 }
 return <div className="flow"><div className="row gap wrap"><button className="btn small secondary" disabled={pending} onClick={generate}>{pending?"Preparing…":result?"Regenerate SEO prompt":"Generate SEO fix prompt"}</button>
 {result&&<button className="btn small" onClick={async()=>{try{await navigator.clipboard.writeText(result);mark(true)}catch{fail("Select the prompt and copy manually.")}}}>{copied?"Copied":"Copy prompt"}</button>}</div>
 {error&&<p role="alert">{error}</p>}{result&&<textarea rows={9} readOnly value={result} aria-label="SEO fix prompt"/>}</div>
}
