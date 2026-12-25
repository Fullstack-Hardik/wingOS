// Data provenance is preserved. Missing timing or transfer information remains null.
const metric = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
export function toNetworkRows(browser = [], captured = [], page = null) {
  const rows = browser.map(r => ({...r, evidenceSource:"Browser CDP", timingGroup:"browser"}));
  for (const [i,r] of captured.entries()) {
    const raw=r.timings||{};
    const hasHar=Object.keys(raw).some(k=>["blocked","dns","connect","ssl","send","wait","receive"].includes(k));
    const timings=hasHar?{queueingMs:metric(raw.blocked),dnsMs:metric(raw.dns),connectMs:metric(raw.connect),sslMs:metric(raw.ssl),sendMs:metric(raw.send),ttfbMs:metric(raw.wait),downloadMs:metric(raw.receive)}:raw;
    rows.push({ id:"recorded-"+i,name:String(r.path||"/").split("/").filter(Boolean).pop()||"/",url:r.path,method:r.method,status:r.status,resourceType:r.resourceType||"Other",initiator:r.source||"Recorded request",evidenceSource:r.source||"API / HAR",transferSize:metric(r.transferBytes),resourceSize:metric(r.bytes),durationMs:metric(r.ms),startOffsetMs:metric(r.startOffsetMs),startedDateTime:r.startedDateTime||null,timingGroup:r.timingGroup||null,failed:!r.status||r.status>=400,timings });
  }
  if (page?.status && !browser.length) {
    rows.unshift({id:"http-document",name:"HTTP document",url:page.finalUrl||page.url,method:"GET",status:page.status,resourceType:"Document",initiator:"HTTP audit",evidenceSource:"HTTP audit (single request)",transferSize:null,resourceSize:page.html?metric(page.bytes):null,durationMs:metric(page.ms),startOffsetMs:0,startedDateTime:page.startedDateTime||null,timingGroup:"http-document",timings:{ttfbMs:metric(page.ttfbMs),downloadMs:metric(page.downloadMs)},failed:page.status>=400});
  }
  return rows;
}
