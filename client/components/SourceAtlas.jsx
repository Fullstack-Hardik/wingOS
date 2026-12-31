"use client";
import {useMemo,useState,useRef,useEffect} from "react";
import {ReactFlow,Background,Controls,MiniMap,MarkerType} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {Graph,layout} from "@dagrejs/dagre";
import {linksFor} from "../lib/symbols.mjs";
import {api} from "../lib/api.mjs";

export default function SourceAtlas({code,project,linked,onOpenFile}){
 const modules=code.modules||[];
 const [query,search]=useState(""),[focus,select]=useState(""),[direction,rotate]=useState("LR"),[answer,show]=useState("");
 const root=useRef(),request=useRef(),cache=useRef(new Map());
 useEffect(()=>()=>request.current?.abort(),[]);
 const links=useMemo(()=>linksFor(modules),[modules]);
 const file=modules.find(m=>m.path===focus);
 const incoming=links.filter(([,b])=>b===focus).map(([a])=>a);
 const outgoing=links.filter(([a])=>a===focus).map(([,b])=>b);
 const graph=useMemo(()=>{
   const hits=modules.filter(m=>[m.path,...m.functions.map(f=>f.name)].some(v=>v.toLowerCase().includes(query.toLowerCase())));
   const ids=new Set(hits.map(m=>m.path));
   for(const [a,b] of links)if(hits.some(m=>m.path===a||m.path===b)){ids.add(a);ids.add(b)}
   const g=new Graph().setGraph({rankdir:direction,nodesep:24,ranksep:72}).setDefaultEdgeLabel(()=>({}));
   for(const id of ids)g.setNode(id,{width:230,height:72});
   const edges=links.filter(([a,b])=>ids.has(a)&&ids.has(b)).map(([source,target],i)=>{
     g.setEdge(source,target);
     const active=source===focus||target===focus;
     return {id:String(i),source,target,markerEnd:{type:MarkerType.ArrowClosed},style:{stroke:active?"#ef9354":"#778293",strokeWidth:active?2:1}};
   });
   layout(g);
   const nodes=modules.filter(m=>ids.has(m.path)).map(m=>{
     const id=m.path,{x,y}=g.node(id);
     return {id,position:{x:x-115,y:y-36},sourcePosition:direction==="LR"?"right":"bottom",targetPosition:direction==="LR"?"left":"top",
       data:{label:<div title={id} className="atlasLabel"><b>{id.split("/").pop()}</b><small>{id} · {m.functions.length} functions</small></div>},
       style:{width:230,height:72,background:"var(--tile,#20242b)",color:"inherit",borderRadius:10,borderColor:focus===id?"#f99b59":"#667383"}};
   });
   return {nodes,edges};
 },[modules,links,query,direction,focus]);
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
      evidence:JSON.stringify({path,imports:selected.imports,exports:selected.exports,functions:selected.functions,calls:selected.calls}).slice(0,1900)},"POST",controller.signal);
     if(!controller.signal.aborted){cache.current.set(path,result.output);show(result.output)}
   }catch(e){if(!controller.signal.aborted)show(e.message)}
 }
 function exportGraph(){
   const ids=new Map(graph.nodes.map((n,i)=>[n.id,"n"+i]));
   const lines=["flowchart "+direction,...graph.nodes.map(n=>ids.get(n.id)+'["'+n.id.replace(/[^a-zA-Z0-9._ /-]/g,"_")+'"]'),...graph.edges.map(e=>ids.get(e.source)+" --> "+ids.get(e.target))];
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain"}));a.download="source.mmd";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 if(!modules.length)return <p>Sync the repository or import a supported JS/TS folder to index functions.</p>;
 return <section ref={root} className="auditPanel flow atlas">
 <div className="row gap wrap"><input aria-label="Search files or functions" placeholder="File or function" value={query} onChange={e=>search(e.target.value)}/>
 <button className="btn small secondary" onClick={()=>rotate(direction==="LR"?"TB":"LR")}>{direction==="LR"?"Vertical":"Horizontal"}</button>
 <button className="btn small secondary" onClick={exportGraph}>Export Mermaid</button>
 <button className="btn small secondary" onClick={()=>document.fullscreenElement?document.exitFullscreen():root.current.requestFullscreen?.()}>Fullscreen</button></div>
 <small>{modules.length} indexed modules · {links.length} resolved relative imports · Select a file for AI review ({linked?"source excerpts":"symbol metadata only"})</small>
 <div className="atlasGrid"><div style={{height:"64vh",flex:"1 1 320px",minWidth:0}}>
 <ReactFlow key={direction+query+!!file} {...graph} fitView minZoom={0.025} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_,n)=>inspect(n.id)}><Background/><Controls/><MiniMap pannable zoomable/></ReactFlow></div>
 {file&&<aside className="atlasDetail flow"><button className="btn small secondary" onClick={()=>{request.current?.abort();select("")}}>Close</button><strong>{focus}</strong>
 <button className="btn small" onClick={()=>onOpenFile(focus)}>View code</button>
 {file.partial&&<small>Partial parse</small>}
 {file.functions.map(f=><button className="textLink" key={f.name+f.line} onClick={()=>onOpenFile(focus,f.line)}>{f.name} · L{f.line}</button>)}
 <small>Exports · {file.exports.join(", ")||"None detected"}</small>
 <small>Calls · {file.calls.join(", ")||"None detected"}</small>
 {Object.entries({Imports:outgoing,"Imported by":incoming}).map(([title,paths])=><div key={title}><strong>{title} ({paths.length})</strong>{paths.map(p=><div key={p}><button className="textLink" onClick={()=>inspect(p)}>{p}</button></div>)}</div>)}
 <div style={{whiteSpace:"pre-wrap"}}>{answer}</div></aside>}</div></section>
}
