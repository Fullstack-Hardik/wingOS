import { randomUUID } from "node:crypto";

const reports = new Map();
const ttl = 5 * 60_000;
const limit = 3 * 1024 * 1024;

export function keepReport(owner, html) {
  if (!owner || owner === "anon" || typeof html !== "string" || !html || Buffer.byteLength(html) > limit) return null;
  while (reports.size >= 6) reports.delete(reports.keys().next().value);
  const id = randomUUID();
  reports.set(id, { owner, html, expires: Date.now() + ttl });
  setTimeout(() => reports.delete(id), ttl).unref();
  return id;
}

export function readReport(owner, id) {
  const entry = reports.get(id);
  return entry && entry.owner === owner && entry.expires > Date.now() ? entry.html : null;
}
