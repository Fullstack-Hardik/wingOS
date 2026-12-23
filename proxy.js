import { NextResponse } from "next/server";
export function proxy(request) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  // Only the workspace needs permission to connect to user-selected origins.
  const app = ["/workspace", "/inspect"].includes(request.nextUrl.pathname);
  const targets = "https: http://localhost:* http://127.0.0.1:*";
  const csp = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (dev ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' " + (app ? targets : "") + (dev ? " ws: wss:" : ""),
    "frame-src " + (app ? targets : "'none'"),
    "form-action 'self'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}
export const config = {
  matcher: ["/", "/workspace", "/demo", "/login", "/inspect"],
};
