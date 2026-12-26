"use client";
import MetricInfo from "./MetricInfo";
import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Circle, ArrowUpRight, Gauge, Code2, ShieldCheck, Clock3, Database, Globe, SearchCheck, Lock, Activity, TerminalSquare, Accessibility } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceDot, BarChart, Bar, CartesianGrid } from "recharts";
import {
  EditorialStatStrip,
  MiniAreaSparkline,
  MiniUptimeStrip,
  MiniHistogram,
  MiniDotMatrix,
  HalfGaugeTicks,
} from "./DashboardBento";

const finite = v => typeof v === "number" && Number.isFinite(v);
const fmt = v => finite(v) ? Math.round(v).toLocaleString() : "Not measured";
const date = v => new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric"});
const sourceName = s => s === "http-audit" ? "HTTP audit" : s === "availability-check" ? "Availability check" : s || "Observed sample";

export function TechnologyInventory({page,code}) {
  const packages = code?.packages || [];
  const signals = page?.technologies || [];
  return <section className="auditPanel technologyPanel">
    <div className="auditPanelHead"><div><h3>Technology inventory</h3><p>Public response signals and repository declarations are separate.</p></div><Code2 size={20}/></div>
    <div className="techColumns">
      <div><h4>Detected from URL <span>{signals.length}</span></h4>
        {signals.length ? signals.map((t,i)=><div className="techItem" key={i}><strong>{t.name}</strong><small>{t.evidence}</small></div>) : <p className="auditEmpty">No conclusive technology signals yet. Private backend dependencies cannot be inferred from a URL.</p>}
      </div>
      <div><h4>Repository packages <span>{packages.length}</span></h4>
        {packages.length ? <div className="techScroll">{packages.map((p,i)=><div className="techItem" key={p.file+":"+p.name+":"+i}><strong>{p.name} <small>{p.version}</small></strong><small>{p.optional ? "Optional · " : p.dev ? "Development · " : ""}{p.file}</small></div>)}</div> : <p className="auditEmpty">Connect a repository or import a folder in Source &amp; Mindmap.</p>}
      </div>
    </div>
  </section>;
}

