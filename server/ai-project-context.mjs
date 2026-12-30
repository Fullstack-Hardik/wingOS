// Client telemetry is untrusted. Only bounded structured evidence and explicitly requested
// source excerpts are forwarded. No raw requests, headers, cookies, bodies or full files.
const text = value => String(value ?? "").slice(0, 500)
  .replace(/([?&][^\s#]*)|#[^\s]*/g, "")
  .replace(/\b(?:authorization|cookie|password|secret|token|api[-_]?key|bearer)\b\s*[:=]?[^\n,;]*/gi, "[redacted]")
  .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
  .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[redacted]");
const plain = (v, depth = 0) => {
  if (depth > 5 || v == null) return null;
  if (typeof v === "string") return text(v);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.slice(0, 20).map(x => plain(x, depth + 1));
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !/^(?:__proto__|constructor|prototype|headers|body|password|cookie|authorization|token|secret|apiKey|credential|dataUrl|content)$/i.test(k)).slice(0,30).map(([k,x]) => [k,plain(x,depth+1)]));
  return null;
};

export function boundedKnowledge(value) {
  if (!value || typeof value !== "object") return null;
  const fields = ["audit","security","threadGoals","revision","http","browser","network","console","seo","tls","lighthouse","latestMonitor","content","source","findings","api"];
  const obj = Object.fromEntries(fields.filter(k => k in value).map(k => [k,plain(value[k])]));
  if (JSON.stringify(obj.audit || {}).length > 8500) {
    delete obj.audit.examples;
    if (JSON.stringify(obj.audit).length > 8500) {
      obj.audit = { focus: text(obj.audit?.focus), partial: true };
    }
  }
  if (JSON.stringify(obj.security || {}).length > 4200) {
    obj.security = {
      commitSha: obj.security?.commitSha || null,
      verifiedPassRate: obj.security?.verifiedPassRate ?? null,
      evidenceCoverage: obj.security?.evidenceCoverage ?? null,
      counts: obj.security?.counts || null,
      priorityChecks: (obj.security?.priorityChecks || []).slice(0, 5),
      unverifiedCategories: (obj.security?.unverifiedCategories || []).slice(0, 10),
    };
  }
  // Preserve valid JSON when reducing the top context.
  const max = 14500;
  for (const key of ["findings","console","network","content","source","lighthouse","security"]) {
    if (JSON.stringify(obj).length <= max) break;
    if (key === "findings") obj.findings = obj.findings?.slice(0,5);
    else if (key === "console") obj.console = obj.console?.slice(-4);
    else if (key === "network") obj.network = { count: obj.network?.count, issues: obj.network?.issues?.slice(0,4) };
    else if (key === "source") obj.source = { ...obj.source, routes: obj.source?.routes?.slice(0,8), paths: obj.source?.paths?.slice(0,15), imports: obj.source?.imports?.slice(0,8) };
    else if (key === "security") obj.security = { verifiedPassRate: obj.security?.verifiedPassRate ?? null, evidenceCoverage: obj.security?.evidenceCoverage ?? null, priorityChecks: obj.security?.priorityChecks?.slice(0, 3) };
    else delete obj[key];
  }
  if (JSON.stringify(obj).length <= max) return obj;
  const reduced = { audit: obj.audit, revision: text(obj.revision), partial: true };
  for (const key of ["security", "seo", "http", "browser", "findings"]) {
    if (JSON.stringify({ ...reduced, [key]: obj[key] }).length <= max) reduced[key] = obj[key];
  }
  return reduced;
}

const codePath = p => typeof p === "string" && p.length <= 240 && !p.includes("..") && !p.startsWith("/") && !/[:\\]/.test(p) && !/(^|\/)(?:\.|node_modules\/|dist\/|build\/|vendor\/)|secret|credential|token|password|private.?key/i.test(p) && /\.[cm]?[jt]sx?$/i.test(p);

export function chooseSourceCandidates(value, selectedSource, question = "") {
  const source = value?.source || {};
  const array = v => Array.isArray(v) ? v.slice(0,100) : [];
  const refs = [
    selectedSource,
    ...array(value?.findings).map(f => f?.source),
    ...array(source.routes),
  ].filter(r => codePath(r?.file) && Number.isInteger(r.line) && r.line > 0);
  const q = String(question).toLowerCase();
  const preferred = selectedSource?.file;
  const paths = array(source.paths).filter(codePath);
  const uniq = new Map();
  function add(file,line,rank) {
    if (!codePath(file)) return;
    const old=uniq.get(file);
    if (!old || old.rank<rank) uniq.set(file,{file,line,rank});
  }
  for (const item of array(source.changes?.files)) {
    if (item?.change === "modified" || item?.change === "added") add(item.path, 1, 15);
  }
  for (const [i,r] of refs.entries()) {
    const rank=(r.file===preferred?100:0)+(q.includes(r.file.toLowerCase())?30:0)+(r.path&&q.includes(String(r.path).toLowerCase())?20:0)+(i<4?5:0);
    add(r.file,r.line,rank);
  }
  // Read files named by the user and relative dependencies of the best candidate.
  for (const file of paths) {
    const base=file.split("/").at(-1).toLowerCase();
    if(q.includes(file.toLowerCase()) || q.includes(base)) add(file,1,70);
  }
  if (!uniq.size && paths.length) {
    const entry = paths.find(p => /(?:^|\/)(page|app|index|main|layout)\.[jt]sx?$/i.test(p));
    add(entry || paths[0],1,1);
  }
  const primary=[...uniq.values()].sort((a,b)=>b.rank-a.rank)[0];
  if(primary) {
    for(const edge of array(source.imports).filter(e=>e?.from===primary.file && typeof e.target==="string" && e.target.startsWith("."))) {
      const parts=primary.file.split("/").slice(0,-1);
      for(const piece of edge.target.split("/")) {if(piece==="..")parts.pop();else if(piece!==".")parts.push(piece);}
      const target=parts.join("/");
      const found=paths.find(p=>p===target||p.replace(/\.[cm]?[jt]sx?$/i,"")===target||p.replace(/\/index\.[cm]?[jt]sx?$/i,"")===target);
      if(found)add(found,1,15);
    }
  }
  return [...uniq.values()].sort((a,b)=>b.rank-a.rank).slice(0, value?.security ? 5 : 3);
}

// Preserve line numbers, omit lines containing likely secrets and credential-like strings.
export function sourceExcerpt(file, line) {
  if (file?.isMedia || typeof file?.content !== "string") return null;
  const rows = file.content.split(/\r?\n/);
  if (!Number.isInteger(line) || line < 1 || line > rows.length) return null;
  const start = Math.max(1,line-12), end = Math.min(rows.length,line+18);
  const lines = rows.slice(start-1,end).map((raw,i) => {
    const unsafe = /(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis):\/\/|\b(?:authorization|cookie|password|passwd|pwd|secret|token|api[-_]?key|bearer|private.?key)\b|-----BEGIN|[\w.+-]+@[\w.-]+\.\w+|['"`][A-Za-z0-9+/=_-]{24,}['"`]/i.test(raw);
    return (i+start)+": "+(unsafe ? "[redacted sensitive line]" : raw.slice(0,240));
  });
  return { path:file.path, ref:file.ref, startLine:start, endLine:end, snippet:lines.join("\n").slice(0,4200) };
}
