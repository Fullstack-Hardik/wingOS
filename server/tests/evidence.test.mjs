import test from "node:test";
import assert from "node:assert/strict";
import {analyzeSecurityPosture,parseImportedSecurityReport,compareSecurityReports,computeSecurityMetrics} from "../../client/lib/security-analysis.mjs";
import {evidenceBreakdown} from "../../client/lib/evidence.mjs";

const commit="a".repeat(40);
function analyze(counts,commitSha=commit){
  const suites=[{category:"authentication",passed:3,failed:0,...counts}];
  const importedReports=[parseImportedSecurityReport({commitSha,suites})];
  return analyzeSecurityPosture({code:{files:1,commit},importedReports});
}
const auth=report=>report.checks.find(c=>c.id==="auth-behavior-tests");
test("authentication failure is counted once",()=>{
  const result=analyze({failed:1});
  assert.equal(auth(result).status,"FAILED");
  assert.equal(result.checks.filter(c=>c.status==="FAILED").length,1);
});
test("only linked passing suites get a pass",()=>{
  assert.equal(auth(analyze({})).status,"PASSED");
  assert.equal(auth(analyze({},null)).status,"UNVERIFIED");
  assert.equal(auth(analyze({skipped:1})).status,"WARNING");
});
test("another revision cannot supply current auth results",()=>{
  const result=analyze({failed:1},"bbbbbbb");
  assert.equal(auth(result).status,"NOT_TESTED");
  assert.ok(result.checks.some(c=>c.status==="STALE"));
});
test("reject malformed or truncated summaries",()=>{
  for(const input of [{failed:1,suites:[{passed:1,failed:0}]},{passed:-1},{suites:[{}]},{metadata:{vulnerabilities:{total:0}}},{suites:Array(101).fill({passed:1})}]){
    assert.throws(()=>parseImportedSecurityReport(input));
  }
});
test("new failure is distinct from newly verified checks",()=>{
  const current={checks:[{id:"a",status:"FAILED"},{id:"b",status:"FAILED"}]};
  const diff=compareSecurityReports({checks:[{id:"a",status:"NOT_TESTED"}]},current);
  assert.equal(diff.newFailuresCount,2);
  assert.equal(diff.newlyVerifiedCount,0);
});
test("displayed denominator agrees with report metrics",()=>{
  const checks=["FAILED","WARNING","PASSED","ERROR","STALE","NOT_TESTED","UNVERIFIED","INFORMATIONAL","NOT_APPLICABLE"].map(status=>({status}));
  const {measured,total,buckets}=evidenceBreakdown(checks);
  assert.equal(Object.values(buckets).flat().length,checks.length);
  assert.equal(total,computeSecurityMetrics(checks).applicable);
  assert.equal(measured,computeSecurityMetrics(checks).verifiedApplicable);
});
