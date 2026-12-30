import test from "node:test";
import assert from "node:assert/strict";
import {observedPage,browserSnapshot} from "../../client/lib/inspector.mjs";
import {chooseSourceCandidates,sourceExcerpt} from "../ai-project-context.mjs";

test("snapshot retains measured evidence without query strings or headers",()=>{
  const url="https://example.org/";
  const data=browserSnapshot(url,{url,network:[{url:url+"app.js?key=private",status:404,requestHeaders:{cookie:"private"}}],
    console:[{level:"error",message:"Failed",line:4}],
    dom:{tree:{tag:"html",children:[{tag:"body"}]}},performance:{ttfbMs:0}});
  assert.equal(data.network[0].status,404);
  assert.equal(data.ttfb,0);
  assert.equal(data.elements[1].depth,1);
  assert.equal(data.events[0].line,4);
  assert.doesNotMatch(JSON.stringify(data),/private/);
  assert.throws(()=>browserSnapshot(url,{url,finalUrl:"https://other.example/"}));
});

test("source review selects a real entry point and masks credential lines",()=>{
  const source={paths:[".env","src/main.jsx"]};
  assert.equal(chooseSourceCandidates({source})[0].file,"src/main.jsx");
  const result=sourceExcerpt({content:"const db='mongodb+srv://user:private@example.org'\nconst pwd='private'\nconst size=2"},1);
  assert.doesNotMatch(result.snippet,/private/);
  assert.match(result.snippet,/size=2/);
});

test("observed www redirects stay scoped to the HTTPS host",()=>{
  const root="https://example.org/";
  const www="https://www.example.org/a";
  assert.equal(observedPage(root,www),www);
  assert.equal(browserSnapshot(root,{finalUrl:www}).url,www);
  for (const bad of ["http://www.example.org","https://www.example.org.evil.test","https://www.example.org:8443","https://user@www.example.org","https://www.example.org/?secret=x"])
    assert.equal(observedPage(root,bad),"");
});

test("compact capture labels filtered resources and retains depth",()=>{
 const url="https://example.org/";
 const result=browserSnapshot(url,{url,light:true,partial:true,elements:[{tag:"main",depth:3}]});
 assert.equal(result.limited,true);
 assert.equal(result.tags.main,1);
 assert.equal(result.elements[0].depth,3);
});

import {controlInventory} from "../../client/lib/control-inventory.mjs";
test("declared controls and observed registrations stay separate",()=>{
  const inventory=controlInventory({packages:[{name:"helmet"}],middleware:[{name:"cors",file:"app.js",line:7}],routes:[{}]});
  assert.deepEqual(inventory.factors[0].declared,["helmet"]);
  assert.equal(inventory.factors[0].registrations[0].line,7);
  assert.match(inventory.verification,/unverified/);
  assert.equal(controlInventory().routes,0);
});
