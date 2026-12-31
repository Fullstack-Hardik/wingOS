// Shared validation & static analysis helpers.

export function normalizeBaseInput(input) {
  let s = String(input ?? "").trim();
  if (!s || s.length > 1800 || /[\s\\]/.test(s)) {
    throw Error("Enter a valid site address.");
  }
  if (!s.includes("://")) {
    s =
      (/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(s)
        ? "http://"
        : "https://") + s;
  }
  return s;
}

function isLocalHostname(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

/**
 * Strict validator for saved project base URLs (no credentials, query, or hash).
 */
export function target(input) {
  const u = new URL(normalizeBaseInput(input));
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.href.includes("?") ||
    u.href.includes("#")
  ) {
    throw Error("Remove sign-in details, query parameters and fragments.");
  }
  if (
    u.protocol !== "https:" &&
    !(u.protocol === "http:" && isLocalHostname(u.hostname))
  ) {
    throw Error("Use HTTPS, or HTTP on localhost / 127.0.0.1 / [::1].");
  }
  return u.href;
}

/**
 * API test runner URL validator (ALLOWS query parameters like ?page=2&limit=10).
 */
export function apiTarget(input, base) {
  const raw = String(input ?? "").trim();
  if (!raw || raw.length > 2048 || /[\s\\]/.test(raw)) {
    throw Error("Enter a valid endpoint URL or path.");
  }
  const u = base && raw.startsWith("/") ? new URL(raw, base) : new URL(normalizeBaseInput(raw));
  if (u.username || u.password || u.hash) {
    throw Error("Remove embedded credentials and hash fragments.");
  }
  if (
    u.protocol !== "https:" &&
    !(u.protocol === "http:" && isLocalHostname(u.hostname))
  ) {
    throw Error("Use HTTPS, or HTTP on localhost.");
  }
  return u.href;
}

/**
 * Omnibox parser for the dedicated Fullscreen Browser branch.
 * Accepts full URLs, bare domains, localhost addresses, or search queries.
 */
export function browserTarget(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { kind: "empty", value: "" };
  const looksLikeUrl =
    /^https?:\/\//i.test(raw) ||
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(raw) ||
    (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(raw) && !raw.includes(" "));
  if (looksLikeUrl) {
    const normalized = normalizeBaseInput(raw);
    const u = new URL(normalized);
    if (!["http:", "https:"].includes(u.protocol)) {
      throw Error("Only HTTP and HTTPS URLs are supported.");
    }
    return { kind: "url", value: u.href };
  }
  return { kind: "search", value: raw };
}

export function safeNextPath(input, fallback = "/workspace") {
  const raw = String(input ?? "").trim();
  if (/[\x00-\x20]/.test(raw) || !raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return fallback;
  }
  return raw;
}

export function videoID(input) {
  const raw = String(input ?? "").trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  let u;
  try {
    u = new URL(raw.includes("://") ? raw : "https://" + raw);
  } catch {
    return "";
  }
  if (!["https:", "http:"].includes(u.protocol)) return "";
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  const [, part, second] = u.pathname.split("/");
  const id =
    host === "youtu.be"
      ? part
      : host === "youtube.com"
        ? part === "watch"
          ? u.searchParams.get("v")
          : ["shorts", "live", "embed"].includes(part)
            ? second
            : ""
        : "";
  return /^[\w-]{11}$/.test(id || "") ? id : "";
}

