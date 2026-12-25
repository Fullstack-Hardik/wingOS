import { validateOutboundUrl } from "./net-guard.mjs";
const allowed = ["performance","accessibility","best-practices","seo"];
export async function runLighthouseAudit(rawUrl, device = "desktop", categories = allowed) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback:false });
  if (safe.protocol !== "https:") throw Error("Lighthouse requires a publicly accessible HTTPS URL.");
  const request = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  request.searchParams.set("url", safe.href);
  request.searchParams.set("strategy", device === "mobile" ? "mobile" : "desktop");
  const selected = Array.isArray(categories) ? categories.filter(c=>allowed.includes(c)) : allowed;
  for (const c of selected.length ? selected : allowed) request.searchParams.append("category",c);
  if (process.env.PAGESPEED_API_KEY) request.searchParams.set("key",process.env.PAGESPEED_API_KEY);
  let res; try { res = await fetch(request, {signal:AbortSignal.timeout(110000)}); } catch { throw Error("Google PageSpeed did not respond in time."); }
  if (!res.ok) throw Error("Google PageSpeed returned HTTP "+res.status+". Check quota, API configuration, and target accessibility.");
  const data = await res.json();
  const l = data.lighthouseResult;
  if (!l || l.runtimeError) throw Error("Lighthouse could not complete the navigation audit.");
  return { device, observedAt:Date.now(), version:l.lighthouseVersion, scores:Object.fromEntries(Object.entries(l.categories||{}).map(([k,v])=>[k,typeof v.score==="number"?Math.round(v.score*100):null])), audits:Object.entries(l.audits||{}).filter(([id,a])=>a.scoreDisplayMode!=="notApplicable").map(([id,a])=>({id,title:a.title,description:a.description,displayValue:a.displayValue,score:a.score})).slice(0,200) };
}
