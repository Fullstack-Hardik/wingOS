/**
 * Real TLS/SSL certificate inspector using node:tls (zero external APIs).
 */
import tls from "node:tls";
import { validateOutboundUrl } from "../../net-guard.mjs";
import { local } from "../../db.mjs";

export async function inspectSslCertificate(rawUrl) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  if (safe.protocol !== "https:") {
    return {
      applicable: false,
      protocol: safe.protocol,
      reason: "Target uses HTTP rather than HTTPS — no TLS certificate present.",
    };
  }
  const port = Number(safe.port) || 443;
  const host = safe.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
        timeout: 6000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const protocol = socket.getProtocol();
          const authorized = socket.authorized;
          const authError = socket.authorizationError || null;
          socket.end();
          if (!cert || !Object.keys(cert).length) {
            return resolve({ applicable: true, valid: false, error: "No peer certificate returned." });
          }
          const validFrom = cert.valid_from ? new Date(cert.valid_from).getTime() : null;
          const validTo = cert.valid_to ? new Date(cert.valid_to).getTime() : null;
          const daysRemaining = validTo ? Math.floor((validTo - Date.now()) / (1000 * 60 * 60 * 24)) : null;
          resolve({
            applicable: true,
            valid: authorized && (daysRemaining == null || daysRemaining > 0),
            authorized,
            authorizationError: authError ? String(authError) : null,
            protocol: protocol || null,
            issuer: cert.issuer?.O || cert.issuer?.CN || "Unknown",
            subject: cert.subject?.CN || host,
            validFrom,
            validTo,
            daysRemaining,
          });
        } catch (err) {
          socket.destroy();
          resolve({ applicable: true, valid: false, error: err.message });
        }
      },
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ applicable: true, valid: false, error: "TLS handshake timed out." });
    });
    socket.on("error", (err) => {
      socket.destroy();
      resolve({ applicable: true, valid: false, error: err.message });
    });
  });
}