export function scrub(value) {
  return String(value ?? "")
    .slice(0, 650)
    .replace(
      /(authorization|cookie|password|secret|token|api[-_]?key|bearer)\b.*/gi,
      "[redacted]",
    )
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
    .replace(/[?#][^\s]*/g, "")
    .replace(/[\w-]{32,}/g, "[redacted]")
    .slice(0, 300);
}

export function safePath(value) {
  try {
    const u = new URL(value, "https://local.invalid");
    return scrub((u.hostname === "local.invalid" ? "" : u.host) + u.pathname);
  } catch {
    return "(unknown)";
  }
}

export function eventRow(x) {
  return {
    kind: scrub(x.kind || x.severity || "log").slice(0, 24),
    message: scrub(x.message || x.url || "No details"),
  };
}

export function requestRow(x) {
  const status = Number(x.status),
    ms = x.ms == null || x.ms === "" ? NaN : Number(x.ms);
  return {
    method: scrub(x.method || "GET")
      .toUpperCase()
      .slice(0, 9),
    path: safePath(x.url),
    status:
      Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0,
    ms: ms >= 0 && ms < 86400000 ? Math.round(ms) : null,
  };
}

// HAR metadata is retained without importing cookies, credentials, or arbitrary bodies.
const safeHarHeaders = headers => Object.fromEntries((Array.isArray(headers)?headers:[]).slice(0,100).filter(h=>typeof h?.name==="string").map(h=>{
  const name=h.name.slice(0,80);
  const publicHeader=/^(accept|accept-encoding|accept-language|cache-control|content-type|content-length|content-encoding|content-range|range|date|expires|last-modified|etag|vary|server|age|connection|transfer-encoding|access-control-allow-origin|strict-transport-security|x-content-type-options|sec-fetch-mode|sec-fetch-dest|sec-fetch-site)$/i.test(name);
  return [name,publicHeader?String(h.value??"").slice(0,400):"[redacted]"];
}));
function harUrl(value) {
  try { const u=new URL(value); if(!["http:","https:","ws:","wss:"].includes(u.protocol))return ""; u.username="";u.password="";u.search="";u.hash="";return scrub(u.href); }catch{return "";}
}
export function readReport(raw) {
  const d = JSON.parse(raw);
  if (Array.isArray(d?.log?.entries)) {
    const entries = d.log.entries.slice(0,500);
    const starts = entries.map(x=>Date.parse(x.startedDateTime)).filter(Number.isFinite);
    const first = starts.length ? Math.min(...starts) : null;
    const group = "har-" + Date.now() + "-" + Math.random().toString(36).slice(2,8);
    return {
      network: entries
        .slice(0, 500)
        .map((x) =>
          ({
            ...requestRow({
            url: x.request?.url,
            method: x.request?.method,
            status: x.response?.status,
            ms: x.time,
            }),
            url: harUrl(x.request?.url),
            rawType: typeof x._resourceType==="string"?x._resourceType.slice(0,35):"",
            mimeType: String(x.response?.content?.mimeType||"").slice(0,100),
            statusText: scrub(x.response?.statusText||""),
            initiator: harUrl(x._initiator?.url || x._initiator?.stack?.callFrames?.[0]?.url) || scrub(x._initiator?.type||"HAR import"),
            requestHeaders: safeHarHeaders(x.request?.headers),
            responseHeaders: safeHarHeaders(x.response?.headers),
            queryParams: (Array.isArray(x.request?.queryString)?x.request.queryString:[]).slice(0,30).map(q=>({key:scrub(q.name),value:"[redacted]"})),
            fromCache: x._fromCache===true||x._fromDiskCache===true||x._fromServiceWorker===true?true:null,
            ...(x.timings ? {timings: Object.fromEntries(
              ["blocked","dns","connect","ssl","send","wait","receive"].filter(k=>Number.isFinite(x.timings[k]) && x.timings[k]>=0).map(k=>[k,Math.round(x.timings[k])])
            )} : {}),
            ...(Number.isSafeInteger(x.response?.content?.size) && x.response.content.size>=0 ? {bytes:x.response.content.size} : {}),
            ...(x.response?.httpVersion ? {protocol:scrub(x.response.httpVersion).slice(0,24)} : {}),
            ...(first!==null && Number.isFinite(Date.parse(x.startedDateTime)) ? {startOffsetMs:Date.parse(x.startedDateTime)-first, startedDateTime:new Date(x.startedDateTime).toISOString(), timingGroup:group} : {}),
            ...(Number.isSafeInteger(x.response?._transferSize)&&x.response._transferSize>=0 ? {transferBytes:x.response._transferSize} : {}),
            source:"HAR",
          }),
        ),
      events: [],
      source: "HAR",
    };
  }
  if (Array.isArray(d?.network) && Array.isArray(d.events)) {
    return {
      network: d.network
        .slice(0, 500)
        .map((x) => requestRow({ ...x, url: x.url || x.path })),
      events: d.events.slice(0, 200).map(eventRow),
      source: "WingOS",
    };
  }
  throw Error("Select a HAR file or a WingOS JSON report.");
}

export function eligible(path, size = 0) {
  return (
    path.length <= 240 &&
    !/(?:^|\/)(?:tests?|__tests__|fixtures?|mocks?)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(path) &&
    size <= 250000 &&
    !/(^|\/)(\.|node_modules\/|dist\/|build\/|coverage\/|vendor\/)|secret|credential|token|password|private.?key/i.test(
      path,
    ) &&
    /\.[cm]?[jt]sx?$/i.test(path)
  );
}

export function analyzeCode(file, source) {
  const middleware = [];
  const routes = [],
    notes = [];
  // Node handlers sometimes strip a literal prefix before comparing path and method.
  const strippedPrefix = source.match(/\bconst\s+path\s*=\s*\w+\.pathname\.slice\(["'](\/[\w/-]*\/)["']\.length\)/)?.[1];
  const nextAppRoute = file.match(/(?:^|\/)app\/(.+?)\/route\.[cm]?[jt]s$/);
  const nextPagesApi = file.match(/(?:^|\/)pages\/(api\/.+?)\.[cm]?[jt]sx?$/);

  if (nextPagesApi) {
    routes.push({
      file: scrub(file),
      line: 1,
      method: "ANY",
      path: scrub("/" + nextPagesApi[1].replace(/\/index$/, "").replace(/\[([^\]]+)\]/g, ":$1")),
    });
  }

  for (const [i, line] of source.split("\n").entries()) {
    if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) continue;
    const location = { file: scrub(file), line: i + 1 };
    const use = line.match(/\b(?:app|router|server)\.use\s*\(\s*(?:['"][^'"]+['"]\s*,\s*)?([\w$.]+)/);
    if (use && middleware.length < 80) middleware.push({...location,name:use[1].slice(0,80)});
    const add = (method, path) => {
      if (routes.length < 120) {
        routes.push({
          ...location,
          method: method.toUpperCase(),
          path: scrub(path),
        });
      }
    };
    for (const m of line.matchAll(
      /\b(?:app|router|fastify|server)\.(get|post|put|delete|patch|head|options)\s*\(\s*['"](\/[\w\-/:.*]*)['"]/gi,
    )) {
      add(m[1], m[2]);
    }
    if (strippedPrefix) {
      const branch = line.match(/^\s*if\s*\(path\s*===\s*["']([\w/-]+)["']\s*&&\s*method\s*===\s*["'](GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)["']\s*\)/);
      if (branch) add(branch[2], strippedPrefix + branch[1]);
    }
    const next = line.match(
      /\bexport\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\b/,
    );
    if (nextAppRoute && next) {
      add(next[1], "/" + nextAppRoute[1].replace(/\[([^\]]+)\]/g, ":$1"));
    }
    if (notes.length < 25 && /\bcatch\s*(?:\([^)]*\))?\s*{\s*}/.test(line)) {
      notes.push({
        ...location,
        message: "Empty catch block can hide a failed request.",
      });
    }
  }
  const hasGuard = (re) => re.test(source);
  const findLine = (re) => {
    const lines = source.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:\/\/|\*|\/\*)/.test(lines[i])) continue;
      if (re.test(lines[i])) return i + 1;
    }
    return null;
  };
  const securitySignals = [];
  const pushSig = (id, severity, label, re) => {
    const line = findLine(re);
    if (line) securitySignals.push({ id, severity, label, file: scrub(file), line });
  };
  pushSig("dom-xss", "high", "Direct HTML injection pattern (innerHTML / dangerouslySetInnerHTML / document.write)", /\b(?:dangerouslySetInnerHTML|innerHTML\s*=|outerHTML\s*=|document\.write\s*\()/);
  pushSig("dynamic-eval", "high", "Dynamic code execution (eval / new Function)", /\b(?:eval\s*\(|new\s+Function\s*\()/);
  pushSig("sql-concat", "high", "Possible dynamic SQL query interpolation", /\.(?:query|execute)\s*\(\s*`[^`]*\$\{/);
  pushSig("weak-hash", "medium", "Weak cryptographic hash algorithm (MD5 / SHA-1)", /createHash\s*\(\s*['"](?:md5|sha1)['"]\s*\)/i);
  pushSig("wildcard-cors", "medium", "Wildcard CORS origin configuration in code", /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*['"]|origin\s*:\s*['"]\*['"]/);
  pushSig("insecure-http", "low", "Hardcoded plain HTTP external URL", /['"]http:\/\/(?!localhost|127\.0\.0\.1|\[::1\]|www\.w3\.org|schemas\.|example\.)[\w.-]+\.[a-z]{2,}/i);
  pushSig("cookie-no-flags", "medium", "Cookie setter found — verify HttpOnly, Secure & SameSite flags", /\b(?:res\.cookie|cookies\(\)\.set|Set-Cookie)\b/);
  pushSig("weak-random-token", "medium", "Math.random() used near token/key/password/otp identifier", /(?:token|secret|otp|code|password|session|key)[^\n;]{0,40}Math\.random\s*\(|Math\.random\s*\([^\n;]{0,40}(?:token|secret|otp|password|session)/i);
  const guards = routes.length
    ? {
        file: scrub(file),
        auth: hasGuard(/\b(?:requireAuth|authenticate|authorize|getSession|verifyJwt|jwt\.verify|checkAuth|auth\.api|isAdmin)\b/),
        validation: hasGuard(/\b(?:safeParse|parseAsync|zod|joi|yup|ajv|validationResult|validateRequest)\b/),
        rateLimit: hasGuard(/\b(?:rateLimit|rateLimiter|limiter|TooManyRequests|allow\()\b/),
        errorHandling: hasGuard(/\btry\s*\{/),
        cors: hasGuard(/\b(?:cors|Access-Control-Allow-Origin)\b/),
      }
    : null;
  return { routes, notes, middleware, guards, securitySignals };
}

export function matchRoute(r, row) {
  const path = row.path
    .replace(/^[^/]+/, "")
    .split("/")
    .filter(Boolean);
  const parts = r.path.split("/").filter(Boolean);
  return (
    (r.method === "ANY" || row.method === r.method) &&
    path.length === parts.length &&
    parts.every((x, i) => x.startsWith(":") || path[i] === x)
  );
}

export function insights(rows, events, code) {
  const errors = rows.filter((x) => x.status >= 400 || !x.status);
  const slow = rows.filter((x) => x.ms >= 1000);
  const js = events.filter((x) =>
    /error|exception|failed|rejection/i.test(x.kind + " " + x.message),
  );
  const findings = [];
  for (const row of errors.slice(0, 14)) {
    const reason = !row.status
      ? "The browser could not read a response. Check server status, HTTPS, CORS, redirects, or use Server Proxy mode in API & Postman."
      : row.status === 401
        ? "Unauthorized. Verify session cookies, Bearer token, or auth headers."
        : row.status === 403
          ? "Forbidden. Check CORS origin rules, CSRF checks, or user role permissions."
          : row.status === 404
            ? "Not found. Confirm the endpoint path, HTTP method, and router mount prefix."
            : row.status === 429
              ? "Rate limited. Check Retry-After header and reduce repeated requests."
              : row.status >= 500
                ? "Server error. Inspect backend logs, environment variables, and database connectivity."
                : "Client error. Validate request parameters, headers, and JSON body against the API contract.";
    const at = code.routes.find((r) => matchRoute(r, row));
    findings.push({
      severity: !row.status || row.status >= 500 ? "high" : "medium",
      title: (row.status || "Unreadable") + " · " + row.method + " " + row.path,
      detail:
        reason +
        (at ? ` Possible handler in ${at.file} line ${at.line}.` : ""),
    });
  }
  if (js.length) {
    findings.push({
      severity: "high",
      title: js.length + " console error" + (js.length === 1 ? "" : "s"),
      detail:
        js[0].message +
        " — Reproduce the first error and inspect its full stack trace.",
    });
  }
  if (slow.length) {
    findings.push({
      severity: "medium",
      title:
        slow.length +
        " slow request" +
        (slow.length === 1 ? "" : "s") +
        " (>= 1000 ms)",
      detail:
        "Inspect server processing time, database queries, and payload size.",
    });
  }
  for (const item of code.notes.slice(0, 8)) {
    findings.push({
      severity: "low",
      title: item.file + " · line " + item.line,
      detail: item.message,
    });
  }
  return {
    findings,
    summary: {
      requests: rows.length,
      failed: errors.length,
      slow: slow.length,
      errors: js.length,
      routes: code.routes.length,
      notes: code.notes.length,
      statuses: [...new Set(errors.map((x) => x.status))].slice(0, 20),
    },
  };
}
