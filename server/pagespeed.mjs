import { validateOutboundUrl } from "./net-guard.mjs";

const categories = ["performance", "accessibility", "best-practices", "seo"];

export async function pageSpeed(url, formFactor, parse, key = process.env.GOOGLE_PAGESPEED_API_KEY?.trim() || process.env.OGLE_PAGESPEED_API_KEY?.trim()) {
  if (!key) return { error: "PageSpeed key is not configured on the server." };
  const target = new URL(url);
  if (target.search || target.username || target.password) return { error: "Google skipped to keep URL parameters private." };
  target.hash = "";
  try {
    await validateOutboundUrl(target.href, {allowLoopback:false});
  } catch {
    return {error:"Google requires a publicly reachable URL."};
  }
  const endpoint = new URL("https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", target.href);
  endpoint.searchParams.set("strategy",formFactor);
  for (const category of categories) endpoint.searchParams.append("category",category);
  const started = Date.now();
  try {
    const response = await fetch(endpoint, {
      headers: {"X-Goog-Api-Key":key}, redirect:"error", signal:AbortSignal.timeout(55000)
    });
    if (!response.ok) {
      if (response.status===429) return {error:"Google quota reached. Retry later."};
      if ([400,403].includes(response.status)) return {error:"Google rejected the request. Check URL, API activation and key restrictions."};
      return {error:"PageSpeed returned HTTP "+response.status};
    }
    const { lighthouseResult } = await response.json();
    if (!lighthouseResult?.categories?.performance || lighthouseResult.runtimeError) return {error:"Google could not measure this page."};
    const report = parse(lighthouseResult,target.href,Date.now()-started);
    report.formFactor = lighthouseResult.configSettings?.formFactor || formFactor;
    return {report};
  } catch (error) {
    return {error:error.name==="TimeoutError" ? "PageSpeed timed out." : "Google measurement unavailable."};
  }
}

export async function compareRuns(localRun, googleRun) {
  const [local, google] = await Promise.allSettled([localRun(),googleRun()]);
  const localReport = local.value && !local.value.runtimeError ? local.value : null;
  const remote = google.value?.report;
  const status = {
    local: localReport ? null : "Local Chromium did not complete the audit.",
    google: google.value?.error || (remote ? null : "Google measurement unavailable.")
  };
  if (!remote && !localReport) throw Error(status.local+" "+status.google);
  return {...(remote || localReport), provider:remote?"google":"local",
    localReport:remote ? localReport : null, providerErrors:status};
}
