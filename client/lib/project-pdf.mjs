// Small dependency-free text PDF exporter. All output is ASCII (PDF standard Helvetica).
function safe(value) {
  return String(value ?? "Not available").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, " ");
}
function escape(value) { return safe(value).replace(/[\\()]/g, "\\$&"); }
function wrap(value, width = 88) {
  const s = safe(value);
  if (!s) return [""];
  const out = [];
  for (let pos = 0; pos < s.length;) {
    let end = Math.min(pos + width, s.length);
    if (end < s.length) { const space = s.lastIndexOf(" ", end); if (space > pos + 20) end = space; }
    out.push(s.slice(pos, end).trim());
    pos = end; while (s[pos] === " ") pos++;
  }
  return out;
}
export function projectPdfBytes(report) {
  const rows = [];
  const add = (s) => rows.push(...wrap(s));
  const section = (s) => { rows.push(""); add(s.toUpperCase()); };
  add("WINGOS / PROJECT ANALYSIS REPORT");
  add(report.name); add(report.url); add(report.label);
  add(new Date(report.date).toISOString());
  section("Summary");
  for (const [key, val] of Object.entries(report.summary || {})) if (["number","string","boolean"].includes(typeof val)) add(key + ": " + val);
  section("Technical SEO");
  add(report.seo?.score == null ? "Not collected or not saved in this snapshot." : "WingOS technical SEO score: " + report.seo.score + "/100");
  section("Browser performance (laboratory measurements)");
  for (const key of ["lcpMs","fcpMs","ttfbMs","tbtMs","cls","totalTransferBytes"]) add(key + ": " + (report.performance?.[key] ?? "Not measured"));
  section("Traffic test");
  if (report.loadTest) for (const key of ["requests","succeeded","failed","requestsPerSecond","avgMs","p95Ms"]) add(key + ": " + (report.loadTest[key] ?? "Not measured"));
  else add("Not collected or not saved in this snapshot.");
  section("Network requests");
  const net = report.network || []; add("Recorded: " + net.length);
  for (const n of net.slice(0,500)) add([n.method, n.status || "Failed", (n.durationMs ?? n.ms ?? "?") + " ms", n.path || n.url].join(" | "));
  section("Console events");
  const events = report.events || []; add("Recorded: " + events.length);
  for (const e of events.slice(0,300)) add((e.kind || "log") + ": " + e.message);
  section("Findings");
  const findings = report.findings || [];
  if (!findings.length) add("No findings included in this export; this does not establish that the site is issue-free.");
  for (const f of findings.slice(0,200)) { add(f.severity + ": " + f.title); add("Evidence: " + f.evidence); add("Suggested fix: " + f.suggestedFix); }
  if (net.length > 500 || events.length > 300 || findings.length > 200) add("Export is capped; use JSON for additional records.");
  const pages = [];
  for (let i = 0; i < rows.length; i += 48) pages.push(rows.slice(i,i+48));
  const objects = [null, "<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (let i = 0; i < pages.length; i++) {
    const page = objects.length; const content = page+1; kids.push(page + " 0 R");
    const stream = "BT /F1 10 Tf 14 TL 40 797 Td\n" + pages[i].map((r,j)=>(j?"T* ":"")+"("+escape(r)+") Tj").join("\n") + "\nET\nBT /F1 9 Tf 40 28 Td (WingOS | Page "+(i+1)+" of "+pages.length+") Tj ET\n";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents "+content+" 0 R >>");
    objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");
  }
  objects[2]="<< /Type /Pages /Count "+kids.length+" /Kids ["+kids.join(" ")+"] >>";
  let out="%PDF-1.4\n"; const offsets=[0];
  for(let i=1;i<objects.length;i++){ offsets.push(out.length); out+=i+" 0 obj\n"+objects[i]+"\nendobj\n"; }
  const xref=out.length; out+="xref\n0 "+objects.length+"\n0000000000 65535 f \n";
  for(const n of offsets.slice(1)) out+=String(n).padStart(10,"0")+" 00000 n \n";
  out+="trailer\n<< /Size "+objects.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return new TextEncoder().encode(out);
}
export function downloadProjectPdf(report) {
  const url=URL.createObjectURL(new Blob([projectPdfBytes(report)],{type:"application/pdf"}));
  const a=document.createElement("a"); a.href=url; a.download=(safe(report.name).replace(/[^a-z0-9]+/gi,"-").slice(0,80)||"project")+"-wingos-report.pdf"; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
