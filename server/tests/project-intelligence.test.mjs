import {test} from "node:test";
import assert from "node:assert/strict";
import {buildProjectKnowledge,sameProjectOrigin} from "../../client/lib/project-knowledge.mjs";
import {buildCentralFindings} from "../../client/lib/findings.mjs";
import {boundedKnowledge,chooseSourceCandidates,sourceExcerpt} from "../ai-project-context.mjs";
const project={name:"Test",url:"https://example.org/"};
const code={files:2,available:3,commit:"a".repeat(40),routes:[{method:"GET",path:"/items",file:"routes/items.js",line:3}],truncated:true};

test("workbench permits only HTTP(S) pages on the connected origin",()=>{
  assert.equal(sameProjectOrigin(project.url,"/about"),true);
  assert.equal(sameProjectOrigin(project.url,"https://other.example/about"),false);
  assert.equal(sameProjectOrigin(project.url,"javascript:alert(1)"),false);
  assert.equal(sameProjectOrigin(project.url,"https://user:secret@example.org"),false);
  assert.equal(sameProjectOrigin(project.url,undefined),false);
});

test("new evidence refreshes fingerprint and recommendations; successful retest replaces failure",()=>{
  const fail={url:"https://example.org/items",method:"GET",status:500,evidenceSource:"API Testing",durationMs:45};
  const broken=buildCentralFindings({project,code,network:[fail]});
  assert.equal(broken.find(f=>f.id.startsWith("net-")).sourceRef.file,"routes/items.js");
  const a=buildProjectKnowledge({project,code,network:[fail],findings:broken});
  const success={...fail,status:200};
  const fresh=buildCentralFindings({project,code,network:[fail,success]});
  assert.equal(fresh.some(f=>f.id.startsWith("net-")),false);
  const b=buildProjectKnowledge({project,code,network:[fail,success],findings:fresh});
  assert.notEqual(a.revision,b.revision);
  assert.equal(b.source.filesRead,2);
  assert.equal(b.source.truncated,true);
});

test("foreign route is not falsely attributed to project's server code",()=>{
  const findings=buildCentralFindings({project,code,network:[{url:"https://other.example/items",method:"GET",status:500}]});
  assert.equal(findings.find(f=>f.id.startsWith("net-")).sourceRef,null);
});

test("AI context omits raw request/response headers and bodies, and keeps bounded structured data",()=>{
  const value=buildProjectKnowledge({project,code,network:[{url:"https://example.org/items?token=private",method:"GET",status:500,responseHeaders:{authorization:"Bearer private"},body:"secret-body"}],events:[{kind:"exception",message:"password=private"}]});
  const data=JSON.stringify(boundedKnowledge({...value,api:{headers:{authorization:"raw-auth"},body:"raw-body"}}));
  assert.ok(!data.includes("private"));
  assert.ok(!data.includes("raw-auth"));
  assert.ok(!data.includes("raw-body"));
  assert.ok(JSON.parse(data).network.issues.length);
});

test("source candidate retrieval is bounded and rejects sensitive or external paths",()=>{
  const candidates=chooseSourceCandidates({source:{routes:code.routes},findings:[{source:{file:"https://example.org/app.js",line:1}},{source:{file:"../source.js",line:1}},{source:{file:"config/secrets.js",line:1}}]}, {file:"controllers/items.js",line:4},"items");
  assert.deepEqual(candidates.map(r=>r.file),["controllers/items.js","routes/items.js"]);
  const excerpt=sourceExcerpt({path:"routes/items.js",ref:"a".repeat(40),content:'const token = "verysecret"\nconst route = "/items"\nreturn route;'},2);
  assert.equal(excerpt.startLine,1);
  assert.match(excerpt.snippet,/2: const route/);
  assert.ok(!excerpt.snippet.includes("verysecret"));
  assert.equal(sourceExcerpt({content:"one line"},900),null);
});

test("source retrieval can follow relative imports and prioritize a file named in the question",()=>{
  const knowledge={source:{paths:["routes/items.js","controllers/items.js","models/item.js"],routes:code.routes,imports:[{from:"routes/items.js",target:"../controllers/items.js"}]},findings:[{source:{file:"routes/items.js",line:3}}]};
  const candidates=chooseSourceCandidates(knowledge,{file:"routes/items.js",line:3},"Explain route");
  assert.equal(candidates[0].file,"routes/items.js");
  assert.equal(candidates[1].file,"controllers/items.js");
  assert.equal(chooseSourceCandidates(knowledge,null,"What's in models/item.js?")[0].file,"models/item.js");
});
