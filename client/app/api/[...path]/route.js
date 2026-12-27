import { backendOrigin } from "../../../lib/backend-url.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const hop = ["connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-authenticate", "proxy-authorization", "te", "trailer", "content-length", "content-encoding", "host"];

async function forward(request) {
  try {
    const incoming = new URL(request.url);
    const upstream = new URL(backendOrigin());
    upstream.pathname = incoming.pathname;
    upstream.search = incoming.search;
    const headers = new Headers(request.headers);
    for (const h of hop) headers.delete(h);
    headers.set("accept-encoding", "identity");
    // Preserve original request origin and cookies for strict backend authentication.
    headers.set("x-forwarded-host", incoming.host);
    const options = { method: request.method, headers, redirect: "manual", cache: "no-store", signal: AbortSignal.any([request.signal,AbortSignal.timeout(44000)]) };
    if (!["GET", "HEAD"].includes(request.method)) options.body = await request.arrayBuffer();
    const result = await fetch(upstream, options);
    const outgoing = new Headers(result.headers);
    for (const h of hop) outgoing.delete(h);
    // Multiple OAuth cookies must never be merged into a single header.
    outgoing.delete("set-cookie");
    for (const cookie of result.headers.getSetCookie()) outgoing.append("set-cookie", cookie);
    return new Response(result.body, { status: result.status, headers: outgoing });
  } catch (error) {
    return Response.json({ error: error.name === "TimeoutError" ? "Backend timed out. Retry the check." : "WingOS backend temporarily unreachable. Retry in a moment.", code: "UPSTREAM_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "5" } });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE, forward as OPTIONS, forward as HEAD };
