// Normalize observations without inventing missing metadata.
const metric = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
export function resourceType(r) {
  const raw=String(r.rawType||r.resourceType||"").toLowerCase();
  const types={fetch:"Fetch/XHR",xhr:"Fetch/XHR","fetch/xhr":"Fetch/XHR",document:"Document",stylesheet:"CSS",css:"CSS",script:"JavaScript",javascript:"JavaScript",font:"Fonts",fonts:"Fonts",image:"Images",images:"Images",media:"Media",websocket:"WebSocket",manifest:"Manifest",wasm:"Wasm"};
  if(types[raw] && !["fetch","xhr","fetch/xhr"].includes(raw))return types[raw];
  const url=String(r.url||r.path||"").split(/[?#]/)[0].toLowerCase(),mime=String(r.mimeType||r.contentType||"").toLowerCase();
  if(/wasm/.test(mime)||/\.wasm$/.test(url))return "Wasm";
  if(/manifest/.test(mime)||/(?:\.webmanifest|\/manifest\.json)$/.test(url))return "Manifest";
  if(/^image\//.test(mime)||/\.(png|jpe?g|webp|avif|gif|svg|ico)$/.test(url))return "Images";
  if(/^(audio|video)\//.test(mime)||/\.(mp4|webm|mp3|m4v|ogg|wav|m3u8|m4a|aac|mov|flac)$/.test(url))return "Media";
  if(types[raw])return types[raw];
  if(/font/.test(mime)||/\.(woff2?|ttf|otf|eot)$/.test(url))return "Fonts";
  if(/css/.test(mime)||/\.css$/.test(url))return "CSS";
  if(/javascript/.test(mime)||/\.(js|mjs|cjs)$/.test(url))return "JavaScript";
  if(/html/.test(mime))return "Document";
  if(r.source==="API Testing")return "Fetch/XHR";
  return "Other";
}
export function toNetworkRows(browser = [], captured = [], page = null, scan = []) {
  const rows = [...browser.map(r => ({...r,resourceType:resourceType(r),evidenceSource:"Browser CDP",timingGroup:r.timingGroup||"browser"})),...scan];
  for (const [i,r] of captured.entries()) {
    const raw=r.timings||{};
    const hasHar=Object.keys(raw).some(k=>["blocked","dns","connect","ssl","send","wait","receive"].includes(k));
    const timings=hasHar?{queueingMs:metric(raw.blocked),dnsMs:metric(raw.dns),connectMs:metric(raw.connect),sslMs:metric(raw.ssl),sendMs:metric(raw.send),ttfbMs:metric(raw.wait),downloadMs:metric(raw.receive)}:raw;
    rows.push({...r,id:r.id||"recorded-"+i,name:r.name||String(r.url||r.path||"/").split("/").filter(Boolean).pop()||"/",url:r.url||r.path,method:r.method,status:r.status,resourceType:resourceType(r),initiator:r.initiator||r.source||"Recorded request",evidenceSource:r.evidenceSource||r.source||"API / HAR",transferSize:metric(r.transferBytes??r.transferSize),resourceSize:metric(r.bytes??r.resourceSize),durationMs:metric(r.ms??r.durationMs),startOffsetMs:metric(r.startOffsetMs),startedDateTime:r.startedDateTime||null,timingGroup:r.timingGroup||null,failed:r.failed===true||r.status===0||r.status>=400,timings});
  }
  if (page?.status && !browser.length && !scan.length) {
    rows.unshift({id:"http-document",name:"HTTP document",url:page.finalUrl||page.url,method:"GET",status:page.status,resourceType:"Document",initiator:"HTTP audit",evidenceSource:"HTTP audit (single request)",transferSize:null,resourceSize:page.html?metric(page.bytes):null,durationMs:metric(page.ms),startOffsetMs:0,startedDateTime:page.startedDateTime||null,timingGroup:"http-document",responseHeaders:page.responseHeaders,mimeType:page.type,timings:{ttfbMs:metric(page.ttfbMs),downloadMs:metric(page.downloadMs)},failed:page.status>=400});
  }
  return rows;
}