export function AuditMetrics({ page, seo, ssl, deep, lhAudit, monitors = [], checkStates, stats = [], onSelect, onAudit, busy, hasUrl }) {
  const samples = useMemo(() => monitors.filter(x=>["http-audit","availability-check"].includes(x.source)&&Number.isFinite(new Date(x.created).getTime())).slice().sort((a,b)=>new Date(a.created)-new Date(b.created)),[monitors]);
  const latency = samples.filter(x=>finite(x.ttfbMs)).map(x=>({ name: date(x.created), value:x.ttfbMs, at: new Date(x.created).toLocaleString(), source:sourceName(x.source) }));
  const [range,setRange] = useState(100);
  const shown = latency.slice(Math.max(0,Math.floor(latency.length*(1-range/100))));
  const recent = shown.at(-1);
  const before = shown.at(-2);
  const delta = recent && before ? recent.value-before.value : null;
  const months = useMemo(()=>{
    const map=new Map();
    for (const s of samples) {
      const d=new Date(s.created); const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
      const row=map.get(key)||{name:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"}), checks:0, successful:0};
      row.checks++; if(s.available===true)row.successful++; map.set(key,row);
    }
    return [...map.values()];
  },[samples]);
  const checks = (checkStates || [
    {id:"http",label:"HTTP & HTML",state:page?"measured":"pending"},
    {id:"seo",label:"Technical SEO",state:seo?"measured":"pending"},
    {id:"tls",label:"TLS certificate",state:ssl?.applicable===false?"not-applicable":ssl?.error?"failed":ssl?"measured":"pending"},
    {id:"browser",label:"Browser evidence",state:deep?"measured":"optional"},
    {id:"lighthouse",label:"Lab performance",state:lhAudit&&!lhAudit.runtimeError?"measured":"optional"},
  ]).map(check => {
    if (check.state === "optional" && check.id === "lighthouse" && lhAudit && !lhAudit.runtimeError) return {...check,state:"measured"};
    if (check.state === "optional" && check.id === "browser" && deep) return {...check,state:deep.accessibility?.available?"measured":"failed"};
    return check;
  });
  const eligible=checks.filter(x=>!["optional","not-applicable"].includes(x.state));
  const completed=eligible.filter(x=>x.state==="measured").length;
  const coverage=eligible.length ? Math.round(completed/eligible.length*100):null;
  const upSamples = samples.filter(s => typeof s.available === "boolean");
  const availPct = upSamples.length ? Math.round((upSamples.filter(s => s.available).length / upSamples.length) * 1000) / 10 : null;
  const uptimeTicks = Array.from({ length: 28 }, (_, i) => {
    const idx = upSamples.length - 28 + i;
    if (idx < 0 || !upSamples[idx]) return "idle";
    return upSamples[idx].available ? "up" : "down";
  });
  const ttfbHist = samples.filter(x => finite(x.ttfbMs)).map(x => x.ttfbMs);
  const kpiMeta = {
    "HTTP status": { tint: "blue", icon: Globe },
    "Technical SEO": { tint: "violet", icon: SearchCheck },
    "Server TTFB": { tint: "amber", icon: Clock3 },
    "HTTP total": { tint: "copper", icon: Activity },
    "TLS certificate": { tint: "green", icon: Lock },
    "Observed requests": { tint: "blue", icon: Database },
    "Console errors": { tint: "red", icon: TerminalSquare },
    "Accessibility issues": { tint: "violet", icon: Accessibility },
  };
  return <div className="auditVisuals">
    <div className="auditTop">
      <div><div className="auditEyebrow"><span className="auditDot"/> ANALYSIS WORKSPACE</div><h2>Website health</h2><p>Real HTTP and source evidence. Browser metrics are optional.</p></div>
      <button className="btn" disabled={busy||!hasUrl} onClick={onAudit}><Gauge size={16}/>{busy?"Analyzing…":"Run website analysis"}</button>
    </div>
    <EditorialStatStrip
      items={[
        {
          id: "avail",
          value: availPct != null ? availPct.toFixed(1) : "—",
          unit: availPct != null ? "%" : "",
          title: "Observed availability",
          subtitle: upSamples.length ? `${upSamples.length} saved check(s)` : "Not measured yet",
          chart: <MiniUptimeStrip ticks={uptimeTicks} />,
        },
        {
          id: "seo-strip",
          value: seo?.score != null ? String(seo.score) : "—",
          unit: seo?.score != null ? "/100" : "",
          title: "Technical SEO score",
          subtitle: seo ? "Cheerio HTML checklist" : "Run analysis to score",
          onClick: () => onSelect("performance"),
          chart: <MiniDotMatrix filled={seo?.score != null ? Math.round((seo.score / 100) * 24) : 0} total={24} />,
        },
        {
          id: "ttfb-strip",
          value: recent ? fmt(recent.value) : finite(page?.ttfbMs) ? fmt(page.ttfbMs) : "—",
          unit: recent || finite(page?.ttfbMs) ? "ms" : "",
          title: "Server TTFB",
          subtitle: delta !== null ? `${delta > 0 ? "+" : ""}${Math.round(delta)} ms vs previous` : "Time to first byte",
          onClick: () => onSelect("performance"),
          chart: <MiniAreaSparkline values={latency.slice(-14).map(d => d.value)} accent="#f97316" />,
        },
        {
          id: "dist-strip",
          value: samples.length ? String(samples.length) : "—",
          unit: samples.length ? "chk" : "",
          title: "Response distribution",
          subtitle: ttfbHist.length ? `${Math.min(...ttfbHist)}–${Math.max(...ttfbHist)} ms range` : "Awaiting samples",
          chart: <MiniHistogram values={ttfbHist} />,
        },
      ]}
    />
    <div className="auditKpis">
      {stats.map(s=>{
        const meta = kpiMeta[s.title] || { tint: "blue", icon: Activity };
        const Icon = meta.icon;
        const tint = s.tone === "bad" ? "red" : s.tone === "good" ? "green" : meta.tint;
        return <div className={`tbCard tint-${tint} auditKpiBento`} key={s.title}>
        <div className="tbCardTop">
          <Icon size={18} className="tbIcon" />
          <MetricInfo label={s.title}>{{"HTTP status":"The response code returned by the site.","Technical SEO":"HTML and crawlability checklist. Separate from the Lighthouse SEO score.","Server TTFB":"Time before the server starts responding.","HTTP total":"Includes downloading the HTML, not rendering.","TLS certificate":"Certificate validity and expiry.","Observed requests":"Includes captured or imported requests, not source declarations.","Console errors":"Errors from the captured session or imported logs.","Accessibility issues":"Automatic axe checks do not cover all accessibility requirements."}[s.title]||s.sub}</MetricInfo>
        </div>
        <button type="button" aria-label={"Open "+s.title} className="auditKpiTrigger" onClick={()=>onSelect(s.target)}>
          <span className="tbMetric">{s.val}{s.unit&&<small>{s.unit}</small>}</span>
          <ArrowUpRight size={14} className="dim"/>
        </button>
        <div className="tbLabel" style={{fontSize:12.5}}>{s.title}</div>
        <span className="auditKpiMeta">{s.tone==="good"?<CheckCircle2 size={13}/>:s.tone==="warn"||s.tone==="bad"?<CircleAlert size={13}/>:<Circle size={13}/>} {s.sub}</span>
      </div>;})}
    </div>
    <div className="auditDashboardGrid">
      <section className="auditPanel auditTrend">
        <div className="auditPanelHead"><div><h3>Server response trend</h3><p>Measured TTFB from saved HTTP observations</p></div><Clock3 size={19}/></div>
        <div className="auditMetricLine"><strong>{recent?fmt(recent.value)+" ms":finite(page?.ttfbMs)?fmt(page.ttfbMs)+" ms":"Not measured"}</strong>{delta!==null&&<span className={delta<=0?"green":"orange"}>{delta>0?"+":""}{Math.round(delta)} ms vs previous</span>}</div>
        {shown.length>0?<div className="auditGraph"><ResponsiveContainer width="100%" height="100%"><LineChart data={shown} margin={{left:0,right:18,top:14,bottom:0}}><CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 5"/><XAxis dataKey="name" tick={{fontSize:10,fill:"var(--dim)"}}/><YAxis unit="ms" tick={{fontSize:10,fill:"var(--dim)"}} width={58}/><Tooltip contentStyle={{background:"var(--tile)",border:"1px solid var(--line)"}} formatter={v=>[v+" ms","TTFB"]} labelFormatter={(_,payload)=>payload?.[0]?.payload?.at||""}/><Line type="linear" dataKey="value" stroke="#f08c5e" strokeWidth={2.8} dot={shown.length<10} connectNulls={false}/><ReferenceDot x={recent?.name} y={recent?.value} r={5} fill="#f08c5e" stroke="white"/></LineChart></ResponsiveContainer></div>:<p className="auditEmpty">Run analysis to record a real response time. History appears after saved observations.</p>}
        {latency.length>1&&<label className="auditRange">History window <input type="range" min="10" max="100" step="10" value={range} onChange={e=>setRange(Number(e.target.value))} aria-label="History window"/><span>{shown.length} observations</span></label>}
      </section>
      <section className="auditPanel auditCoverage">
        <div className="auditPanelHead"><div><h3>Analysis coverage</h3><p>Completed applicable checks, not a security score</p></div><ShieldCheck size={19}/></div>
        <HalfGaugeTicks percent={coverage} label="Analysis coverage" sublabel={`${completed}/${eligible.length} measured`} warnColor="#52525b" />
        <div className="auditLedger">{checks.map(c=><div key={c.id}><span>{c.state==="measured"?<CheckCircle2 size={16} className="green"/>:c.state==="failed"?<CircleAlert size={16} className="orange"/>:<Circle size={16} className="dim"/>}{c.label}</span><small>{c.state==="measured"?"Measured":c.state==="optional"?"Optional":c.state==="not-applicable"?"N/A":c.state==="failed"?"Unavailable":"Not run"}</small></div>)}</div>
      </section>
      <section className="auditPanel auditActivity">
        <div className="auditPanelHead"><div><h3>Recorded check activity</h3><p>Saved HTTP audit and availability checks by month</p></div><Database size={19}/></div>
        <div className="auditActivityNumbers"><div><strong>{samples.length}</strong><small>Saved checks</small></div><div><strong>{samples.filter(s=>s.available===true).length}</strong><small>Successful</small></div><div><strong>{samples.filter(s=>s.available===false).length}</strong><small>Unsuccessful</small></div></div>
        {months.length?<div className="auditGraph auditGraphSmall"><ResponsiveContainer width="100%" height="100%"><BarChart data={months}><XAxis dataKey="name" tick={{fontSize:10,fill:"var(--dim)"}}/><YAxis allowDecimals={false} width={32} tick={{fontSize:10,fill:"var(--dim)"}}/><Tooltip contentStyle={{background:"var(--tile)",border:"1px solid var(--line)"}}/><Bar dataKey="checks" name="Recorded checks" fill="#f08c5e" radius={[4,4,0,0]}/><Bar dataKey="successful" name="Successful" fill="#34d399" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div>:<p className="auditEmpty">No saved checks yet. Run an analysis or availability check on a saved project.</p>}
      </section>
    </div>
  </div>;
}

export function SeoEvidence({seo,page}) {
  return <section className="auditPanel">
    <div className="auditPanelHead"><div><h3>Technical SEO & HTML</h3><p>Cheerio and Parse5 · server-rendered HTML, not Google indexing status</p></div><Code2 size={19}/></div>
    {seo||page?.html?<><div className="seoEvidenceGrid">
      {[["Title",seo?.meta?.title||page?.html?.title],["Meta description",seo?.meta?.description||page?.html?.descriptionText],["Canonical",seo?.meta?.canonical||page?.html?.canonical],["H1 headings",seo?.headings?.h1Count??page?.html?.h1],["Missing alt",seo?.images?.missingAltCount??page?.html?.missingAlt],["Internal links",seo?.links?.internalCount],["robots.txt",seo?.crawlFiles?.robotsTxt?.status || undefined],["sitemap.xml",seo?.crawlFiles?.sitemapXml?.status || undefined],["Sampled broken links",seo?.links?.sampledBroken?.length]].map(([name,value])=><div key={name}><small>{name}</small><strong>{value===null||value===undefined||value===""?"Not found / measured":String(value)}</strong></div>)}</div>
    {seo?.issues?.length>0&&<div className="auditLedger">{seo.issues.map(issue=><article key={issue.id}>
      <strong><CircleAlert size={15} className="orange"/> {issue.title} · {issue.severity}</strong>
      <p>{issue.evidence}</p><p>{issue.explanation}</p>
      {issue.fix && <p><strong>Suggested fix</strong> {issue.fix}</p>}
    </article>)}</div>}</>:<p className="auditEmpty">Run analysis to inspect actual HTML and crawl files.</p>}
  </section>;
}
