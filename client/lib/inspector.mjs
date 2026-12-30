import { sameProjectOrigin, buildProjectKnowledge, evidenceKey } from "./project-knowledge.mjs";
import { buildCentralFindings } from "./findings.mjs";

export function projectPage(root, value) {
  if (!sameProjectOrigin(root,value)) return "";
  const u = new URL(value,root);
  return u.search || u.hash || u.href.length > 2048 ? "" : u.href;
}
const clean = v => typeof v === "string" ? v.slice(0,400).replace(/[?#]\S*|[\w.+-]+@[\w.-]+|[\w-]{32,}/g,"[redacted]").replace(/(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|session)\b.*/gi,"[redacted]") : "";
const link = raw => {
  try { const u = new URL(raw); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? (u.origin+u.pathname).slice(0,800) : ""; } catch { return ""; }
};
const number = v => Number.isFinite(v) && v>=0 && v<1e12 ? Math.round(v) : null;
const tag = t => typeof t==="string" && /^[a-z][a-z0-9-]{0,60}$/i.test(t);
export function readInspector(root, data) {
  if (typeof data?.path !== "string" || !data.path.startsWith("/")) return null;
  const url = projectPage(root,new URL(root).origin + data.path);
  if (!url || !Array.isArray(data.rows) || !Array.isArray(data.logs) || !Array.isArray(data.elements)) return null;
  const network = data.rows.slice(-321).filter(r=>link(r?.url)).map(r=>({
    url:link(r.url), method:typeof r.method==="string" && /^[a-z]{2,12}$/i.test(r.method)?r.method.toUpperCase():undefined,
    status:Number.isInteger(r.status)&&r.status>=100&&r.status<600?r.status:null,
    failed:r.failed===true, resourceType:clean(r.resourceType).slice(0,28), durationMs:number(r.durationMs),
    startOffsetMs:number(r.startOffsetMs),transferSize:number(r.transferSize),evidenceSource:"Inspector"
  }));
  const events = data.logs.slice(-120).filter(e=>["error","warn","log","info"].includes(e?.level)).map(e=>({
    level:e.level,kind:e.level,message:clean(e.message),url:link(e.url),line:number(e.line),source:"Inspector"
  }));
  const links=Array.isArray(data.links)?data.links.slice(0,200).map(v=>projectPage(root,v)).filter(Boolean):[];
  return {url,network,events,links,at:Date.now(),limited:!!data.limited,
    tags:Object.fromEntries(Object.entries(data.tags || {}).filter(([k,v])=>tag(k)&&Number.isInteger(v)&&v>0&&v<=10000).slice(0,200)),
    elements:data.elements.slice(0,200).filter(el=>tag(el?.tag)).map(el=>({tag:el.tag,role:clean(el.role).slice(0,40),display:clean(el.display).slice(0,30),depth:Math.min(18,number(el.depth)||0)})),
    load:number(data.load),ttfb:number(data.ttfb),worker:data.worker===true,online:data.online===true};
}

export function reviewPage(project,code,url,doc,live,rows,paths) {
  const events=live?.events || [];
  const page=doc ? {url,status:doc.status,ms:doc.ms,observedAt:doc.at} : null;
  const deep=live ? {url,mode:live.snapshot?"Browser CDP":"Inspector",console:events,network:rows,partial:true,observedAt:live.at} : null;
  const input={project:{...project,url},page,deep,code,network:rows,events};
  const findings=buildCentralFindings(input);
  const knowledge=buildProjectKnowledge({...input,findings});
  knowledge.content={url,paths:paths.slice(0,16),tags:live?.tags || doc?.tagCounts,
    words:doc?.wordCount,fonts:doc?.fonts?.length,images:doc?.images?.length,loadMs:live?.load,
    source:live?.snapshot?"Browser CDP":live?"Inspector":rows[0]?.evidenceSource || "Unmeasured",policy:doc?.policy, sample:rows.slice(0,6).map(r=>[r.resourceType,r.status,r.durationMs])};
  knowledge.revision=evidenceKey({...knowledge, browser:knowledge.browser && {...knowledge.browser,at:null}});
  return {findings,knowledge};
}

// Only for final URLs observed by the server. Never widen the live message origin.
export function observedPage(root, finalUrl) {
  if (projectPage(root, finalUrl)) return projectPage(root, finalUrl);
  try {
    const a = new URL(root), b = new URL(finalUrl);
    if (a.protocol !== "https:" || b.protocol !== a.protocol || a.port !== b.port) return "";
    if (a.hostname !== "www."+b.hostname && b.hostname !== "www."+a.hostname) return "";
    return projectPage(b.origin, finalUrl);
  } catch { return ""; }
}

export function browserSnapshot(root, result) {
  const url = observedPage(root, result.finalUrl || result.url);
  if (!url) throw Error("The browser left the connected origin. Connect the final page first.");
  const tags = Object.create(null), elements = [];
  function visit(node, depth) {
    if (!node || depth > 12 || elements.length >= 200) return;
    tags[node.tag] = (tags[node.tag] || 0) + 1;
    elements.push({tag:node.tag,role:node.attrs?.role,display:node.computed?.display,depth});
    for (const child of node.children || []) visit(child, depth + 1);
  }
  visit(result.dom?.tree, 0);
  for (const el of result.elements || []) visit({tag:el.tag,attrs:{role:el.role},computed:{display:el.display}},el.depth);
  const data = readInspector(url, {
    path:new URL(url).pathname, rows:result.network || [], logs:result.console || [],
    elements, tags, limited:result.partial || result.dropped || result.dom?.truncated,
    load:result.performance?.loadEventMs, ttfb:result.performance?.ttfbMs
  });
  if (!data) throw Error("No browser data returned.");
  return {...data, snapshot:true, light:result.light, image:result.preview?.dataUrl,
    caches:result.cacheCount,
    network:data.network.map(row => ({...row,evidenceSource:"Browser CDP"}))};
}
