// Shared validation. No server fetch is made to a user-supplied URL.
export function target(input) {
  let s = String(input ?? "").trim();
  if (!s || s.length > 1800 || /[\s\\]/.test(s))
    throw Error("Enter a valid site address.");
  if (!s.includes("://"))
    s =
      (/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(s)
        ? "http://"
        : "https://") + s;
  const u = new URL(s);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.href.includes("?") ||
    u.href.includes("#")
  )
    throw Error("Remove sign-in details, query parameters and fragments.");
  if (
    u.protocol !== "https:" &&
    !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
  )
    throw Error("Use HTTPS, or HTTP on localhost.");
  return u.href;
}
export function videoID(input) {
  const raw = input.trim();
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
    ms = Number(x.ms);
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
export function readReport(raw) {
  const d = JSON.parse(raw);
  if (Array.isArray(d?.log?.entries))
    return {
      network: d.log.entries
        .slice(0, 300)
        .map((x) =>
          requestRow({
            url: x.request?.url,
            method: x.request?.method,
            status: x.response?.status,
            ms: x.time,
          }),
        ),
      events: [],
      source: "HAR",
    };
  if (Array.isArray(d?.network) && Array.isArray(d.events))
    return {
      network: d.network
        .slice(0, 300)
        .map((x) => requestRow({ ...x, url: x.url || x.path })),
      events: d.events.slice(0, 120).map(eventRow),
      source: "WingOS",
    };
  throw Error("Select a HAR file or a WingOS JSON report.");
}
export function eligible(path, size = 0) {
  return (
    path.length <= 240 &&
    size <= 250000 &&
    !/(^|\/)(\.|node_modules\/|dist\/|build\/|coverage\/|vendor\/)|secret|credential|token|password|private.?key/i.test(
      path,
    ) &&
    /\.[cm]?[jt]sx?$/i.test(path)
  );
}
export function analyzeCode(file, source) {
  const routes = [],
    notes = [];
  const page = file.match(/(?:^|\/)app\/(.+?)\/route\.[jt]s$/);
  for (const [i, line] of source.split("\n").entries()) {
    if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) continue;
    const location = { file: scrub(file), line: i + 1 };
    const add = (method, path) => {
      if (routes.length < 100)
        routes.push({
          ...location,
          method: method.toUpperCase(),
          path: scrub(path),
        });
    };
    for (const m of line.matchAll(
      /\b(?:app|router)\.(get|post|put|delete|patch|head|options)\s*\(\s*['"](\/[\w\-/:.*]*)['"]/gi,
    ))
      add(m[1], m[2]);
    const next = line.match(
      /\bexport\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\b/,
    );
    if (page && next)
      add(next[1], "/" + page[1].replace(/\[([^\]]+)\]/g, ":$1"));
    if (notes.length < 20 && /\bcatch\s*(?:\([^)]*\))?\s*{\s*}/.test(line))
      notes.push({
        ...location,
        message: "Empty catch block can hide a failed request.",
      });
  }
  return { routes, notes };
}
export function matchRoute(r, row) {
  const path = row.path
    .replace(/^[^/]+/, "")
    .split("/")
    .filter(Boolean);
  const parts = r.path.split("/").filter(Boolean);
  return (
    row.method === r.method &&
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
  for (const row of errors.slice(0, 12)) {
    const reason = !row.status
      ? "The browser could not read a response. Check the server, HTTPS, CORS and local network permissions."
      : row.status === 401
        ? "Sign in again and check how the client sends its session."
        : row.status === 403
          ? "Check whether the signed-in account can perform this action."
          : row.status === 404
            ? "Check the path, HTTP method and router mount prefix."
            : row.status === 429
              ? "Wait for the retry window and reduce repeated requests."
              : row.status >= 500
                ? "Check the server logs for this request, then verify the handler and database connection."
                : "Check the request body and required fields against the API contract.";
    const at = code.routes.find((r) => matchRoute(r, row));
    findings.push({
      title: (row.status || "Unreadable") + " · " + row.method + " " + row.path,
      detail:
        reason +
        (at
          ? " Possible handler in " + at.file + " line " + at.line + "."
          : ""),
    });
  }
  if (js.length)
    findings.push({
      title: js.length + " console error" + (js.length === 1 ? "" : "s"),
      detail:
        js[0].message +
        " — Reproduce the first error and inspect its stack in DevTools.",
    });
  if (slow.length)
    findings.push({
      title:
        slow.length +
        " request" +
        (slow.length === 1 ? "" : "s") +
        " took at least 1 second",
      detail:
        "Compare waiting time and response size in the DevTools waterfall.",
    });
  for (const item of code.notes.slice(0, 8))
    findings.push({
      title: item.file + " · line " + item.line,
      detail: item.message,
    });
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
