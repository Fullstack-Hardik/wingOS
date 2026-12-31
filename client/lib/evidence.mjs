// Each check belongs to exactly one group. Failures refer to checks, not exploits.
export const groups = [
  ["failed","Failed checks","#f78181"],
  ["review","Needs review","#edac60"],
  ["unknown","Evidence gaps","#99a7bb"],
  ["passed","Passed checks","#45c6a0"],
  ["info","Other evidence","#72aaff"],
];
export function groupFor(check){
  switch(check.status){
    case "FAILED":return "failed";
    case "WARNING":return "review";
    case "PASSED":return "passed";
    case "INFORMATIONAL":case "NOT_APPLICABLE":return "info";
    default:return "unknown";
  }
}
export function evidenceBreakdown(checks){
  const buckets=Object.fromEntries(groups.map(([id])=>[id,[]]));
  for(const check of checks)buckets[groupFor(check)].push(check);
  const measured=buckets.failed.length+buckets.review.length+buckets.passed.length;
  return {buckets,measured,total:measured+buckets.unknown.length};
}
export function revisionState(sha,commit){
  if(!sha||!commit)return "Revision unlinked";
  return commit.toLowerCase().startsWith(sha.toLowerCase())?"Revision matches":"Different revision";
}
