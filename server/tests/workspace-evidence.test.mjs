import test from "node:test";
import assert from "node:assert/strict";
import {indexModule,callLinks} from "../../client/lib/symbols.mjs";
import {requestMetrics} from "../../client/lib/request-metrics.mjs";
import {buildProjectKnowledge} from "../../client/lib/project-knowledge.mjs";
import {parseImportedSecurityReport} from "../../client/lib/security-analysis.mjs";

const modules=[
  indexModule("main.ts",'import save, {load as read} from "\x2e/store"; import * as db from "\x2e/store";\nread(); db.load(); save(); db.unknown();'),
  indexModule("store.ts","export default function save(){};export const load=()=>1;")
];
test("named, namespace and default calls trace to a declared export",()=>{
  const sites=callLinks(modules);
  assert.deepEqual(sites.map(c=>c.name),["load","load","default"]);
  assert.ok(sites.every(c=>c.target==="store.ts"&&c.line===2));
});
test("do not infer an export from a property or a string",()=>{
  const source=indexModule("a.ts",'import {load} from "\x2e/store"; obj.load(); "load()";');
  assert.deepEqual(callLinks([source,modules[1]]),[]);
});
test("HTTP families and latency exclude unknown durations and retain zero",()=>{
  const m=requestMetrics([{status:200,ms:0},{status:404,ms:200},{durationMs:null},{status:502,ms:-1}]);
  assert.equal(m.groups["No status"],1);
  assert.equal(m.groups["4xx"],1);
  assert.equal(m.measured,2);
  assert.equal(m.median,0);
  assert.equal(m.p95,200);
  assert.equal(requestMetrics([]).median,null);
});
test("successful request changes refresh AI metadata without copying response bodies",()=>{
  const read=ms=>buildProjectKnowledge({project:{},code:{files:2,modules},network:[{status:200,ms,body:"internal value"}]});
  assert.notEqual(read(10).revision,read(20).revision);
  assert.equal(read(10).source.staticCallCount,3);
  assert.ok(!JSON.stringify(read(10)).includes("internal value"));
});
test("CI summary excludes logs and combines pending and todo tests",()=>{
  const result=parseImportedSecurityReport({numTotalTests:5,numPassedTests:2,numFailedTests:1,numPendingTests:1,numTodoTests:1,testResults:[{message:"private log"}]});
  assert.equal(result.skipped,2);
  assert.equal(result.failed,1);
  assert.ok(!JSON.stringify(result).includes("private log"));
});
test("incomplete CI run cannot become a clean test pass",()=>{
  assert.throws(()=>parseImportedSecurityReport({numTotalTests:4,numPassedTests:4,numFailedTests:0,numFailedTestSuites:1}));
});

import {applyAuthorization} from "../../client/features/api-testing/model.mjs";
test("request credentials reject missing variables and conflicting headers",()=>{
  const headers={};
  applyAuthorization(headers,"apikey","X-App-Key","sample");
  assert.equal(headers["X-App-Key"],"sample");
  assert.throws(()=>applyAuthorization(headers,"apikey","x-app-key","sample"));
  assert.throws(()=>applyAuthorization(headers,"bearer","","{{TOKEN}}"));
  assert.throws(()=>applyAuthorization(headers,"basic","","user"));
});
test("JSX links retain the line and mark conventional aliases as inferred",()=>{
  const page=indexModule("src/app/page.tsx",'import Header from "@/ui/Header";\nexport default function App(){return <Header/>}');
  const header=indexModule("src/ui/Header.tsx","export default function Header(){return <header/>}");
  const sites=callLinks([page,header]);
  assert.equal(sites.length,1);
  assert.equal(sites[0].line,2);
  assert.equal(sites[0].jsx,true);
  assert.equal(sites[0].inferred,true);
  assert.deepEqual(callLinks([page,header,{...header,path:"ui/Header.tsx"}]),[]);
});
