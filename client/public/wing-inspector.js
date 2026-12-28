// Install only in an authorized development build. No storage values or request bodies.
(() => {
  if (parent === window || window.__wingInspector || !document.currentScript?.src) return;
  const host = new URL(document.currentScript.src).origin;
  if (host === "null") return;
  window.__wingInspector = true;
  let port, timer, start = 0, path = location.pathname, first = true;
  const logs = [], calls = [];
  const clean = value => String(value).slice(0,400)
    .replace(/(?:authorization|cookie|password|secret|token|api[-_]?key|bearer|session)\b.*/gi,"[redacted]")
    .replace(/[?#]\S*|[\w.+-]+@[\w.-]+|[\w-]{32,}/g,"[redacted]");
  const url = raw => {
    if (!raw) return "";
    try {
      const u = new URL(raw, location.href);
      return /^https?:$/.test(u.protocol) ? u.origin + u.pathname : "";
    } catch { return ""; }
  };
  function schedule() {
    if (port && !timer) timer = setTimeout(report, 200);
  }
  function route() {
    if (path === location.pathname) return;
    path = location.pathname;
    first = false;
    start = performance.now();
    calls.length = logs.length = 0;
    schedule();
  }
  function record(list, item) {
    list.push(item);
    if (list.length > 120) list.shift();
    schedule();
  }
  for (const level of ["error","warn","log","info"]) {
    const original = console[level];
    console[level] = function(...args) {
      original.apply(this,args);
      record(logs,{level,message:clean(args.filter(a=>typeof a==="string").join(" ") || "[non-text value]")});
    };
  }
  addEventListener("error", e=>record(logs,{level:"error",message:clean(e.message || "Resource failed"),url:url(e.filename || e.target?.src || e.target?.href || ""),line:e.lineno}),true);
  addEventListener("unhandledrejection", e=>record(logs,{level:"error",message:clean(e.reason?.message || "Unhandled rejection")}));
  for (const key of ["pushState","replaceState"]) {
    const original = history[key];
    history[key] = function(...args) {
      const result = original.apply(this,args);
      route();
      return result;
    };
  }
  addEventListener("popstate",route);
  const request = (raw,method) => {
    const at = performance.now(), href = url(raw), pageStart = start;
    return (status,failed) => {
      if (pageStart !== start || !href) return;
      record(calls,{url:href,method,resourceType:"Fetch/XHR",status,failed,
        startOffsetMs:at-start,durationMs:performance.now()-at});
    };
  };
  const fetchOriginal = window.fetch;
  window.fetch = async function(input,options) {
    const done = request(input?.url || input,options?.method || input?.method || "GET");
    try { const result = await fetchOriginal.apply(this,arguments); done(result.status,false); return result; }
    catch (error) { done(0,true); throw error; }
  };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send, meta = new WeakMap();
  XMLHttpRequest.prototype.open = function(method,raw,...rest) {
    const result = open.call(this,method,raw,...rest);
    meta.set(this,[raw,method]);
    return result;
  };
  XMLHttpRequest.prototype.send = function(...args) {
    const done = request(...(meta.get(this)||[]));
    this.addEventListener("loadend",()=>done(this.status,!this.status),{once:true});
    return send.apply(this,args);
  };
  function report() {
    timer = null;
    if (!port) return;
    route();
    const nav = first && performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource").filter(r =>
      r.startTime >= start && !["fetch","xmlhttprequest"].includes(r.initiatorType));
    const rows = [...(nav ? [nav] : []),...resources.slice(-200)].map(r=>({
      url:url(r.name),resourceType:r.initiatorType || r.entryType,status:r.responseStatus,
      startOffsetMs:r.startTime-start,durationMs:r.duration,transferSize:r.transferSize || null
    }));
    const tags = Object.create(null), elements = [];
    const nodes = document.getElementsByTagName("*");
    for (let i=0;i<Math.min(nodes.length,10000);i++) {
      const el=nodes[i], tag=el.localName;
      tags[tag]=(tags[tag]||0)+1;
      if (i<200) {
        let depth=0;
        for(let p=el.parentElement;p && depth<18;p=p.parentElement) depth++;
        elements.push({tag,depth,role:el.getAttribute("role") || "",display:getComputedStyle(el).display});
      }
    }
    const links = Array.from(document.links || []).slice(0,200).map(a=>url(a.href)).filter(Boolean);
    port.postMessage({path,tags,elements,logs,links,rows:rows.concat(calls),limited:nodes.length>10000 || resources.length>200 || calls.length>=120 || logs.length>=120,
      load:nav?.loadEventEnd || null,ttfb:nav?.responseStart || null,
      worker:!!navigator.serviceWorker?.controller, online:navigator.onLine});
  }
  addEventListener("message",e=>{
    if(e.origin!==host || e.source!==parent || e.data!=="wing-inspect-v2" || !e.ports[0]) return;
    port?.close();
    port=e.ports[0];
    schedule();
  });
  new MutationObserver(schedule).observe(document,{childList:true,subtree:true});
  if(window.PerformanceObserver) new PerformanceObserver(schedule).observe({entryTypes:["resource"]});
  addEventListener("load",schedule);
  addEventListener("pageshow",schedule);
})();
