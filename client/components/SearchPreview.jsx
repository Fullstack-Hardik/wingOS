"use client";
import {useState} from "react";

export default function SearchPreview({page,seo}){
  const [mobile,resize]=useState(false);
  const title=seo?.meta?.title??page?.html?.title;
  const description=seo?.meta?.description??page?.html?.descriptionText;
  if(!seo?.meta&&!page?.html)return null;
  let address="";
  try{
    const url=new URL(page?.finalUrl||page?.url||seo?.meta?.canonical);
    address=url.host+url.pathname;
  }catch{}
  return <section className="auditPanel searchPreview">
    <div className="row spread gap wrap"><strong>Search preview</strong>
      <div className="row gap">{["Desktop","Mobile"].map((device,i)=>
        <button type="button" key={device} aria-pressed={mobile===Boolean(i)} onClick={()=>resize(Boolean(i))}>{device}</button>)}</div>
    </div>
    <div className="snippetSample" style={{maxWidth:mobile?360:630}}>
      <small>{address||"Page URL unavailable"}</small>
      <strong>{title||"Title missing in HTML"}</strong>
      <p>{description||"Description missing in HTML"}</p>
    </div>
    <small>Approximation from sampled HTML. Search engines may rewrite this text.</small>
  </section>;
}
