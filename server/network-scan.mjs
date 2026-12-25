// Bounded, credential-free sampling of public page assets. Not a browser simulation.
import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { randomUUID } from "node:crypto";
import { load } from "cheerio";
import { validateOutboundUrl, isPrivateOrReservedIP, isLoopbackHost } from "./net-guard.mjs";
import { local } from "./db.mjs";

const MAX_ASSETS = 40, MAX_HTML = 256 * 1024, MAX_BODY = 64 * 1024;
let activeScans=0;
const now = () => performance.now();
const ms = n => Math.max(0, Math.round(n));
const sensitive = /authorization|cookie|token|secret|password|api[-_]?key|session|credential|signature|^key$|^code$/i;
const safeUrl = value => { try { const u = new URL(value); u.username = ""; u.password = ""; u.hash = ""; u.search = ""; return u.href.slice(0, 700); } catch { return ""; } };
const safeHeaders = headers => Object.fromEntries(Object.entries(headers).slice(0, 65).map(([k,v]) => [k, sensitive.test(k) ? "[redacted]" : k === "location" ? safeUrl(String(v)) || "[relative redirect]" : String(v).slice(0, 400)]));
function fileName(url) { try { return new URL(url).pathname.split("/").filter(Boolean).pop() || "/"; } catch { return "/"; } }
function typeFor(url, fallback = "Other", mime = "") {
  const p = new URL(url).pathname.toLowerCase();
  if (/wasm/.test(mime) || /\.wasm$/.test(p)) return "Wasm";
  if (/manifest/.test(mime) || /\.webmanifest$/.test(p)) return "Manifest";
  if (/^font\//.test(mime) || /\.(woff2?|ttf|otf|eot)$/.test(p)) return "Fonts";
  if (/^image\//.test(mime) || /\.(png|jpe?g|webp|svg|gif|avif|ico)$/.test(p)) return "Images";
  if (/^(audio|video)\//.test(mime) || /\.(mp4|webm|mp3|ogg|wav|m4v)$/.test(p)) return "Media";
  if (/text\/css/.test(mime) || /\.css$/.test(p)) return "CSS";
  if (/javascript/.test(mime) || /\.(js|mjs|cjs)$/.test(p)) return "JavaScript";
  return fallback;
}
async function resolvePinned(raw, budget) {
  const u = await validateOutboundUrl(raw, { allowLoopback: local });
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const records = isIP(host) ? [{address:host,family:isIP(host)}] : await lookup(host,{all:true,verbatim:true});
  if (!records.length || records.some(r => isPrivateOrReservedIP(r.address) && !(local && isLoopbackHost(host) && isLoopbackHost(r.address)))) throw Error("Blocked private address");
  if (budget <= 0) throw Error("Scan deadline reached");
  return {u, ip:records.find(r=>r.family===4)||records[0]};
}

async function sample(raw, type, initiator, group, start, deadline) {
  const t0=now(), startedDateTime=new Date().toISOString(), id=randomUUID();
  const row={id, name:fileName(raw), url:safeUrl(raw), method:"GET", resourceType:type, initiator, evidenceSource:"HTTP resource scan", timingGroup:group, startedDateTime, startOffsetMs:ms(t0-start), status:null, durationMs:null, transferSize:null, resourceSize:null, timings:{}, failed:false, fromCache:null};
  const cap=type==="Document"?MAX_HTML:MAX_BODY;
  let address;
  try {
    address=await resolvePinned(raw,deadline-now());
  } catch(e) {
    return {row:{...row,failed:true,failureReason:String(e.message).slice(0,180),durationMs:ms(now()-t0)},body:"",location:null};
  }
  const {u,ip}=address;
  const transport=u.protocol==="https:"?https:http;
  return new Promise(resolve=>{
    let request, timer, ended=false, headerAt=null, bodyBytes=0, chunks=[], statusHeaders;
    const done=(failure=null, partial=false)=>{
      if(ended)return;ended=true;clearTimeout(timer);
      row.durationMs=ms(now()-t0);
      if(headerAt!==null){row.timings.downloadMs=ms(now()-headerAt);row.sampledBytes=bodyBytes;row.partial=partial;row.resourceSize=!partial&&!failure?bodyBytes:null;}
      if(failure){row.failed=true;row.failureReason=String(failure).slice(0,180);}
      resolve({row,body:Buffer.concat(chunks).toString("utf8"),location:statusHeaders?.location||null});
    };
    const remaining=Math.min(5500,deadline-now());
    if(remaining<=0)return done("Scan deadline reached");
    const headers={"User-Agent":"WingOS-Network/1.0","Accept":"*/*","Accept-Encoding":"identity",...(type==="Media"?{"Range":"bytes=0-65535"}:{})};
    row.requestHeaders=headers;
    // Node connects only to the validated numeric address, but keeps the original TLS hostname.
    request=transport.request(u,{method:"GET",headers,agent:false,lookup:(_host,opts,cb)=>opts?.all?cb(null,[ip]):cb(null,ip.address,ip.family)},res=>{
      headerAt=now();statusHeaders=res.headers;
      row.status=res.statusCode;row.statusText=res.statusMessage;row.protocol="HTTP/"+res.httpVersion;
      row.mimeType=String(res.headers["content-type"]||"").split(";")[0];row.resourceType=typeFor(raw,type,row.mimeType);
      if(type==="Document")row.resourceType="Document";
      row.responseHeaders=safeHeaders(res.headers);
      row.timings.ttfbMs=ms(headerAt-t0);
      const len=res.headers["content-length"];row.contentLength=typeof len==="string"&&/^\d+$/.test(len)?Number(len):null;
      row.failed=row.status>=400;
      res.on("data",chunk=>{
        const remaining=cap-bodyBytes;
        const data=chunk.subarray(0,Math.max(0,remaining));bodyBytes+=data.length;
        if(type==="Document"||type==="CSS")chunks.push(data);
        if(chunk.length>remaining){done(null,true);res.destroy();}
      });
      res.on("end",()=>done(null,row.status===206));
      res.on("error",e=>done(e.message,true));
    });
    timer=setTimeout(()=>{done("Request timed out",headerAt!==null);request.destroy();},remaining);
    request.on("error",e=>done(e.message,headerAt!==null));request.end();
  });
}

export async function scanNetwork(raw) {
  if(activeScans>=2) throw Error("Network scan worker busy. Retry in a moment.");
  activeScans++;
  try{return await scanPublicResources(raw);}finally{activeScans--;}
}
async function scanPublicResources(raw) {
  const safe=await validateOutboundUrl(raw,{allowLoopback:local});
  const group="http-scan-"+randomUUID(), start=now(), deadline=start+22000, rows=[], skipped=[];
  let current=safe.href, document;
  for(let i=0;i<5;i++){
    document=await sample(current,"Document","Navigation",group,start,deadline);rows.push(document.row);
    if(![301,302,303,307,308].includes(document.row.status)||!document.location)break;
    if(i===4)break;
    try { current=new URL(document.location,current).href; } catch {break;}
  }
  const base=new URL(current), candidates=new Map();
  const add=(value,type,initiator)=>{
    if(!value||candidates.size>=MAX_ASSETS)return;
    try{
      const u=new URL(value,base);
      if(!["http:","https:"].includes(u.protocol)||u.username||u.password||u.origin!==base.origin||[...u.searchParams.keys()].some(k=>sensitive.test(k))){
        if(["http:","https:"].includes(u.protocol)&&skipped.length<40)skipped.push({url:safeUrl(u.href),resourceType:type,reason:"Outside same-origin public sampling scope"});
        return;
      }
      u.hash="";if(u.href===base.href||candidates.has(u.href))return;
      candidates.set(u.href,{type:typeFor(u.href,type),initiator});
    }catch{}
  };
  if(document?.row.status>=200&&document.row.status<300&&/html/i.test(document.row.mimeType||"")){
    const $=load(document.body);
    $("script[src],link[href],img[src],video[src],audio[src],source[src],track[src],video[poster]").each((_,el)=>{
      const e=$(el),tag=el.tagName,rel=String(e.attr("rel")||"").toLowerCase(),as=e.attr("as");
      if(tag==="script")add(e.attr("src"),"JavaScript","HTML script");
      else if(tag==="link"&&/(stylesheet|preload|modulepreload|manifest|icon)/.test(rel)){
        const mapped={style:"CSS",script:"JavaScript",font:"Fonts",image:"Images",video:"Media",audio:"Media",fetch:"Other"};
        add(e.attr("href"),rel.includes("manifest")?"Manifest":rel.includes("stylesheet")?"CSS":rel.includes("icon")?"Images":mapped[as]||"Other","HTML link");
      }else if(tag==="img")add(e.attr("src"),"Images","HTML image");
      else if(["video","audio","source","track"].includes(tag))add(e.attr("src"),e.parent().is("picture")?"Images":"Media","HTML "+tag);
      if(e.attr("poster"))add(e.attr("poster"),"Images","HTML poster");
    });
    $("[srcset]").each((_,el)=>{for(const src of String($(el).attr("srcset")).split(",").slice(0,4))add(src.trim().split(/\s+/)[0],"Images","HTML srcset");});
  }
  const processed=new Set();
  // Two waves allow fonts/images referenced in CSS; no JS execution or arbitrary API calls.
  for(let wave=0;wave<2&&now()<deadline;wave++){
    const todo=[...candidates].filter(([url])=>!processed.has(url));
    let cursor=0;
    await Promise.all(Array.from({length:Math.min(4,todo.length)},async()=>{
      while(cursor<todo.length&&now()<deadline){
        const [url,{type,initiator}]=todo[cursor++];processed.add(url);
        const result=await sample(url,type,initiator,group,start,deadline);rows.push(result.row);
        if(result.location&&[301,302,303,307,308].includes(result.row.status)){try{add(new URL(result.location,url).href,type,"Redirect · "+fileName(url));}catch{}}
        if(type==="CSS"&&result.row.status>=200&&result.row.status<300){
          for(const match of result.body.matchAll(/url\(\s*["']?([^"'\s)]+)["']?\s*\)/gi)){
            try{add(new URL(match[1],url).href,"Other","CSS url() · "+fileName(url));}catch{}
          }
        }
      }
    }));
  }
  return {rows:rows.sort((a,b)=>a.startOffsetMs-b.startOffsetMs),skipped,limited:document?.row.partial||candidates.size>=MAX_ASSETS||processed.size<candidates.size,scope:"Same-origin HTML & CSS declarations; no browser execution",observedAt:Date.now()};
}
