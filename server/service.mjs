// Render runs both npm commands from server/. Keep standalone API development intact.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.argv[2] === "build") {
  if (process.env.RENDER) {
    const root = fileURLToPath(new URL("../", import.meta.url));
    execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "client", "--webpack"], {
      cwd: root,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: "production",
        RENDER: "true",
        API_URL: "http://127.0.0.1:4001",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    });
  }
} else if (process.env.RENDER) {
  process.env.BACKEND_PORT = "4001";
  await import("./start-all.mjs");
} else {
  await import("./index.mjs");
}
