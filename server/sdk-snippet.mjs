/**
 * Lightweight, privacy-first WingOS Monitoring SDK served from GET /api/sdk/wingos-sdk.js.
 * Collects ONLY authorized telemetry (errors, sanitized request timings, heartbeats, SDK version).
 * NEVER captures passwords, form values, cookies, authorization headers, or personal data.
 */
export const WINGOS_SDK_VERSION = "2.0.0";

export function buildMonitoringSdkSource() {
  return `/* WingOS Monitoring SDK v${WINGOS_SDK_VERSION} — Authorized Telemetry Only */
(function (global) {
  if (global.WingOS && global.WingOS.__initialized) return;

  function redact(str) {
    return String(str || "")
      .slice(0, 500)
      .replace(/(authorization|cookie|password|secret|token|api[-_]?key|bearer)\\b.*/gi, "[redacted]")
      .replace(/[\\w.+-]+@[\\w.-]+\\.\\w+/g, "[email]")
      .replace(/[?#][^\\s]*/g, "");
  }

  function init(config) {
    if (!config || !config.endpoint || !config.projectKey) {
      console.warn("[WingOS SDK] Missing endpoint or projectKey.");
      return;
    }
    var endpoint = String(config.endpoint).replace(/\\/+$/, "");
    var key = String(config.projectKey);
    var env = String(config.env || "production");
    var version = String(config.appVersion || "1.0.0");

    function post(path, payload) {
      try {
        fetch(endpoint + path, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-WingOS-Key": key },
          body: JSON.stringify(Object.assign({ sdkVersion: "${WINGOS_SDK_VERSION}", env: env, appVersion: version }, payload)),
          keepalive: true,
        }).catch(function () {});
      } catch (e) {}
    }

    function sendEvent(kind, message, meta) {
      post("/api/ingest/telemetry", {
        kind: kind,
        message: redact(message),
        route: meta && meta.route ? redact(meta.route) : location.pathname,
        status: meta && typeof meta.status === "number" ? meta.status : null,
        ms: meta && typeof meta.ms === "number" ? Math.round(meta.ms) : null,
      });
    }

    // Immediate authenticated handshake heartbeat
    post("/api/ingest/heartbeat", { status: "ok" });

    // Periodic heartbeat every 60s
    var timer = setInterval(function () {
      if (!document.hidden) post("/api/ingest/heartbeat", { status: "ok" });
    }, 60000);
    if (timer && timer.unref) timer.unref();

    // Runtime errors & promise rejections
    global.addEventListener("error", function (e) {
      sendEvent("error", e.message || "Uncaught error", { route: location.pathname });
    });
    global.addEventListener("unhandledrejection", function (e) {
      sendEvent("rejection", (e.reason && e.reason.message) || "Unhandled rejection", { route: location.pathname });
    });

    // Optional same-origin fetch timing hook
    if (config.captureFetch !== false && global.fetch) {
      var origFetch = global.fetch;
      global.fetch = function (input, initOpts) {
        var urlStr = typeof input === "string" ? input : (input && input.url) || "";
        if (urlStr.indexOf(endpoint + "/api/ingest/") === 0) {
          return origFetch.apply(this, arguments);
        }
        var t0 = performance.now();
        return origFetch.apply(this, arguments).then(function (res) {
          var ms = Math.round(performance.now() - t0);
          try {
            var u = new URL(urlStr, location.href);
            if (u.origin === location.origin) {
              sendEvent("request", (initOpts && initOpts.method || "GET") + " " + u.pathname, {
                route: u.pathname,
                status: res.status,
                ms: ms,
              });
            }
          } catch (e) {}
          return res;
        }).catch(function (err) {
          sendEvent("error", "Network failure: " + (err && err.message || "fetch failed"), { status: 0, ms: Math.round(performance.now() - t0) });
          throw err;
        });
      };
    }

    global.WingOS.sendEvent = sendEvent;
    global.WingOS.heartbeat = function () { post("/api/ingest/heartbeat", { status: "ok" }); };
    global.WingOS.__initialized = true;
  }

  global.WingOS = { init: init, version: "${WINGOS_SDK_VERSION}", __initialized: false };
})(typeof window !== "undefined" ? window : globalThis);
`;
}

export function buildIntegrationPrompt({ framework = "nextjs", projectName, endpointOrigin, envType = "production", hasToken = false }) {
  const safeOrigin = endpointOrigin || "https://your-wingos-server.example.com";
  const fwLabel = {
    react: "React (Vite / SPA)",
    nextjs: "Next.js (App Router)",
    node: "Node.js",
    express: "Express.js",
    generic: "JavaScript / Web App",
  }[framework] || "JavaScript App";

  return `# Integrate WingOS Monitoring SDK into ${projectName || "My Project"} (${fwLabel})

Please inspect this repository and integrate WingOS authorized telemetry safely, preserving all existing functionality.

## Configuration
- WingOS Endpoint: \`${safeOrigin}\`
- Environment: \`${envType}\`
- Auth Header: \`X-WingOS-Key\` (store the generated WingOS project token in an environment variable — NEVER hardcode or commit it)
- Required Env Var: \`${framework === "react" || framework === "nextjs" ? "NEXT_PUBLIC_WINGOS_KEY (or server-proxy recommended)" : "WINGOS_PROJECT_KEY"}\`
${hasToken ? "- A project token has been generated in WingOS Project Connection. Paste it into your local `.env` securely." : "- First generate a token in WingOS -> Project Connection, then place it in `.env`."}

## Steps to Execute
1. Inspect the repository structure and confirm the framework (${fwLabel}) and entry point.
2. Do NOT modify unrelated code or collect passwords, cookies, authorization tokens, or form values.
3. Add the telemetry integration in the entry point:
   ${
     framework === "express" || framework === "node"
       ? `- Send a startup heartbeat to \`POST ${safeOrigin}/api/ingest/heartbeat\` with header \`X-WingOS-Key: process.env.WINGOS_PROJECT_KEY\` and JSON \`{ "sdkVersion": "${WINGOS_SDK_VERSION}", "env": "${envType}", "status": "ok" }\`.
   - Add Express timing middleware that logs sanitized method, path (no query string), status code, and duration (ms) to \`POST ${safeOrigin}/api/ingest/telemetry\`.`
       : `- Load \`${safeOrigin}/api/sdk/wingos-sdk.js\` (or bundle a small telemetry helper) and call \`window.WingOS.init({ endpoint: "${safeOrigin}", projectKey: process.env.NEXT_PUBLIC_WINGOS_KEY, env: "${envType}", captureFetch: true })\` on client startup.`
   }
4. Start the application and verify that \`POST /api/ingest/heartbeat\` returns HTTP 200.
5. Check WingOS -> Project Connection to verify the status changes to **Connected** / **Receiving Telemetry**.
6. Report the exact files modified and actual verification result (or any real errors encountered).`;
}
