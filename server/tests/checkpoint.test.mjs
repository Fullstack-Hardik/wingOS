import test from "node:test";
import assert from "node:assert/strict";
import {checkpoints} from "../audit-checkpoints.mjs";
import {trackJob} from "../../client/lib/api.mjs";
import {fromFolder} from "../../client/lib/source.mjs";
import {buildFullRepoMap} from "../../client/lib/repoGraph.mjs";

test("restart recovers an owner-scoped, expiring checkpoint without response bodies",async()=>{
 let row;
 const collection={
   async updateOne(filter,update){row={...filter,...update.$set}},
   async findOne(query){return query.owner===row.owner && query._id===row._id && row.expiresAt>query.expiresAt.$gt?row:null}
 };
 await checkpoints(collection).save("job","owner","partial",{page:{status:200,body:"private"},deep:{network:[]}});
 const recovered=checkpoints(collection);
 assert.equal(await recovered.read("job","another"),null);
 assert.deepEqual(await recovered.read("job","owner"),{state:"partial",result:{page:{status:200}}});
 await recovered.save("job","owner","done",{lighthouse:{scores:{seo:0}}});
 assert.equal((await recovered.read("job","owner")).result.lighthouse.scores.seo,0);
 row.expiresAt=new Date(0);
 assert.equal(await recovered.read("job","owner"),null);
});

test("polling recovers from 503, 502 and transient 404 without another POST",async t=>{
 const statuses=[503,502,404,200];
 t.mock.method(globalThis,"setTimeout",fn=>queueMicrotask(fn));
 t.mock.method(globalThis,"fetch",async(url,options)=>{
   assert.equal(options.method,"GET");
   const status=statuses.shift();
   return status===200?Response.json({state:"done",result:{status:"COMPLETED"}}):new Response("gateway",{status});
 });
 assert.equal((await trackJob(crypto.randomUUID(),"full",{})).status,"COMPLETED");
 assert.equal(statuses.length,0);
});

test("directory scan preserves import edges, route location and middleware",async()=>{
 const files=["import h from '"+"./handler.js';\napp.use(helmet());\napp.get('/api/data',h);","export default function h(){}"].map((text,i)=>({size:text.length,webkitRelativePath:"demo/"+(i?"handler.js":"server.js"),text:async()=>text}));
 const code=await fromFolder(files);
 assert.equal(code.middleware[0].name,"helmet");
 assert.equal(code.routes[0].line,3);
 assert.equal(buildFullRepoMap({code}).totalConnections,1);
});
