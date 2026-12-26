"use client";
import {useMemo} from "react";
import {buildFullRepoMap} from "../lib/repoGraph.mjs";
import MetricInfo from "./MetricInfo";

const roles = new Map(Object.entries({
  express:"HTTP routing and middleware",helmet:"Sets defensive response headers",cors:"Controls cross-origin browser access",
  "express-rate-limit":"Limits request frequency",zod:"Input schema validation",joi:"Input schema validation",
  "cookie-parser":"Reads request cookies",mongoose:"MongoDB data models",mongodb:"MongoDB client",
  "better-auth":"Account and session management",jsonwebtoken:"Token handling",bcrypt:"Password hashing",
  react:"Interface rendering",next:"React application and route framework",axios:"HTTP client",
  dotenv:"Loads environment settings",morgan:"HTTP access logs",passport:"Authentication middleware"
}));

export default function SourceReview({code,treeFiles,openFile}) {
  const map=useMemo(()=>buildFullRepoMap({code,treeFiles}),[code,treeFiles]);
  const packages=code.packages || [], middleware=code.middleware || [];
  const linked=map.files.filter(f=>f.outgoing.length);
  const stats=[
    ["Files read",code.files??0,"Files read within the repository scan limits. Generated files and secrets are excluded."],
    ["Route declarations",code.routes?.length??0,"Static declarations. Runtime availability requires an individual request."],
    ["Middleware calls",middleware.length,"Static app.use and router.use references. Conditional execution is not verified."],
    ["Local imports",map.totalConnections,"Resolved module links, not a runtime execution trace."]
  ];
  if (!code.files) return <p className="flatEmpty">Load a repository or import a folder for a source review.</p>;
  return <section className="auditPanel flow">
    <h3>Source evidence</h3>
    <div className="seoEvidenceGrid">{stats.map(([label,value,help])=><div key={label}>
      <small>{label}<MetricInfo label={label}>{help}</MetricInfo></small><strong>{value}</strong>
    </div>)}</div>
    <p className="hint">{code.files} files read · {code.available??"Unknown"} eligible · {code.skipped??0} skipped. Static review does not certify runtime security.</p>
    <h4>Middleware · source order per file</h4>
    {!middleware.length && <p>No supported registrations recorded. Refresh older imports.</p>}
    {middleware.map((m,i)=><button className="flatListRow mono" key={i} onClick={()=>openFile(m.file)}>{m.file}:{m.line} → {m.name} · {roles.get(m.name)||"Application-defined handler"}</button>)}
    <h4>Module flow · {linked.length} importing files</h4>
    <div style={{maxHeight:250,overflow:"auto"}}>{linked.map(f=><div key={f.path} className="flatListRow">
      <button className="btn secondary small" onClick={()=>openFile(f.path)}>{f.path}</button>
      <span className="orange">→</span><span>{f.outgoing.join(" · ")}</span></div>)}</div>
    <h4>Review notes · {code.notes?.length||0}</h4>
    {code.notes?.map((n,i)=><button className="flatListRow" key={i} onClick={()=>openFile(n.file)}>{n.file}:{n.line} · {n.message}</button>)}
    <h4>Declared packages · {packages.length}</h4>
    <div style={{maxHeight:290,overflow:"auto"}}>{packages.map((pkg,i)=><div className="flatListRow" key={i}>
      <a href={"https://www.npmjs.com/package/"+encodeURIComponent(pkg.name)} target="_blank" rel="noreferrer">{pkg.name} {pkg.version}</a>
      <span>{roles.get(pkg.name)||"Purpose not classified"} · {pkg.file}</span></div>)}</div>
  </section>;
}
