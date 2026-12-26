"use client";
import LighthouseDetail from "./LighthouseDetail";
import { useState } from "react";
import { Gauge, Accessibility, ShieldCheck, Search, Network, Timer, Globe, Lock } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "./ui/button";
import { SeoEvidence } from "./AuditDashboard";
import { JsExecutionTimeline } from "./charts/ChartsSuite";
import styles from "./MetricsLab.module.css";

const categories = [
  ["performance","Performance",Gauge], ["accessibility","Accessibility",Accessibility],
  ["best-practices","Best practices",ShieldCheck], ["seo","SEO",Search]
];
const metrics = [
  ["fcpMs","FCP","First visible text or image"],
  ["lcpMs","LCP","Largest visible content rendered"],
  ["speedIndexMs","Speed index","How quickly visible content fills in"],
  ["tbtMs","TBT","Blocking time on the main thread"],
  ["cls","CLS","Unexpected layout movement, unitless"]
];
const colors = {failed:"#fa716b",warning:"#eeab36",passed:"#28b88a",manual:"#8a9df8",error:"#fa716b"};
const ms = n => Number.isFinite(n) ? n.toLocaleString() + " ms" : "Unavailable";

function Findings({category}) {
  const [filter,setFilter] = useState("all");
  const [query,setQuery] = useState("");
  const order = ["error","failed","warning","manual","info","passed"];
  const rows = (category.audits || []).filter(row =>
    (filter === "all" || row.status === filter) &&
    [row.id,row.title,row.description].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status));
  return <section className={styles.panel}>
    <div className={styles.row}>
      <h3>{category.label} · {rows.length} checks</h3>
      <input type="search" placeholder="Search checks" aria-label="Search checks" value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label="Filter checks" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">All results</option>
        {order.map(status=><option key={status}>{status}</option>)}
      </select>
    </div>
    {!rows.length && <p>No checks match this view.</p>}
    {rows.map(row=><details key={row.id}>
      <summary><b style={{color:colors[row.status]}}>{row.status}</b> {row.title} <small>{row.displayValue}</small></summary>
      <p>{row.description}</p>
      {row.itemCount > 0 && <small>{row.itemCount} details reported · {row.items?.length || 0} samples below</small>}
      {row.items?.map((item,i)=><div className={styles.sample} key={i}>
        {Object.entries(item).map(([key,value])=><div key={key}><small>{key.replace(/([A-Z])/g," $1")}</small> {value}</div>)}
      </div>)}
      {row.docUrl && <a href={row.docUrl} target="_blank" rel="noreferrer">Read the audit guidance ↗</a>}
    </details>)}
  </section>;
}

