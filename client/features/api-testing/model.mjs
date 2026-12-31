export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
export const bodyTypes = {
  json: "application/json",
  xml: "application/xml",
  html: "text/html",
  markdown: "text/markdown",
  yaml: "application/yaml",
  javascript: "application/javascript",
  form: "application/x-www-form-urlencoded",
  raw: "text/plain",
};
export function detectFormat(type = "", body = "") {
  const mime = type.toLowerCase();
  if (mime.includes("bson")) return "BSON";
  if (mime.includes("json")) return "JSON";
  if (mime.includes("html")) return "HTML";
  if (mime.includes("xml") || mime.includes("svg")) return "XML";
  if (mime.includes("yaml")) return "YAML";
  if (mime.includes("javascript")) return "JavaScript";
  if (mime.includes("markdown")) return "Markdown";
  if (/^\s*[{[]/.test(body)) return "JSON";
  if (/^\s*<(?:!doctype html|html|body|div|h1)\b/i.test(body)) return "HTML";
  if (/^\s*</.test(body)) return "XML";
  if (/^#{1,6}\s/m.test(body)) return "Markdown";
  return "Raw";
}

export function treeFor(files) {
  const root = new Map();
  for (const file of files) {
    const parts = file.path?.split("/").filter(Boolean);
    if (!parts?.length) continue;
    let parent = root;
    for (const name of parts.slice(0, -1)) {
      if (!(parent.get(name) instanceof Map)) parent.set(name, new Map());
      parent = parent.get(name);
    }
    if (!(parent.get(parts.at(-1)) instanceof Map)) parent.set(parts.at(-1), file);
  }
  return root;
}

// Strictly scope suggestions to the active project's origin + source-discovered routes.
export function endpoints(routes, traffic, history, collections, base, sourceOnly = false) {
  const unique = new Map();
  let projectOrigin = "";
  try {
    if (base) projectOrigin = new URL(base).origin;
  } catch {}

  function matchesProject(resolved) {
    if (!projectOrigin || resolved.startsWith("{{BASE_URL}}")) return true;
    try {
      return new URL(resolved).origin === projectOrigin;
    } catch {
      return false;
    }
  }

  function add(method, address, source, requireSameOrigin = false) {
    method = String(method || "GET").toUpperCase();
    if (!METHODS.includes(method) || typeof address !== "string" || !address.trim()) return;
    let url = address.split(/[?#]/)[0];
    if (!url || url.startsWith("//") || url.includes("\\") || url.includes("@")) return;
    try {
      if (url.startsWith("/") && !base) url = "{{BASE_URL}}" + url;
      else if (!url.includes("{{")) {
        const value = new URL(url, base || undefined);
        if (!/^https?:$/.test(value.protocol)) return;
        url = value.href.replace(/%7B([\w.-]+)%7D/gi, "{$1}");
      }
    } catch {
      return;
    }
    if (requireSameOrigin && !matchesProject(url)) return;
    const key = method + " " + url;
    if (!unique.has(key)) unique.set(key, { method, url, source });
  }

  routes.forEach((r) => {
    const any = ["ANY", "ALL", "*"].includes(r.method);
    add(any ? "GET" : r.method, r.path, any ? "ANY route" : r.file || "Code", false);
  });
  traffic
    .filter((r) => r.resourceType === "Fetch/XHR" && r.source !== "API Testing")
    .forEach((r) => add(r.method, r.url, "Network", true));
  if (!sourceOnly) {
    collections.forEach((r) => add(r.method, r.url, "Saved", true));
    history.forEach((r) => add(r.method, r.url, "Project history", true));
    if (base) add("GET", base, "Project");
  }
  return [...unique.values()];
}

export function arraySources(value) {
  if (Array.isArray(value)) return [{ key: "root", label: `Root array (${value.length})`, list: value }];
  if (!value || typeof value !== "object") return [];
  const found = [];
  for (const [k, v] of Object.entries(value)) {
    if (Array.isArray(v)) found.push({ key: k, label: `${k} (${v.length})`, list: v });
  }
  return found;
}

export function rowsFor(value) {
  if (!Array.isArray(value) && value && typeof value === "object") {
    const nested = Object.values(value).find((v) => Array.isArray(v) && v.length);
    if (nested) value = nested;
  }
  const list = Array.isArray(value) ? value : [value];
  const rows = list.slice(0, 500).map((item) => (item && typeof item === "object" ? item : { value: item }));
  const keys = [...new Set(rows.flatMap(Object.keys))].slice(0, 50);
  const numeric = keys.filter((k) => rows.some((row) => Number.isFinite(row[k])));
  return { rows, keys, numeric, total: list.length };
}

export function bytesText(encoded, hex) {
  const data = atob(encoded);
  if (!hex) return encoded;
  const lines = [];
  for (let i = 0; i < data.length; i += 16) {
    const bytes = Array.from(data.slice(i, i + 16), (c) => c.charCodeAt(0).toString(16).padStart(2, "0"));
    lines.push(i.toString(16).padStart(6, "0") + "   " + bytes.join(" "));
  }
  return lines.join("\n");
}

export function pathKeys(url) {
  return [
    ...new Set(
      Array.from(
        url.split(/[?#]/)[0].matchAll(/\/(?:\:([\w.-]+)|\{([\w.-]+)\}|\[([\w.-]+)\])(?=\/|$)/g),
        (m) => m[1] || m[2] || m[3],
      ),
    ),
  ];
}
export function fillPath(url, values) {
  return url.replace(/\/(?:\:([\w.-]+)|\{([\w.-]+)\}|\[([\w.-]+)\])(?=\/|[?#]|$)/g, (all, a, b, c) => {
    const key = a || b || c;
    const value = Object.hasOwn(values, key) ? values[key] : "";
    return value && value !== "." && value !== ".." ? "/" + encodeURIComponent(value) : all;
  });
}

export function parseChecks(source) {
  return source
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((line) => {
      const match = line.match(/^(status|ms_below|contains|exists)\s+(.+)$/);
      if (!match || (["status", "ms_below"].includes(match[1]) && !/^\d+$/.test(match[2])))
        throw Error("Invalid test. Use status, ms_below, contains or exists followed by a value.");
      return {
        type: { status: "status_equals", ms_below: "time_lt", contains: "body_contains", exists: "json_exists" }[
          match[1]
        ],
        target: match[2],
      };
    });
}

// Keep credentials in the outgoing request only. Never put values in validation errors.
export function applyAuthorization(headers, type, name, value){
  if(type==="none")return;
  const key=type==="apikey"?name.trim():"Authorization";
  const token=value.trim();
  if(!token||!key||/\{\{/.test(key+token))throw Error("Fill in the credential and resolve its variables in Authorization.");
  if(!/^[a-zA-Z0-9!#$%&'*+.^_|~-]+$/.test(key)||/[\r\n]/.test(token))throw Error("Check the header name and remove line breaks.");
  if(Object.keys(headers).some(k=>k.toLowerCase()===key.toLowerCase()))throw Error("Duplicate authorization header. Use Headers or Authorization once.");
  if(type==="basic"&&!token.includes(":"))throw Error("Use username:password for Basic authorization.");
  headers[key]=type==="basic"?"Basic "+btoa(String.fromCharCode(...new TextEncoder().encode(token))):type==="bearer"?"Bearer "+token:token;
}
