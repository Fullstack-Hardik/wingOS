import {targetUrl,safeUrl} from './target.mjs';
export async function inspectHttp(input){
 const url=targetUrl(input), start=performance.now(), events=[];
 const reply=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'WinxOS/0.2 authorized-diagnostics'}});
 let html='', size=0; const reader=reply.body?.getReader(); const dec=new TextDecoder();
 if(reader)try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512000){await reader.cancel();break}html+=dec.decode(value,{stream:true})}}finally{reader.releaseLock()}
 if(reply.status>=400)events.push({kind:'http',severity:'error',status:reply.status,url:safeUrl(url)});
 const h=reply.headers;
 return {target:safeUrl(url),status:reply.status,mode:'http-only',metadata:{title:html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.slice(0,150)||'',description:/<meta[^>]+name=["']description["']/i.test(html),h1:(html.match(/<h1\b/gi)||[]).length,loadMs:Math.round(performance.now()-start)},headers:{contentSecurityPolicy:h.has('content-security-policy'),frameOptions:h.has('x-frame-options'),hsts:h.has('strict-transport-security')},network:[{method:'GET',url:safeUrl(url),status:reply.status}],events,limitations:['HTTP mode does not execute JavaScript, follow redirects, inspect browser storage, or discover hidden APIs.','HTML reading capped at 512 KB.']};
}
