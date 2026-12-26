"use client";
import { useState } from "react";
import { Button } from "./ui/button";

function ChromeRun({report}) {
  const audits = report.audits;
  const pictures = [...(Array.isArray(audits["screenshot-thumbnails"]?.details?.items)
    ? audits["screenshot-thumbnails"].details.items.slice(0,16) : []), audits["final-screenshot"]?.details];
  return <>
    <h3>Imported Chrome run</h3>
    <p>{String(report.finalDisplayedUrl || report.finalUrl || "").split(/[?#]/)[0]} · {String(report.fetchTime || "")} · Lighthouse {report.lighthouseVersion}</p>
    {Array.isArray(report.runWarnings) && report.runWarnings.map((w,i)=><p key={i}>{String(w)}</p>)}
    <div style={{display:"flex",overflowX:"auto",gap:8}}>
      {pictures.map((p,i)=>typeof p?.data==="string" && /^data:image\/(jpeg|png|webp);base64,/.test(p.data) ?
        <figure key={i} style={{margin:0}}><img alt="Page capture" height="100" src={p.data}/>
          <figcaption>{i===pictures.length-1?"Final screenshot":String(p.timing)+" ms"}</figcaption></figure> : null)}
    </div>
    {Object.entries(report.categories).map(([key,cat])=>{
      if (!Array.isArray(cat?.auditRefs)) return null;
      return <details key={key}>
        <summary>{String(cat.title || key)} · {Number.isFinite(cat.score)?Math.round(cat.score*100):"Unscored"}</summary>
        {cat.auditRefs.map((ref,i)=>{
          const row=audits[ref?.id];
          if (!row) return null;
          return <details key={i}>
            <summary>{String(report.categoryGroups?.[ref.group]?.title || ref.group || row.scoreDisplayMode || "")} · {String(row.title || ref.id)} · {String(row.displayValue || "")} {Number.isFinite(row.score) ? Math.round(row.score*100)+"/100" : String(row.scoreDisplayMode || "")}</summary>
            <p>{String(row.description || "")}</p>
            {row.details && !["screenshot","filmstrip","full-page-screenshot"].includes(row.details.type) &&
              <pre style={{whiteSpace:"pre-wrap",maxHeight:320,overflow:"auto"}}>{JSON.stringify(row.details,null,2).slice(0,16000)}</pre>}
          </details>;
        })}
      </details>;
    })}
  </>;
}

export default function LighthouseDetail({audit}) {
  const [open,setOpen]=useState(false);
  const [local,setLocal]=useState(null);
  const [error,setError]=useState("");
  async function importRun(event) {
    const file=event.target.files?.[0];
    if (!file) return;
    event.target.value="";
    setLocal(null);
    setError("");
    try {
      if (file.size>12*1024*1024) throw Error();
      const report=JSON.parse(await file.text());
      if (typeof report?.lighthouseVersion!=="string" || !report.audits || !report.categories) throw Error();
      setLocal(report);
    } catch {
      setError("Choose a Lighthouse JSON export up to 12 MB.");
    }
  }
  return <>
    {audit?.runWarnings?.map((warning,i)=><p key={i} role="status">{warning}</p>)}
    {audit && <small>{[audit.browser,audit.throttling && audit.throttling+" throttling",audit.capturedAt].filter(Boolean).join(" · ")}</small>}
    {audit?.reportId ? <>
      <div><Button aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Close":"Open"} full Lighthouse report</Button></div>
      <small>Available for up to five minutes on this worker. Includes page images and request URLs when captured.</small>
      {open && <iframe title="Lighthouse audit report" sandbox="allow-scripts" referrerPolicy="no-referrer"
        src={"/api/audit/report/"+encodeURIComponent(audit.reportId)}
        style={{width:"100%",height:"78vh",border:0,borderRadius:12,background:"white"}}/>}
    </> : audit && <p>Only the summary is available. Full reports require a new run and must fit the 3 MB limit.</p>}
    <details>
      <summary>Compare a Chrome Lighthouse JSON export</summary>
      <p>This file stays in your browser. The WingOS results below remain separate.</p>
      <input type="file" aria-label="Import Lighthouse JSON" accept=".json,application/json" onChange={importRun}/>
      {error && <p role="alert">{error}</p>}
      {local && <><Button onClick={()=>setLocal(null)}>Clear import</Button><ChromeRun report={local}/></>}
    </details>
  </>;
}
