"use client";
import MetricInfo from "./MetricInfo";
import LighthouseDetail from "./LighthouseDetail";
import { api } from "../lib/api.mjs";
import { Sparkles } from "lucide-react";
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

function Comparison({audit,local,select}) {
  const google = audit.provider === "google" ? audit : null;
  const worker = google ? audit.localReport : audit;
  return <section className={styles.comparison}>
    <div className={styles.row}><h3>Lab comparison</h3>
      <div className={styles.switcher} aria-label="Report source">
        <button disabled={!google} aria-pressed={!local && !!google} onClick={()=>select(false)}>Google PageSpeed</button>
        <button disabled={!worker} aria-pressed={local || !google} onClick={()=>select(true)}>Local Lighthouse</button>
      </div>
    </div>
    {audit.providerErrors?.google && <p role="status">{audit.providerErrors.google} Showing local measurements.</p>}
    {audit.providerErrors?.local && <p role="status">{audit.providerErrors.local} Showing Google measurements.</p>}
    <div className={styles.split}>
      <div className={styles.plot}>
        <h4>Category scores · out of 100</h4>
        {categories.map(([id,label])=><div key={id}>
          <small>{label}</small>
          {[google,worker].map((report,i)=>{
            if (!report) return null;
            const n=report.categories?.[id]?.score;
            return <div key={i} className={styles.track}>
              <span>{i?"Local":"Google"}</span>
              <div><div style={{width:(n??0)+"%",background:i?"#ae93ff":"#24b69a"}}/></div>
              <b>{n??"—"}</b>
            </div>;
          })}
        </div>)}
      </div>
      <div className={styles.plot}>
        <h4>Measured page timings</h4>
        <div className={styles.pair}><small>Metric</small><small>Google</small><small>Local</small></div>
        {metrics.map(([key,label])=><div key={key} className={styles.pair}><b>{label}</b>
          {[google,worker].map((r,i)=>{
            const value = r?.metrics?.[key];
            return <span key={i}>{value==null?"—":key==="cls"?value:ms(value)}</span>;
          })}</div>)}
        <small>Runs use separate browsers and network conditions. Select a source to see its findings below.</small>
      </div>
    </div>
  </section>;
}

function Distribution({category}) {
  const rows=category.audits || [];
  if (!rows.length) return null;
  const groups = ["failed","warning","error","manual","passed","info"].map(status=>({
    status,count:rows.filter(row=>row.status===status).length
  })).filter(group=>group.count);
  return <div className={styles.plot}>
    <div style={{display:"flex",height:10,borderRadius:6,overflow:"hidden"}}>
      {groups.map(({status,count})=><div key={status} style={{flex:count,background:colors[status]||"#8293ab"}}/>)}
    </div>
    <div className={styles.row}>{groups.map(({status,count})=><span key={status}><b style={{color:colors[status]||"#8293ab"}}>●</b> {count} {status}</span>)}</div>
  </div>;
}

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
    <Distribution category={category}/>
    {!rows.length && <p>No checks match this view.</p>}
    {rows.map(row=><article key={row.id}>
      <h4><b style={{color:colors[row.status]}}>{row.status}</b> {row.title} <small>{row.displayValue}</small></h4>
      <p>{row.description}</p>
      {row.itemCount > 0 && <small>{row.itemCount} details reported · {row.items?.length || 0} samples below</small>}
      {row.items?.map((item,i)=><div className={styles.sample} key={i}>
        {Object.entries(item).map(([key,value])=><div key={key}><small>{key.replace(/([A-Z])/g," $1")}</small> {value}</div>)}
      </div>)}
      {row.docUrl && <a href={row.docUrl} target="_blank" rel="noreferrer">Read the audit guidance ↗</a>}
    </article>)}
  </section>;
}

