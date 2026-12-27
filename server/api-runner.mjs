import { request as http } from "node:http";
import { request as https } from "node:https";
import { lookup } from "node:dns";
import { isPrivateOrReservedIP, validateOutboundUrl } from "./net-guard.mjs";

const blocked = new Set(("host connection content-length cookie transfer-encoding upgrade expect te trailer " +
  "forwarded via proxy-authorization proxy-connection accept-encoding x-real-ip").split(" "));
const active = new Map();
let running = 0;

export async function withSlot(owner, task) {
  const count = active.get(owner) || 0;
  if (count >= 2 || running >= 8) {
    throw Object.assign(Error("Request runner busy. Try again shortly."), { status: 429 });
  }
  running++;
  active.set(owner, count + 1);
  try {
    return await task();
  } finally {
    running--;
    const left = active.get(owner) - 1;
    if (left) active.set(owner, left);
    else active.delete(owner);
  }
}

// Recheck the exact address used by the socket. Keep the original TLS hostname.
function publicLookup(host, options, callback) {
  lookup(host, options, (error, address, family) => {
    if (error) return callback(error);
    const rows = options.all ? address : [{ address }];
    if (!rows.length || rows.some(row => isPrivateOrReservedIP(row.address))) {
      return callback(Error("Blocked destination"));
    }
    callback(null, address, family);
  });
}

export async function executeServerApiRequest({ url, method, headers = {}, body }, { local = false, signal } = {}) {
  const start = performance.now();
  const deadline = AbortSignal.timeout(15000);
  const abort = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const safe = await validateOutboundUrl(url, { allowLoopback: local });
  const clean = Object.create(null);
  let size = 0;
  for (const [name, value] of Object.entries(headers)) {
    const key = name.toLowerCase();
    if (blocked.has(key) || /^(x-forwarded-|proxy-|sec-)/.test(key)) continue;
    size += Buffer.byteLength(name + value) + 4;
    if (size > 16384 || value.length > 4096 || key in clean || /[^\t\x20-\x7e\x80-\xff]/.test(value))
      throw Error("Check header size, duplicate names and characters.");
    clean[key] = value;
  }
  clean["accept-encoding"] = "identity";
  const payload = method === "GET" || method === "HEAD" ? undefined : body;
  if (payload && !clean["content-type"]) clean["content-type"] = "application/json";
  const send = safe.protocol === "https:" ? https : http;
  try {
    const response = await new Promise((resolve, reject) => {
      const req = send(safe, { method, headers: clean, signal: abort, agent: false,
        lookup: local && safe.hostname === "localhost" ? lookup : publicLookup,
        maxHeaderSize: 16384 }, resolve);
      req.on("error", reject);
      req.end(payload);
    });

    const contentType = response.headers["content-type"] || "";
    const visible = Object.fromEntries(Object.entries(response.headers)
      .filter(([key]) => !/^(set-cookie2?|authorization|proxy-authorization)$/i.test(key))
      .map(([key, value]) => [key, String(value).slice(0, 400)]));
    const binary = contentType && !/text\/|json|xml|javascript|svg|yaml|markdown|urlencoded/i.test(contentType);
    const omitted =
      (response.headers["content-encoding"] || "identity") !== "identity";
    let limited = false;
    const preview = Buffer.alloc(65536);
    let used = 0;
    try {
      if (!omitted) for await (const chunk of response) {
        const n = chunk.copy(preview, used);
        used += n;
        if (n < chunk.length) { limited = true; break; }
      }
    } finally { response.destroy(); }
    const status = response.statusCode;
    const rawLocation = response.headers["location"];
    let redirect = null;
    if (status >= 300 && status < 400 && status !== 304) {
      let resolvedLocation = null;
      if (rawLocation) {
        try { resolvedLocation = new URL(String(rawLocation), safe.href).href; } catch { resolvedLocation = String(rawLocation); }
      }
      redirect = {
        status,
        originalUrl: safe.href,
        location: rawLocation ? String(rawLocation).slice(0, 1024) : null,
        resolvedLocation: resolvedLocation ? resolvedLocation.slice(0, 1024) : null,
        followed: false,
      };
    }
    return { url: safe.href, method, status, ms:Math.round(performance.now()-start), contentType,
      headers: visible, redirect, bytes: omitted ? null : used,
      ...(binary && !omitted ? {encoding:"base64", body:preview.toString("base64",0,used)}
        : {encoded:omitted ? "" : preview.toString("base64",0,used),body:omitted ? "" : preview.toString("utf8",0,used)}), limited, omitted };
  } catch {
    const timeout = deadline.aborted;
    throw Object.assign(Error(timeout ? "Target timed out." : "Target connection failed."), { status: timeout ? 504 : 502 });
  }
}
