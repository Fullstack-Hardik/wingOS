import { validateOutboundUrl } from "./net-guard.mjs";

// Follow only individually validated redirects; preserve a single overall deadline.
export async function fetchPublicDocument(rawUrl, { allowLoopback = false, timeoutMs = 12000, headers, maxRedirects = 4 } = {}) {
  let current = await validateOutboundUrl(rawUrl, { allowLoopback });
  const redirects = [];
  const deadline = Date.now() + timeoutMs;
  for (let i = 0; i <= maxRedirects; i++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw Error("Target did not respond before the HTTP deadline.");
    const response = await fetch(current.href, { method: "GET", redirect: "manual", headers, signal: AbortSignal.timeout(remaining) });
    const location = response.headers.get("location");
    if (![301,302,303,307,308].includes(response.status) || !location) return { response, url: current.href, redirects };
    await response.body?.cancel().catch(() => {});
    if (i === maxRedirects) throw Error("Too many HTTP redirects.");
    const next = await validateOutboundUrl(new URL(location, current).href, { allowLoopback });
    redirects.push({ from: current.href, to: next.href, status: response.status });
    current = next;
  }
  throw Error("Too many HTTP redirects.");
}
