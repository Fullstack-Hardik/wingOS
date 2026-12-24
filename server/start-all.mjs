import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SERVER_DIR, "..");
const CLIENT_DIR = resolve(ROOT_DIR, "client");

const publicPort = String(process.env.PORT || 3000);
const backendPort = String(process.env.BACKEND_PORT || 4000);
const backendUrl = `http://127.0.0.1:${backendPort}`;

// Load server/.env locally if it exists (Render injects env vars directly).
const serverEnvFile = resolve(SERVER_DIR, ".env");
const serverArgs = existsSync(serverEnvFile)
  ? [`--env-file=${serverEnvFile}`, resolve(SERVER_DIR, "index.mjs")]
  : [resolve(SERVER_DIR, "index.mjs")];

const backend = spawn(process.execPath, serverArgs, {
  cwd: SERVER_DIR,
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: backendPort,
    HOST: "127.0.0.1",
  },
});

async function waitForBackend(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const backendReady = await waitForBackend(`${backendUrl}/health`);
if (!backendReady) {
  console.warn("[WingOS] Backend health check timed out; starting frontend anyway.");
}

const nextBin = existsSync(resolve(ROOT_DIR, "node_modules/next/dist/bin/next"))
  ? resolve(ROOT_DIR, "node_modules/next/dist/bin/next")
  : resolve(CLIENT_DIR, "node_modules/next/dist/bin/next");

const frontend = spawn(
  process.execPath,
  [nextBin, "start", "-H", "0.0.0.0", "-p", publicPort],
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
      PORT: publicPort,
      API_URL: backendUrl,
    },
  },
);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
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

console.log(
  `[WingOS] Launching backend on 127.0.0.1:${backendPort} and frontend on 0.0.0.0:${publicPort}`,
);
