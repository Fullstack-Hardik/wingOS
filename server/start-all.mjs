import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SERVER_DIR, "..");
const CLIENT_DIR = resolve(ROOT_DIR, "client");

const publicPort = Number(process.env.PORT || 3000);
const backendPort = Number(process.env.BACKEND_PORT || 4001);
const frontendPort = Number(process.env.FRONTEND_PORT || (publicPort === 3001 ? 3002 : 3001));
const backendUrl = `http://127.0.0.1:${backendPort}`;

// Load server/.env locally if it exists (Render injects env vars directly).
const serverEnvFile = resolve(SERVER_DIR, ".env");
const serverArgs = existsSync(serverEnvFile)
  ? [`--env-file=${serverEnvFile}`, resolve(SERVER_DIR, "index.mjs")]
  : [resolve(SERVER_DIR, "index.mjs")];

let backendReady = false;

const backend = spawn(process.execPath, serverArgs, {
  cwd: SERVER_DIR,
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: String(backendPort),
    HOST: "127.0.0.1",
  },
});

const nextBin = existsSync(resolve(ROOT_DIR, "node_modules/next/dist/bin/next"))
  ? resolve(ROOT_DIR, "node_modules/next/dist/bin/next")
  : resolve(CLIENT_DIR, "node_modules/next/dist/bin/next");

const frontend = spawn(
  process.execPath,
  [nextBin, "start", "-H", "127.0.0.1", "-p", String(frontendPort)],
  {
    cwd: CLIENT_DIR,
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "production",
      RENDER: process.env.RENDER,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_GOOGLE_SEARCH_ENGINE_ID: process.env.NEXT_PUBLIC_GOOGLE_SEARCH_ENGINE_ID,
      PORT: String(frontendPort),
      API_URL: backendUrl,
    },
  },
);

function pipeTo(req, res, targetPort, isApi) {
  const headers = { ...req.headers };
  headers["x-forwarded-host"] = headers["x-forwarded-host"] || req.headers.host || "";
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: targetPort,
      path: req.url,
      method: req.method,
      headers,
    },
    (upRes) => {
      // Preserve streaming / SSE headers without buffering.
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (isApi) {
      res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          error: backendReady
            ? "WingOS backend temporarily unreachable. Please retry."
            : "WingOS backend is still starting up. Please retry in a few seconds.",
        }),
      );
    } else {
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("WingOS frontend is starting up. Please refresh.");
    }
  });
  req.pipe(upstream);
}

// Unified single-port HTTP gateway: routes /health and /api/* directly to Node backend
// (bypassing Next.js rewrite buffering & build-time API_URL baking issues) and UI routes to Next.js.
const gateway = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  const isBackend = urlPath === "/health" || urlPath.startsWith("/api/");
  pipeTo(req, res, isBackend ? backendPort : frontendPort, isBackend);
});

gateway.listen(publicPort, "0.0.0.0", () => {
  console.log(
    `[WingOS] Gateway listening on 0.0.0.0:${publicPort} (/api/* & /health -> :${backendPort}, UI -> :${frontendPort})`,
  );
});

async function waitForBackend(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        backendReady = true;
        console.log(`[WingOS] Backend ready on :${backendPort}`);
        return true;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  console.warn("[WingOS] Backend health check timed out after 30s.");
  return false;
}

waitForBackend(`${backendUrl}/health`);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  gateway.close(() => {});
  backend.kill("SIGTERM");
  frontend.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1500).unref();
}

process.on("SIGTERM", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));

backend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[WingOS] Backend exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});

frontend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[WingOS] Frontend exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});
