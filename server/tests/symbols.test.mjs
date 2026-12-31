import test from "node:test";
import assert from "node:assert/strict";
import {indexModule,linksFor} from "../../client/lib/symbols.mjs";
test("source atlas keeps only env names and resolves relative modules",()=>{
 const app=indexModule("src/main.ts",'import {run} from "\x2e/run";\nexport function start(){run(process.env.APP_ID || "private-value")}');
 assert.deepEqual(app.functions,[{name:"start",line:2}]);
 assert.deepEqual(app.calls,["run"]);
 assert.deepEqual(app.exports,["start"]);
 assert.deepEqual(app.env,["APP_ID"]);
 assert.ok(!JSON.stringify(app).includes("private-value"));
 assert.deepEqual(linksFor([app,indexModule("src/run.ts","export const run=()=>1")]),[["src/main.ts","src/run.ts"]]);
});
test("unresolved imports do not produce imaginary links",()=>{
 assert.deepEqual(linksFor([indexModule("src/app.js",'import "\x2e/missing";')]),[]);
});
