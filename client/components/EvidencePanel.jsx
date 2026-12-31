"use client";
import {useState} from "react";
import {groups,evidenceBreakdown} from "../lib/evidence.mjs";
import "./evidence.css";

export default function EvidencePanel({report,onDomain}){
  const {buckets,measured,total}=evidenceBreakdown(report.checks);
  const [choice,choose]=useState(null);
  const [query,search]=useState("");
  const active=choice||groups.find(([key])=>buckets[key].length)?.[0]||"unknown";
  const domain=id=>report.categories.find(c=>c.id===id)?.title||id;
  const rows=buckets[active].filter(c=>[domain(c.category),c.title,c.recorded,...c.evidence].join(" ").toLowerCase().includes(query.toLowerCase().trim()));
  return <div className="triage">
    <div className="evidenceHeading"><h3>Check coverage</h3><span>{measured} of {total} assessed</span></div>
    <div className="evidenceBar" aria-hidden="true">{groups.slice(0,4).map(([id,,color])=>
      buckets[id].length>0&&<i key={id} style={{background:color,flex:buckets[id].length}}/>)}</div>
    <div className="triageTabs">{groups.map(([key,label,color])=>
      <button type="button" key={key} aria-pressed={active===key} style={{"--tone":color}} onClick={()=>{choose(key);search("")}}>
        <span><i/>{label}</span><b>{buckets[key].length}</b>
      </button>)}</div>
    <div className="evidenceHeading"><p>{{
      failed:"A check failed. Review its source and scope before assigning impact.",
      review:"Configuration or policy observations that need context.",
      unknown:"Missing, incomplete, stale or unavailable measurements.",
      passed:"These individual checks passed within the recorded scope.",
      info:"Context and exclusions. These do not count toward coverage."
    }[active]}</p><input type="search" aria-label="Search checks" placeholder="Filter checks…" value={query} onChange={e=>search(e.target.value)}/></div>
    <div className="evidenceRows" key={active}>
      {!rows.length&&<p role="status">{query?"No matching checks.":"No checks in this group."}</p>}
      {rows.map(c=><details key={c.id}>
        <summary><b>{c.title}</b><small>{domain(c.category)}</small><small>{c.evidenceType} · {c.status.toLowerCase().replaceAll("_"," ")}</small></summary>
        <div className="evidenceBody">
          <strong>Observed</strong><p>{c.evidence.join(" · ")||c.recorded||"No measurement recorded"}</p>
          {c.measuredAt&&<small>{new Date(c.measuredAt).toLocaleString()}</small>}
          {c.expected&&<><strong>Expected</strong><p>{c.expected}</p></>}
          {c.sourceReferences.map((r,i)=><code key={i}>{r.file}{r.line?" · L"+r.line:""}</code>)}
          {c.recommendations.length>0&&<strong>Suggested changes</strong>}
          {c.recommendations.map((r,i)=><p key={i}>{r}</p>)}
          {c.verificationSteps.length>0&&<strong>How to verify</strong>}
          {c.verificationSteps.map((r,i)=><p key={i}>{r}</p>)}
          <button type="button" className="textLink" onClick={()=>onDomain(c.category)}>View {domain(c.category)} details →</button>
        </div>
      </details>)}
    </div>
  </div>
}
