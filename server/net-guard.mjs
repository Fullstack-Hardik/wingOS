import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, link-local,
 * private RFC1918, carrier-grade NAT, multicast, or cloud metadata ranges.
 */
export function isPrivateOrReservedIP(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = ip.startsWith("::ffff:") ? ip.slice(7) : null;
  if (mapped && isIP(mapped) === 4) return isPrivateOrReservedIP(mapped);

  const family = isIP(ip);
  if (family === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255))
      return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & AWS/GCP/Render metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (family === 6) {
    // Fail closed for non-global IPv6, including mapped, compatible and NAT64 addresses.
    if (!/^[23][0-9a-f]{3}:/.test(ip)) return true;
    if (/^2002:|^2001:(?:0|db8):/.test(ip)) return true;
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb"))
      return true; // link-local
    if (ip.startsWith("ff")) return true; // multicast
    return false;
  }
  return true;
}

export function isLoopbackHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

/**
 * Validates an outbound URL before any server-side HTTP fetch or Playwright navigation.
 * Loopback is permitted only when allowLoopback is true (local development).
 * Cloud metadata and private LAN ranges are always blocked on hosted environments.
 */
export async function validateOutboundUrl(input, { allowLoopback = false } = {}) {
  let raw = String(input ?? "").trim();
  if (!raw || raw.length > 2048 || /[\s\\]/.test(raw)) {
    throw Error("Enter a valid HTTP or HTTPS URL.");
  }
  if (!raw.includes("://")) {
    raw = (isLoopbackHost(raw.split(/[:/]/)[0]) ? "http://" : "https://") + raw;
  }
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw Error("Enter a valid HTTP or HTTPS URL.");
  }
  if (!["http:", "https:"].includes(u.protocol)) {
    throw Error("Only HTTP and HTTPS URLs are allowed.");
  }
  if (u.username || u.password) {
    throw Error("URLs with embedded credentials are not allowed.");
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "metadata.google.internal" || host.endsWith(".internal")) {
    throw Error("Internal hostnames are blocked.");
  }
  if (isLoopbackHost(host)) {
    if (!allowLoopback) {
      throw Error(
        "Cloud servers cannot reach your computer's localhost. Run WingOS locally or use a public HTTPS URL / tunnel."
      );
    }
    return u;
  }
  if (u.protocol === "http:" && !allowLoopback) {
    // Allow plain HTTP only for public hosts if explicitly non-private IP check passes; warn via caller if needed.
  }
  if (isIP(host)) {
    if (isPrivateOrReservedIP(host)) {
      throw Error("Private, link-local, and metadata IP addresses are blocked.");
    }
    return u;
  }
  let records;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw Error("Could not resolve hostname: " + host);
  }
  if (!records.length) {
    throw Error("Hostname did not resolve to any IP address.");
  }
  for (const r of records) {
    if (isPrivateOrReservedIP(r.address)) {
      throw Error("Target hostname resolves to a blocked private or reserved IP address.");
    }
  }
  return u;
}