function Review({lab,seo,security}) {
  const [answer,setAnswer] = useState("");
  const [pending,setPending] = useState(false);
  async function analyze() {
    setPending(true);
    try {
      const evidence = {
        scores:lab?.scores, lcpMs:lab?.metrics?.lcpMs, cls:lab?.metrics?.cls, tbtMs:lab?.metrics?.tbtMs,
        failed:Object.values(lab?.categories || {}).flatMap(c=>c.audits.filter(a=>a.status==="failed").slice(0,5).map(a=>a.id)),
        seo:seo?.issues?.slice(0,10).map(i=>i.id),
        headers:security?.checks?.filter(c=>!c.pass).map(c=>c.id),
      };
      const res = await api("ai/repair",{category:"Metrics",title:"Analysis review",evidence:JSON.stringify(evidence),
        prompt:"Prioritize three measured findings at most. For each give evidence, a concrete fix and a verification step. Never assume missing measurements or invent affected files."});
      setAnswer(res.output || "No review returned.");
    } catch (error) { setAnswer(error.message); }
    finally { setPending(false); }
  }
  return <section className={styles.review}>
    <div className={styles.row}><h3><Sparkles size={18}/> Next steps</h3>
      <Button disabled={pending || !(lab || seo || security)} onClick={analyze}>{pending?"Reviewing…":"AI review"}</Button>
    </div>
    <p style={{whiteSpace:"pre-wrap"}}>{answer || "Review scores and check IDs with Wing AI to prioritize fixes."}</p>
  </section>;
}

