import { randomBytes, createHmac } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isIP } from "node:net";
import pg from "pg";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

const env = process.env;
export const origin = env.BETTER_AUTH_URL || "http://localhost:3000";
const local =
  !env.VERCEL && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
const postgres = !!env.DATABASE_URL;
const canMail = !!(env.RESEND_API_KEY && env.MAIL_FROM);
export const ready =
  local ||
  !!(
    postgres &&
    env.BETTER_AUTH_SECRET?.length >= 32 &&
    /^https:\/\/[^/]+$/.test(origin)
  );
export const providers = {
  google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  github: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
  email: local || canMail,
  ai: !!(
    env.GEMINI_API_KEY && /^[a-zA-Z0-9.-]{2,80}$/.test(env.GEMINI_MODEL || "")
  ),
};

function devSecret() {
  const file = ".wingos/auth-secret";
  try {
    writeFileSync(file, randomBytes(48).toString("base64url"), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  return readFileSync(file, "utf8");
}
async function sendVerificationEmail({ user, url }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: {
      authorization: "Bearer " + env.RESEND_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [user.email],
      subject: "Verify your WingOS account",
      text:
        "Verify your email to open WingOS.\n\n" +
        url +
        "\n\nIgnore this message if you did not request an account.",
    }),
  });
  if (!response.ok) throw Error("Email delivery failed");
}

async function open(migrate) {
  if (!ready)
    throw Error("Configure the canonical URL, database and secret first");
  if (local) mkdirSync(".wingos", { recursive: true, mode: 0o700 });
  const secret = env.BETTER_AUTH_SECRET || devSecret();
  const db = postgres
    ? new pg.Pool({
        connectionString: env.DATABASE_URL,
        max: 4,
        connectionTimeoutMillis: 5000,
      })
    : new DatabaseSync(".wingos/data.sqlite");
  if (!postgres)
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;",
    );
  const options = {
    database: db,
    appName: "WingOS",
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: providers.email,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: !local,
    },
    emailVerification:
      !local && canMail
        ? {
            sendVerificationEmail,
            sendOnSignUp: true,
            autoSignInAfterVerification: true,
          }
        : undefined,
    socialProviders: {
      ...(providers.google
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
      ...(providers.github
        ? {
            github: {
              clientId: env.GITHUB_CLIENT_ID,
              clientSecret: env.GITHUB_CLIENT_SECRET,
            },
          }
        : {}),
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
    advanced: {
      useSecureCookies: !local,
      ipAddress: { ipAddressHeaders: ["x-wingos-ip"] },
    },
    rateLimit: { enabled: true, window: 60, max: 80, storage: "database" },
  };
  if (migrate || !postgres) {
    const { runMigrations } = await getMigrations(options);
    await runMigrations();
    for (const sql of [
      'CREATE TABLE IF NOT EXISTS wing_projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_owner ON wing_projects(owner,created)",
      "CREATE TABLE IF NOT EXISTS wing_limits (id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL)",
    ]) {
      if (postgres) await db.query(sql);
      else db.exec(sql);
    }
  }
  // The same positional SQL works for both engines after rewriting bind markers.
  async function query(sql, args = []) {
    if (postgres) return (await db.query(sql, args)).rows;
    const params = [];
    const statement = sql.replace(/\$(\d+)/g, (_, i) => {
      params.push(args[Number(i) - 1]);
      return "?";
    });
    return db.prepare(statement).all(...params);
  }
  async function allow(bucket, key, max, seconds = 60, now = Date.now()) {
    const id = createHmac("sha256", secret)
      .update(bucket + "|" + key)
      .digest("hex");
    const [row] = await query(
      "INSERT INTO wing_limits(id,hits,expires) VALUES ($1,1,$2) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN wing_limits.expires<=$3 THEN 1 ELSE wing_limits.hits+1 END, expires=CASE WHEN wing_limits.expires<=$3 THEN $2 ELSE wing_limits.expires END RETURNING hits",
      [id, now + seconds * 1000, now],
    );
    if (Math.random() < 0.01)
      await query("DELETE FROM wing_limits WHERE expires<=$1", [now]);
    return row.hits <= max;
  }
  return {
    query,
    allow,
    auth: betterAuth(options),
    close: () => (postgres ? db.end() : db.close()),
  };
}
export function clientIP(request) {
  // Never trust forwarded headers from clients on direct/local installations.
  const ip = env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")?.trim()
    : "";
  return ip && isIP(ip) ? ip : "127.0.0.1";
}
export function database() {
  if (!globalThis.wingDB)
    globalThis.wingDB = open(false).catch((e) => {
      delete globalThis.wingDB;
      throw e;
    });
  return globalThis.wingDB;
}
export async function migrate() {
  const conn = await open(true);
  await conn.close();
}
