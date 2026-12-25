/**
 * Target Ownership Verification & SSRF/Redirect/DNS-rebinding Security Guard.
 * Supports:
 * - HTTP well-known file: https://<origin>/.well-known/wingos-verify.txt
 * - DNS TXT record:       _wingos-verify.<hostname>
 * - Local runner mode:    ONLY permitted for loopback targets when WingOS runs locally (local === true)
 */
import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { local } from "../../../db.mjs";
import { validateOutboundUrl, isLoopbackHost, isPrivateOrReservedIP } from "../../../net-guard.mjs";

export function generateVerificationToken() {
  return `wingos-verify=${randomBytes(16).toString("hex")}`;
}

export function normalizeOrigin(rawUrl) {
  const u = new URL(rawUrl);
  return u.origin.toLowerCase();
}

export async function verifyTargetOwnership(rawUrl, method, expectedToken) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const origin = safe.origin.toLowerCase();
  const host = safe.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (method === "local") {
    if (!local) {
      throw Error(
        "Localhost traffic testing is blocked on hosted cloud workers. Run WingOS locally with the Local Runner to test localhost targets.",
      );
    }
    if (!isLoopbackHost(host)) {
      throw Error("Local verification applies only to localhost / 127.0.0.1 / [::1]. Use HTTP or DNS verification for remote origins.");
    }
    return {
      verified: true,
      method: "local",
      origin,
      host,
      evidence: `Verified local loopback target (${origin}) inside local runner environment.`,
      verifiedAt: Date.now(),
    };
  }

  if (!expectedToken || !expectedToken.startsWith("wingos-verify=")) {
    throw Error("Generate a verification token first before verifying target ownership.");
  }

  if (method === "http") {
    const wellKnownUrl = `${safe.origin}/.well-known/wingos-verify.txt`;
    const checked = await validateOutboundUrl(wellKnownUrl, { allowLoopback: local });
    const res = await fetch(checked.href, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "WingOS-Verifier/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status < 200 || res.status >= 300) {
      throw Error(`HTTP verification failed: GET /.well-known/wingos-verify.txt returned HTTP ${res.status}.`);
    }
    const text = (await res.text()).slice(0, 4096);
    if (!text.includes(expectedToken)) {
      throw Error("HTTP verification file did not contain the expected WingOS verification token.");
    }
    return {
      verified: true,
      method: "http",
      origin,
      host,
      evidence: `Token matched at ${wellKnownUrl} (HTTP ${res.status}).`,
      verifiedAt: Date.now(),
    };
  }

  if (method === "dns") {
    if (isLoopbackHost(host)) {
      throw Error("DNS TXT verification is unavailable for localhost. Use local runner mode.");
    }
    const txtHost = `_wingos-verify.${host}`;
    const records = await resolveTxt(txtHost).catch(() => []);
    const flat = records.map((parts) => parts.join("").trim());
    if (!flat.some((val) => val.includes(expectedToken))) {
      throw Error(`DNS TXT verification failed: no matching token found at ${txtHost}.`);
    }
    return {
      verified: true,
      method: "dns",
      origin,
      host,
      evidence: `Token matched DNS TXT record at ${txtHost}.`,
      verifiedAt: Date.now(),
    };
  }

  throw Error("Unsupported verification method.");
}

/**
 * Checks whether a subrequest URL should be allowed during a traffic test.
 * Enforces origin restriction unless third-party requests are explicitly authorized,
 * and always blocks private/metadata IPs on public workers.
 */
export function shouldAllowTrafficSubrequest(reqUrl, targetOrigin, { allowThirdParty = false, allowLoopback = local } = {}) {
  try {
    const u = new URL(reqUrl);
    if (["data:", "blob:"].includes(u.protocol)) return { allow: true };
    if (!["http:", "https:", "ws:", "wss:"].includes(u.protocol)) return { allow: false, reason: "protocol" };
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "metadata.google.internal" || host.endsWith(".internal")) {
      return { allow: false, reason: "internal-host" };
    }
    if (isLoopbackHost(host)) {
      if (!allowLoopback) return { allow: false, reason: "loopback-blocked" };
    } else if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) {
      if (isPrivateOrReservedIP(host)) return { allow: false, reason: "private-ip" };
    }
    const isSameOrigin = u.origin.toLowerCase() === targetOrigin.toLowerCase();
    if (!isSameOrigin && !allowThirdParty) {
      return { allow: false, reason: "third-party-blocked" };
    }
    return { allow: true };
  } catch {
    return { allow: false, reason: "invalid-url" };
  }
}
