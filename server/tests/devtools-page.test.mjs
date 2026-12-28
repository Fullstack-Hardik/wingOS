import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {projectPage,readInspector,reviewPage} from "../../client/lib/inspector.mjs";
import {parseSinglePageContent} from "../seo-engine.mjs";
const root="https://demo.example/";
const sample={path:"/shop",logs:[],rows:[],elements:[]};
test("page scope, sanitization and bounded runtime data",()=>{
  for(const p of ["//other.example","javascript:alert(1)","/p?token=a","/a#b","https://user@demo.example/"]) assert.equal(projectPage(root,p),"");
  assert.equal(readInspector(root,{...sample,path:"https://outside.example"}),null);
  const result=readInspector(root,{...sample,logs:Array(140).fill({level:"error",message:"token=hidden"}),rows:[{url:root+"basket?personal=hidden",status:404,headers:{cookie:"hidden"}},{url:"javascript:alert(1)"}]});
  assert.equal(result.events.length,120);
  assert.equal(result.network.length,1);
  assert.equal(result.network[0].url,root+"basket");
  assert.ok(!JSON.stringify(result).includes("hidden"));
});
test("static page tree and assets omit form values and restrict route discovery",()=>{
  const doc=parseSinglePageContent('<main><input value="secret"><h1>Hello</h1><a href="/shop?q=x">Shop</a><a href="//else.example/">No</a><script src="/main.js?q=x"></script><video src="/film.mp4"></video></main>',root,200);
  assert.equal(doc.tagCounts.main,1);
  assert.deepEqual(doc.discoveredLinks,[root+"shop"]);
  assert.deepEqual(doc.assets.map(a=>a.url),[root+"main.js",root+"film.mp4"]);
  assert.ok(!JSON.stringify(doc.elements).includes("secret"));
});
test("selected route receives its own AI findings and source candidates",()=>{
  const code={files:1,routes:[{method:"GET",path:"/items",file:"routes/api.js",line:9}]};
  function review(data) {
    const live=readInspector(root,data);
    return reviewPage({url:root},code,live.url,null,live,live.network,[]);
  }
  const a=review({...sample,rows:[{url:root+"items",status:500,method:"GET"}],logs:[{level:"error",message:"failed"}]});
  const b=review({...sample,path:"/other"});
  assert.equal(a.findings.find(f=>f.id.startsWith("net-")).sourceRef.line,9);
  assert.equal(a.knowledge.console.length,1);
  assert.equal(b.knowledge.console.length,0);
  assert.equal(b.findings.length,0);
  assert.notEqual(a.knowledge.revision,b.knowledge.revision);
});
test("SDK verifies parent and origin and isolates SPA page changes",async()=>{
  const listeners={}, posted=[], tasks=[];
  const parent={},host="https://wing.example";
  const env={parent,document:{currentScript:{src:host+"/wing-inspector.js"},getElementsByTagName:()=>[]},
    location:{href:root,pathname:"/"},navigator:{},URL,console:{log(){},error(){},info(){},warn(){}},
    history:{pushState(){env.location.pathname="/next"},replaceState(){}},
    XMLHttpRequest:class{},MutationObserver:class{observe(){}},performance:{now:()=>80,getEntriesByType:()=>[]},
    fetch:async()=>({status:401}),addEventListener:(key,fn)=>listeners[key]=fn,setTimeout:fn=>tasks.push(fn)};
  env.window=env;
  vm.runInNewContext(readFileSync(new URL("../../client/public/wing-inspector.js",import.meta.url),"utf8"),env);
  const hello={origin:host,source:parent,data:"wing-inspect-v2",ports:[{postMessage:v=>posted.push(structuredClone(v))}]};
  listeners.message({...hello,origin:"https://fake.example"});
  listeners.message({...hello,source:{}});
  assert.equal(tasks.length,0);
  env.console.error("failure");
  await env.fetch("/cart?token=example");
  listeners.message(hello);
  tasks.shift()();
  assert.equal(posted[0].rows[0].url,root+"cart");
  assert.equal(posted[0].logs.length,1);
  env.history.pushState();
  tasks.shift()();
  assert.equal(posted[1].path,"/next");
  assert.equal(posted[1].rows.length+posted[1].logs.length,0);
});
