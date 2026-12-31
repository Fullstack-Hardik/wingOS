"use client";
import {useMemo,useState,useRef,useEffect} from "react";
import {ReactFlow,Background,Controls,MiniMap,MarkerType} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {Graph,layout} from "@dagrejs/dagre";
import {linksFor,callLinks,aliasLinks} from "../lib/symbols.mjs";
import {api} from "../lib/api.mjs";

export default function SourceAtlas({code,project,linked,onOpenFile}){
 const modules=code.modules||[];
 const [query,search]=useState(""),[focus,select]=useState(""),[direction,rotate]=useState("LR"),[answer,show]=useState("");
 const root=useRef(),request=useRef(),cache=useRef(new Map());
 useEffect(()=>()=>request.current?.abort(),[]);
 const links=useMemo(()=>linksFor(modules),[modules]);
 const aliases=useMemo(()=>new Set(aliasLinks(modules).map(([a,b])=>a+"\0"+b)),[modules]);
 const [onlyCalls,setCalls]=useState(false);
 const calls=useMemo(()=>callLinks(modules),[modules]);
 const related=calls.filter(c=>c.from===focus||c.target===focus);
 const file=modules.find(m=>m.path===focus);
 const incoming=links.filter(([,b])=>b===focus).map(([a])=>a);
 const outgoing=links.filter(([a])=>a===focus).map(([,b])=>b);
 const graph=useMemo(()=>{
   const hits=modules.filter(m=>[m.path,...m.functions.map(f=>f.name),...m.exports,...m.calls,...(m.sites||[]).map(s=>s.callee)].some(v=>v.toLowerCase().includes(query.toLowerCase())));
   const matches=new Set(hits.map(m=>m.path));
   const ids=onlyCalls?new Set():new Set(matches);
   const pairs=new Map();
   for(const c of calls){
     const key=c.from+"\0"+c.target;
     if(!pairs.has(key))pairs.set(key,new Set());
     pairs.get(key).add(c.jsx?"<"+c.callee+">":c.name);
   }
   const visible=onlyCalls?links.filter(([a,b])=>pairs.has(a+"\0"+b)):links;
   for(const [a,b] of visible)if(matches.has(a)||matches.has(b)){ids.add(a);ids.add(b)}
   const g=new Graph().setGraph({rankdir:direction,nodesep:24,ranksep:138}).setDefaultEdgeLabel(()=>({}));
   for(const id of ids)g.setNode(id,{width:230,height:72});
   const edges=visible.filter(([a,b])=>ids.has(a)&&ids.has(b)).map(([source,target],i)=>{
     g.setEdge(source,target);
     const active=source===focus||target===focus;
     const names=[...(pairs.get(source+"\0"+target)||[])];
     return {id:String(i),source,target,label:(active||onlyCalls)&&names.length?names.slice(0,2).join(", ")+(names.length>2?" +"+(names.length-2):""):undefined,labelBgStyle:{fill:"#35271e",fillOpacity:1},labelBgBorderRadius:6,labelStyle:{fontSize:11,fill:"#ffc084"},markerEnd:{type:MarkerType.ArrowClosed},style:{strokeDasharray:aliases.has(source+"\0"+target)?"6 4":undefined,stroke:active?"#ef9354":"#778293",strokeWidth:active?2:1}};
   });
   layout(g);
   const nodes=modules.filter(m=>ids.has(m.path)).map(m=>{
     const id=m.path,{x,y}=g.node(id);
     return {id,position:{x:x-115,y:y-36},sourcePosition:direction==="LR"?"right":"bottom",targetPosition:direction==="LR"?"left":"top",
       data:{label:<div title={id} className="atlasLabel"><b>{id.split("/").pop()}</b><small>{id} · {m.functions.length} {m.functions.length===1?"function":"functions"}</small></div>},
       style:{width:230,height:72,background:"var(--tile,#20242b)",color:"inherit",borderRadius:10,borderColor:focus===id?"#f99b59":"#667383"}};
   });
   return {nodes,edges};
 },[modules,links,query,direction,focus,onlyCalls,calls,aliases]);
 async function inspect(path){
   select(path);request.current?.abort();
   if(cache.current.has(path))return show(cache.current.get(path));
   const controller=request.current=new AbortController();
   const selected=modules.find(m=>m.path===path);
   show("Reviewing file…");
   try{
     const result=await api("ai/repair",{mode:"project-chat",category:"Source map",projectId:linked?project.id:undefined,repoRevision:linked?code.commit:undefined,includeSource:linked,
      selectedSource:{file:path,line:selected.functions[0]?.line||1},projectKnowledge:{source:{paths:[path],revision:code.commit}},
      prompt:"Explain this file, connections, evidenced issues and improvements in four short sections. Distinguish static hints from verified code. Do not invent behavior.",
      evidence:JSON.stringify({path,staticCalls:calls.filter(c=>c.from===path||c.target===path).slice(0,6),imports:selected.imports,exports:selected.exports,functions:selected.functions,calls:selected.calls}).slice(0,1900)},"POST",controller.signal);
     if(!controller.signal.aborted){cache.current.set(path,result.output);show(result.output)}
   }catch(e){if(!controller.signal.aborted)show(e.message)}
 }
 function exportGraph(){
   const ids=new Map(graph.nodes.map((n,i)=>[n.id,"n"+i]));
   const lines=["flowchart "+direction,...graph.nodes.map(n=>ids.get(n.id)+'["'+n.id.replace(/[^a-zA-Z0-9._ /-]/g,"_")+'"]'),...graph.edges.map(e=>ids.get(e.source)+(e.style.strokeDasharray?" -.-> ":" --> ")+ids.get(e.target))];
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain"}));a.download="source.mmd";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 if(!modules.length)return <p>Sync the repository or import a supported JS/TS folder to index functions.</p>;
 return <section ref={root} className="auditPanel flow atlas">
 <div className="row gap wrap"><input aria-label="Search files or functions" placeholder="File or function" value={query} onChange={e=>search(e.target.value)}/>
 <button className="btn small secondary" aria-pressed={onlyCalls} onClick={()=>setCalls(!onlyCalls)}>{onlyCalls?"Show all imports":"Calls & JSX"} · {calls.length}</button>
 <button className="btn small secondary" onClick={()=>rotate(direction==="LR"?"TB":"LR")}>{direction==="LR"?"Vertical":"Horizontal"}</button>
 <button className="btn small secondary" onClick={exportGraph}>Export Mermaid</button>
 <button className="btn small secondary" onClick={()=>document.fullscreenElement?document.exitFullscreen():root.current.requestFullscreen?.()}>Fullscreen</button></div>
 <small>{modules.length} indexed modules · {links.length} import links · {aliases.size} inferred alias pairs (dashed) · Select a file for AI review ({linked?"source excerpts":"symbol metadata only"})</small>
 <div className="atlasGrid"><div style={{height:"64vh",flex:"1 1 320px",minWidth:0}}>
 {!graph.nodes.length?<p role="status">No matching connections. Try all imports or clear search.</p>:<ReactFlow key={direction+query+!!file+onlyCalls} {...graph} fitView minZoom={0.025} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_,n)=>inspect(n.id)}><Background/><Controls/><MiniMap pannable zoomable nodeColor="#7a8ba9" maskColor="#10131a88" style={{background:"#212630"}}/></ReactFlow>}</div>
 {file&&<aside className="atlasDetail flow"><button className="btn small secondary" onClick={()=>{request.current?.abort();select("")}}>Close</button><strong>{focus}</strong>
 <button className="btn small" onClick={()=>onOpenFile(focus)}>View code</button>
 {file.partial&&<small>Partial parse</small>}
 <strong>Static uses · {related.length}</strong>
 <small>Matched by import and export names. Runtime execution is unverified.</small>
 {related.slice(0,60).map((c,i)=><button className="textLink" key={i} onClick={()=>onOpenFile(c.from,c.line)}>{c.from} · L{c.line} · {c.jsx?"<"+c.callee+">":c.callee+"()"} → {c.target} / {c.name}{c.inferred?" · inferred alias":""}</button>)}
 {file.functions.map(f=><button className="textLink" key={f.name+f.line} onClick={()=>onOpenFile(focus,f.line)}>{f.name} · L{f.line}</button>)}
 <small>Exports · {file.exports.join(", ")||"None detected"}</small>
 <small>Calls · {file.calls.join(", ")||"None detected"}</small>
 {Object.entries({Imports:outgoing,"Imported by":incoming}).map(([title,paths])=><div key={title}><strong>{title} ({paths.length})</strong>{paths.map(p=><div key={p}><button className="textLink" onClick={()=>inspect(p)}>{p}</button></div>)}</div>)}
 <div style={{whiteSpace:"pre-wrap"}}>{answer}</div></aside>}</div></section>
}
