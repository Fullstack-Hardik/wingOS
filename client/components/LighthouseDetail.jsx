export default function LighthouseDetail({audit}) {
  if (!audit) return null;
  return <>
    {audit.runWarnings?.map((warning,i)=><p key={i} role="status">{warning}</p>)}
    <div className="row gap wrap">
      <small>{[audit.browser,audit.throttling && audit.throttling+" throttling"].filter(Boolean).join(" · ")}</small>
      {audit.reportId && <a href={"/api/audit/report/"+encodeURIComponent(audit.reportId)}
        target="_blank" rel="noreferrer">Original Lighthouse report · available up to 5 min ↗</a>}
    </div>
  </>;
}
