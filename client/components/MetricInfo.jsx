"use client";
import {Info} from "lucide-react";
import {useState} from "react";

export default function MetricInfo({label,children}) {
  const [open,setOpen]=useState(false);
  return <span style={{display:"inline-block",verticalAlign:"middle"}}>
    <button type="button" aria-expanded={open} aria-label={"About "+label}
      onClick={()=>setOpen(!open)} style={{display:"inline-flex",border:0,padding:5,background:"transparent",color:"inherit",cursor:"pointer"}}>
      <Info size={15}/>
    </button>
    {open && <span role="note" style={{display:"block",padding:10,maxWidth:330,font:"normal 13px/1.55 system-ui",whiteSpace:"normal",textTransform:"none",letterSpacing:0}}>{children}</span>}
  </span>;
}
