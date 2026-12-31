// Durations are individual requests, not a page-load timeline.
export function requestMetrics(rows){
  const groups={"1xx":0,"2xx":0,"3xx":0,"4xx":0,"5xx":0,"No status":0};
  const timed=[];
  for(const row of rows){
    const status=Number(row.status);
    const group=Number.isInteger(status)&&status>=100&&status<600?Math.floor(status/100)+"xx":"No status";
    groups[group]++;
    const ms=row.durationMs??row.ms;
    if(Number.isFinite(ms)&&ms>=0)timed.push({row,ms});
  }
  timed.sort((a,b)=>a.ms-b.ms);
  const percentile=p=>timed[Math.ceil(timed.length*p)-1]?.ms??null;
  return {groups,measured:timed.length,median:percentile(.5),p95:percentile(.95),slowest:timed.slice(-5).reverse()};
}