function BrowserFiles({deep,disabled,capture}) {
  const files = (deep?.network || []).filter(r=>Number.isFinite(r.durationMs)).sort((a,b)=>b.durationMs-a.durationMs);
  const tasks = deep?.performance?.longTasks;
  return <section className={styles.panel}>
    <div className={styles.row}><h3><Network size={18}/> Browser activity</h3>
      <Button disabled={disabled} onClick={capture}>Capture page</Button></div>
    <p>{deep ? "Captured " + new Date(deep.observedAt).toLocaleString() : "Capture a page to measure requests and main-thread work."} This browser session runs separately from Lighthouse.</p>
    {deep && <>
      <h4>Slowest requests · up to 10 across retained captures</h4>
      {!files.length && <p>No request durations recorded.</p>}
      {files.slice(0,10).map((file,i)=><details key={i}>
        <summary>{ms(file.durationMs)} · {file.resourceType} · {String(file.name || file.url || "Request").split(/[?#]/)[0]}</summary>
        <p>{String(file.url || "").split(/[?#]/)[0]}</p>
        HTTP {file.status ?? "unavailable"} · {Number.isFinite(file.transferSize) ? file.transferSize.toLocaleString()+" bytes transferred" : "Transfer size unavailable"}
      </details>)}
      <h4>Main-thread tasks over 50 ms</h4>
      {tasks?.length ? <JsExecutionTimeline longTasks={tasks}/> : <p>No long tasks recorded.</p>}
    </>}
  </section>;
}

export default function MetricsLab({audit,device,setDevice,disabled,runLab,runHttp,deep,capture,page,seo,security,ssl}) {
  const [active,setActive] = useState("performance");
  const lab = audit?.runtimeError ? null : audit;
  const category = lab?.categories?.[active];
  const timings = metrics.slice(0,4).map(([key,name],i)=>({name,ms:lab?.metrics?.[key],fill:["#60a5fa","#a78bfa","#2ac59c","#fa9653"][i]})).filter(row=>Number.isFinite(row.ms));
  return <div className={styles.root}>
    <header className={styles.row}>
      <h1>Metrics</h1>
      <select aria-label="Next Lighthouse device" value={device} disabled={disabled} onChange={e=>setDevice(e.target.value)}>
        <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
      </select>
      <Button disabled={disabled} onClick={()=>runLab(false)}>Run Lighthouse</Button>
      {lab && <Button variant="outline" disabled={disabled} onClick={()=>runLab(true)}>Run fresh</Button>}
    </header>
    <small>{lab ? ["Lighthouse "+lab.engineVersion,lab.formFactor,new Date(lab.fetchedAt).toLocaleString(),lab.reusedCache?"Cached report":"Lab report"].join(" · ")
      : audit?.runtimeError ? "Lighthouse could not complete the measurement. Check browser availability and retry." : "Run Lighthouse to measure this page in Chromium. Recent results may be reused."}</small>
    <section className={styles.panel}><LighthouseDetail key={audit?.fetchedAt} audit={audit}/></section>
    <div className={styles.cards}>
      {categories.map(([id,name,Icon])=>{
        const item = lab?.categories?.[id];
        const score = item?.score;
        const color = score == null ? "currentColor" : score>=90 ? colors.passed : score>=50 ? colors.warning : colors.failed;
        return <button key={id} disabled={!item} aria-pressed={id===active && !!item} onClick={()=>setActive(id)}>
          <Icon size={17}/> {name}
          <strong style={{color}}>{score ?? "—"}</strong>
          <small>{item ? item.failedCount+" failed · "+item.warningCount+" warnings" : "Not measured"}</small>
        </button>;
      })}
    </div>
    {lab && <section className={styles.panel}>
      <h3><Timer size={18}/> Lab measurements</h3>
      <div className={styles.split}>
        <div>{metrics.map(([key,label,help])=><div key={key} className={styles.metric}>
          <span>{label}<small>{help}</small></span><b>{key==="cls" ? lab.metrics?.cls ?? "Unavailable" : ms(lab.metrics?.[key])}</b>
        </div>)}</div>
        {timings.length>0 && <div data-slot="chart" style={{minWidth:0,height:245}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={timings} layout="vertical" margin={{right:24}}>
              <XAxis type="number" unit=" ms" fontSize={11}/><YAxis type="category" dataKey="name" width={82} fontSize={12}/>
              <Tooltip formatter={value=>[ms(value),"Duration"]} contentStyle={{color:"#222"}}/>
              <Bar dataKey="ms" radius={[0,5,5,0]} barSize={21} isAnimationActive={false}/>
            </BarChart>
          </ResponsiveContainer>
        </div>}
      </div>
      <small>INP requires interaction data. This navigation audit does not measure it.</small>
    </section>}
    {category && <Findings key={active} category={category}/>}
    <div className={styles.row}><h2><Globe size={19}/> Technical SEO and TLS</h2>
      <Button disabled={disabled} variant="outline" onClick={runHttp}>Check HTTP, SEO and TLS</Button></div>
    {page && <div className={styles.panel}>HTTP {page.status ?? "unknown"} · First byte {ms(page.ttfbMs)} · Total {ms(page.ms)} · {page.bytes ?? "Unknown"} bytes · {page.type} · Redirects {page.redirects?.length ?? "unknown"}</div>}
    <SeoEvidence page={page} seo={seo}/>
    {seo?.meta && <section className={styles.panel}>
      <h3>Search visibility</h3>
      <p>Language · {seo.meta.lang || "Missing"} / Robots meta · {seo.meta.robotsMeta || "Not specified"} / Sitemap URLs found · {seo.crawlFiles?.sitemapXml?.status === 200 ? seo.crawlFiles.sitemapXml.urlCount : "Unavailable"}</p>
      <details><summary>Viewport and social previews</summary>
        <p>Viewport · {seo.meta.viewport || "Missing"}</p>
        {Object.entries(seo.social || {}).map(([name,tags])=><div key={name}>
          <h4>{name === "og" ? "Open Graph" : "Twitter"}</h4>
          {Object.entries(tags || {}).map(([key,value])=><p key={key}>{key} · {String(value)}</p>)}
        </div>)}
      </details>
    </section>}
    {seo?.headings && <section className={styles.panel}>
      <h3>Heading structure</h3>
      <p>{seo.headings.counts?.map((n,i)=>"H"+(i+1)+" · "+n).join("   /   ") || "Run a new SEO check for full counts."}</p>
      <details><summary>Document outline · first {seo.headings.outline?.length} headings</summary>
        {seo.headings.outline?.map((h,i)=><p key={i} style={{paddingLeft:10*(h.level-1)}}>H{h.level} · {h.text || "(empty)"}</p>)}
      </details>
      {seo.headings.hierarchyIssues?.slice(0,10).map((issue,i)=><p key={i}>{issue}</p>)}
    </section>}
    <section className={styles.panel}>
      <h3><Lock size={17}/> Connection and response headers</h3>
      <p>{ssl?.applicable===false ? "TLS does not apply to HTTP" : typeof ssl?.valid==="boolean" ? (ssl.valid?"Valid certificate":"Certificate check failed") : "Certificate not measured"} · {ssl?.protocol || "Protocol unavailable"}</p>
      {security?.checks?.map(check=><details key={check.id}><summary><b style={{color:check.pass?colors.passed:colors.warning}}>{check.pass?"Pass":"Review"}</b> {check.label}</summary><p>{check.detail}</p></details>)}
    </section>
    <BrowserFiles deep={deep} disabled={disabled} capture={capture}/>
  </div>;
}
