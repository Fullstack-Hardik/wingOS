import {requestMetrics} from "../../lib/request-metrics.mjs";

const palette={"1xx":"#bd9afa","2xx":"#50caa3","3xx":"#83aff5","4xx":"#f1a765","5xx":"#fa8684","No status":"#929aac"};
const time=n=>n==null?"—":(n>=1000?(n/1000).toFixed(2)+" s":Math.round(n*10)/10+" ms");
export default function RequestCharts({rows,select}){
  if(!rows.length)return null;
  const {groups,measured,median,p95,slowest}=requestMetrics(rows);
  const segments=Object.entries(groups).filter(([,count])=>count);
  return <div className="requestViz">
    <section>
      <strong>HTTP responses</strong><small>Current filters · {rows.length} requests</small>
      <div className="requestBand" aria-hidden="true">{segments.map(([key,count])=>
        <i key={key} style={{flex:count,background:palette[key]}}/>)}</div>
      {segments.map(([key,count])=><div key={key} className="requestLegend">
        <i style={{background:palette[key]}}/>{key}<b>{count}</b><span>{Math.round(count/rows.length*100)}%</span>
      </div>)}
    </section>
    <section>
      <strong>Slowest requests</strong>
      <small>{measured} timed · Median {time(median)} · 95th percentile {time(p95)}</small>
      {slowest.map(({row,ms},i)=><button type="button" key={row.id??i} onClick={()=>select(row.id)} title="Inspect request">
        <span>{row.name||row.url?.split(/[?#]/)[0]||row.method}</span><b>{time(ms)}</b>
        <i style={{width:(100*ms/(slowest[0].ms||1))+"%"}}/>
      </button>)}
      {!measured&&<p>No durations were recorded for this selection.</p>}
    </section>
  </div>;
}