function BrowserFiles({activity}) {
  if (!activity) return null;
  const files = activity.requests || [];
  const tasks = activity.longTasks;
  return <section className={styles.panel}>
    <h3><Network size={18}/> Browser activity</h3>
    <h4>Lighthouse requests · up to 10, longest measured first</h4>
    {!files.length && <p>No request samples in this report.</p>}
    {files.slice(0,10).map((file,i)=><article key={i}>
        <h4>{ms(file.durationMs)} · {file.resourceType} · {String(file.name || file.url || "Request").split(/[?#]/)[0]}</h4>
        <p>{String(file.url || "").split(/[?#]/)[0]}</p>
        HTTP {file.status ?? "unavailable"} · {Number.isFinite(file.transferSize) ? file.transferSize.toLocaleString()+" bytes transferred" : "Transfer size unavailable"}
      </article>)}
      <h4>Main-thread tasks over 50 ms</h4>
      {tasks?.length ? <JsExecutionTimeline longTasks={tasks}/> : <p>No long tasks recorded.</p>}
  </section>;
}

export default function MetricsLab({audit,device,setDevice,disabled,busy,runAnalysis,page,seo,security,ssl}) {
  const [active,setActive] = useState("performance");
  const [localRun,setLocalRun] = useState(null);
  const local = !!audit?.localReport && localRun === audit.fetchedAt;
  const lab = audit?.runtimeError ? null : local ? audit.localReport : audit;
  const category = lab?.categories?.[active];
  const timings = metrics.slice(0,4).map(([key,name],i)=>({name,ms:lab?.metrics?.[key],fill:["#60a5fa","#a78bfa","#2ac59c","#fa9653"][i]})).filter(row=>Number.isFinite(row.ms));
  return <div className={styles.root}>
    <header className={styles.row}>
      <h1>SEO & performance</h1>
      <select aria-label="Next Lighthouse device" value={device} disabled={disabled} onChange={e=>setDevice(e.target.value)}>
        <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
      </select>
      <Button disabled={disabled} onClick={runAnalysis}><Gauge size={16}/> {busy?"Working…":"Run analysis"}</Button>
    </header>
    {audit && !audit.runtimeError && <Comparison audit={audit} local={local} select={value=>setLocalRun(value?audit.fetchedAt:null)}/>}
    <small>{lab ? [lab.provider==="google"?"Google PageSpeed":"Local Chromium","Lighthouse "+lab.engineVersion,lab.formFactor,new Date(lab.fetchedAt).toLocaleString(),lab.reusedCache?"Cached report":"Lab report"].join(" · ")
      : audit?.runtimeError ? "Lighthouse could not complete the measurement. Check browser availability and retry." : "Run analysis to compare Google PageSpeed and local Lighthouse, then inspect HTML, SEO and TLS. Public page URLs are shared with Google."}</small>
    <LighthouseDetail audit={lab}/>
    <div className={styles.cards}>
      {categories.map(([id,name,Icon])=>{
        const item = lab?.categories?.[id];
        const score = item?.score;
        const color = score == null ? "currentColor" : score>=90 ? colors.passed : score>=50 ? colors.warning : colors.failed;
        return <div key={id} style={{minWidth:0}}>
          <MetricInfo label={name}>{{performance:"Simulated loading, layout shifts and main-thread blocking.",accessibility:"Automated checks of accessible names, contrast and markup.","best-practices":"Browser quality checks, not a complete security assessment.",seo:"Lighthouse search fundamentals, not search ranking."}[id]}</MetricInfo>
          <button style={{width:"100%"}} disabled={!item} aria-pressed={id===active && !!item} onClick={()=>setActive(id)}>
          <Icon size={17}/> {name}
          <strong style={{color}}>{score ?? "—"}</strong>
          <small>{item ? item.failedCount+" failed · "+item.warningCount+" warnings" : "Not measured"}</small>
        </button></div>;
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
    {category && <Findings key={active + local + lab.fetchedAt} category={category}/>}
    <div className={styles.row}><h2><Globe size={19}/> Technical SEO and TLS</h2>
    </div>
    {page && <div className={styles.panel}>HTTP {page.status ?? "unknown"} · First byte {ms(page.ttfbMs)} · Total {ms(page.ms)} · {page.bytes ?? "Unknown"} bytes · {page.type} · Redirects {page.redirects?.length ?? "unknown"}</div>}
    <SeoEvidence page={page} seo={seo}/>
    {seo?.meta && <section className={styles.panel}>
      <h3>Search visibility</h3>
      <p>Language · {seo.meta.lang || "Missing"} / Robots meta · {seo.meta.robotsMeta || "Not specified"} / Sitemap URLs found · {seo.crawlFiles?.sitemapXml?.status === 200 ? seo.crawlFiles.sitemapXml.urlCount : "Unavailable"}</p>
      <article><h4>Viewport and social previews</h4>
        <p>Viewport · {seo.meta.viewport || "Missing"}</p>
        {Object.entries(seo.social || {}).map(([name,tags])=><div key={name}>
          <h4>{name === "og" ? "Open Graph" : "Twitter"}</h4>
          {Object.entries(tags || {}).map(([key,value])=><p key={key}>{key} · {String(value)}</p>)}
        </div>)}
      </article>
    </section>}
    {seo?.headings && <section className={styles.panel}>
      <h3>Heading structure</h3>
      {seo.headings.counts && <div className={styles.histogram}>{seo.headings.counts.map((count,i)=>
        <div key={i}><b>{count}</b><div style={{height:Math.round(76*count/Math.max(1,...seo.headings.counts))}}/><small>H{i+1}</small></div>
      )}</div>}

      <article><h4>Document outline · first {seo.headings.outline?.length} headings</h4>
        {seo.headings.outline?.map((h,i)=><p key={i} style={{paddingLeft:10*(h.level-1)}}>H{h.level} · {h.text || "(empty)"}</p>)}
      </article>
      {seo.headings.hierarchyIssues?.slice(0,10).map((issue,i)=><p key={i}>{issue}</p>)}
    </section>}
    <section className={styles.panel}>
      <h3><Lock size={17}/> Connection and response headers</h3>
      <p>{ssl?.applicable===false ? "TLS does not apply to HTTP" : typeof ssl?.valid==="boolean" ? (ssl.valid?"Valid certificate":"Certificate check failed") : "Certificate not measured"} · {ssl?.protocol || "Protocol unavailable"}</p>
      {security?.checks?.map(check=><article key={check.id}><h4><b style={{color:check.pass?colors.passed:colors.warning}}>{check.pass?"Pass":"Review"}</b> {check.label}</h4><p>{check.detail}</p></article>)}
    </section>
    <BrowserFiles activity={lab?.activity}/>
    <Review key={String(local)+(lab?.fetchedAt || page?.observedAt)} lab={lab} seo={seo} security={security}/>
  </div>;
}
