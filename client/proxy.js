import { NextResponse } from "next/server";
import { backendOrigin } from "./lib/backend-url.mjs";

export async function proxy(request) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const path = request.nextUrl.pathname;

  const isWorkspace = path.startsWith("/workspace");
  const isProfile = path.startsWith("/profile");
  const isYouTube = path.startsWith("/youtube");
  const isBrowser = path.startsWith("/browser");
  if (isWorkspace || isProfile || path === "/tools") {
    const base = backendOrigin();
    let active = false;
    if (request.headers.has("cookie")) {
      try {
        const res = await fetch(base + "/api/session", {
          headers: { cookie: request.headers.get("cookie") },
          redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw Error();
        active = (await res.json()).active === true;
      } catch {
        return new NextResponse("Account service unavailable. Please retry.", { status: 503 });
      }
    }
    if (!active) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", path + request.nextUrl.search);
      return NextResponse.redirect(login);
    }
  }
  const targets = "https: http://localhost:* http://127.0.0.1:* http://[::1]:*";

  const frameSrc = isYouTube
    ? "https://www.youtube-nocookie.com https://www.youtube.com"
    : isBrowser
      ? "https://www.youtube-nocookie.com"
      : isWorkspace ? request.nextUrl.origin + "/api/audit/report/ http://localhost:* http://127.0.0.1:*" : "'none'";

  const scriptSrc = isBrowser
    ? "'self' 'unsafe-inline' 'unsafe-eval' https://cse.google.com https://www.google.com https://*.google.com https://*.googleapis.com https://*.gstatic.com"
    : "'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (dev ? " 'unsafe-eval'" : "");

  const imgSrc = [
    "'self'",
    "data:",
    "blob:",
    "https://i.ytimg.com",
    "https://yt3.ggpht.com",
    "https://lh3.googleusercontent.com",
    "https://avatars.githubusercontent.com",
    "https://www.google.com",
    "https://*.gstatic.com",
    "https://*.googleusercontent.com",
    ...(isBrowser || isWorkspace ? ["https:"] : []),
  ].join(" ");

  const connectSrc = [
    "'self'",
    ...(isWorkspace ? [targets] : []),
    ...(isBrowser
      ? ["https://cse.google.com", "https://www.google.com", "https://*.googleapis.com"]
      : []),
    ...(dev ? ["ws:", "wss:"] : []),
  ].join(" ");

  const csp = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "script-src " + scriptSrc,
    "style-src 'self' 'unsafe-inline'" +
      (isBrowser ? " https://www.google.com https://cse.google.com https://*.gstatic.com" : ""),
    "img-src " + imgSrc,
    "font-src 'self'" + (isBrowser ? " https://fonts.gstatic.com" : ""),
    "connect-src " + connectSrc,
    "frame-src " + frameSrc,
    "media-src 'self' blob: https:",
    "form-action 'self'" + (isBrowser ? " https://www.google.com https://cse.google.com" : ""),
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    "/",
    "/workspace/:path*",
    "/workspace",
    "/profile",
    "/login",
    "/tools",
    "/browser",
    "/youtube",
  ],
};
