import { checkpoints } from "./audit-checkpoints.mjs";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isIP } from "node:net";
import pg from "pg";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const env = process.env;
const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const WINGOS_DIR = env.WINGOS_DATA_DIR || join(SERVER_DIR, ".wingos");
const rawOrigin =
  env.BETTER_AUTH_URL ||
  env.CLIENT_ORIGIN?.split(",")[0]?.trim() ||
  env.RENDER_EXTERNAL_URL ||
  "http://localhost:3000";
export const origin = rawOrigin.trim().replace(/\/+$/, "");

const isHosted = Boolean(
  env.VERCEL ||
    env.RENDER ||
    env.RENDER_EXTERNAL_URL ||
    (env.NODE_ENV === "production" && /^https:\/\//i.test(origin)),
);
export const local =
  !isHosted && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);

const mongoUri =
  env.MONGODB_URI ||
  (/^mongodb(\+srv)?:\/\//i.test(env.DATABASE_URL || "")
    ? env.DATABASE_URL
    : "");
const postgresUri =
  env.DATABASE_URL && !/^mongodb(\+srv)?:\/\//i.test(env.DATABASE_URL)
    ? env.DATABASE_URL
    : "";

export const dbMode = mongoUri
  ? "mongodb"
  : postgresUri
    ? "postgres"
    : local
      ? "sqlite"
      : "unconfigured";

export const missingAuth = [];
if (dbMode === "unconfigured") {
  missingAuth.push("DATABASE_URL (Postgres) or MONGODB_URI (MongoDB)");
}
if (!local && !(env.BETTER_AUTH_SECRET && env.BETTER_AUTH_SECRET.trim().length >= 32)) {
  missingAuth.push("BETTER_AUTH_SECRET (minimum 32 characters)");
}
if (!local && (!URL.canParse(origin) || new URL(origin).origin !== origin || !origin.startsWith("https://"))) {
  missingAuth.push("BETTER_AUTH_URL (exact HTTPS origin, no trailing slash)");
}
export const ready = missingAuth.length === 0;

export const trustedOrigins = (() => {
  const list = new Set([origin]);
  if (env.RENDER_EXTERNAL_URL) {
    const r = env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, "");
    if (r && URL.canParse(r)) list.add(new URL(r).origin);
  }
  if (env.CLIENT_ORIGIN) {
    for (const part of env.CLIENT_ORIGIN.split(",")) {
      const cleaned = part.trim().replace(/\/+$/, "");
      if (cleaned && (local || (cleaned.startsWith("https://") && URL.canParse(cleaned) && new URL(cleaned).origin === cleaned))) {
        list.add(new URL(cleaned).origin);
      }
    }
  }
  if (local) {
    try {
      const u = new URL(origin);
      const port = u.port ? ":" + u.port : "";
      for (const h of ["localhost", "127.0.0.1", "[::1]"]) {
        list.add(`${u.protocol}//${h}${port}`);
      }
    } catch {}
  }
  return [...list];
})();

export function isAllowedOrigin(reqOrigin) {
  if (!reqOrigin || typeof reqOrigin !== "string") return false;
  try {
    const normalized = new URL(reqOrigin.trim()).origin;
    return trustedOrigins.some((o) => o.toLowerCase() === normalized.toLowerCase());
  } catch {
    return false;
  }
}

export const googleSearchEngineId =
  env.GOOGLE_SEARCH_ENGINE_ID?.trim() || "73a4d030d06bf404f";

export const providers = {
  // Optional OAuth providers
  google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),

  // Groq Dual-Agent AI (Planner + Writer — NO Gemini)
  groqPlanner: Boolean(env.GROQ_PLANNER_API_KEY),
  groqWriter: Boolean(env.GROQ_WRITER_API_KEY),
  ai: Boolean(env.GROQ_PLANNER_API_KEY || env.GROQ_WRITER_API_KEY),

  // RapidAPI: Real-Time World/Tech News + Postman Hub
  news: Boolean(env.RAPIDAPI_KEY),
  postman: Boolean(env.RAPIDAPI_KEY),

  // WingOS Browser: Google Programmable Search Engine (cx) + remote Chromium optional
  googleSearch: Boolean(googleSearchEngineId),
  browserWs: Boolean(env.BROWSER_WS_ENDPOINT),

  // WingOS YouTube Branch
  youtubeData: Boolean(env.YOUTUBE_DATA_API_KEY),
  youtubeDownload: Boolean(env.YOUTUBE_DOWNLOAD_API_KEY),
  youtubeDownloadReady: Boolean(
    env.YOUTUBE_DOWNLOAD_API_KEY && env.YOUTUBE_DOWNLOAD_API_URL,
  ),
};

function devSecret() {
  mkdirSync(WINGOS_DIR, { recursive: true, mode: 0o700 });
  const file = join(WINGOS_DIR, "auth-secret");
  try {
    writeFileSync(file, randomBytes(48).toString("base64url"), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  return readFileSync(file, "utf8").trim();
}

function buildAuthOptions(databaseAdapter, secret) {
  return {
    database: databaseAdapter,
    appName: "WingOS",
    baseURL: origin,
    secret,
    trustedOrigins,
    emailAndPassword: { enabled: false },
    onAPIError: { errorURL: origin + "/login" },
    socialProviders: {
      ...(providers.google
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
              prompt: "select_account",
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
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        requireLocalEmailVerified: true,
        allowDifferentEmails: false,
        // No provider may bypass the incoming email verification check.
        trustedProviders: [],
      },
    },
    advanced: {
      useSecureCookies: !local,
      ipAddress: { ipAddressHeaders: ["x-wingos-ip"] },
    },
    rateLimit: { enabled: true, window: 60, max: 120, storage: "database" },
  };
}

function normalizeProjectRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    repo: row.repo || "",
    envType: row.env_type || row.envType || "local",
    description: row.description || "",
    created: Number(row.created || Date.now()),
    updated: Number(row.updated || row.created || Date.now()),
  };
}

async function openMongo(secret) {
  let mongodb, mongoAdapterMod;
  try {
    const mongoPkg = "mongodb";
    const adapterPkg = "better-auth/adapters/mongodb";
    mongodb = await import(/* webpackIgnore: true */ mongoPkg);
    mongoAdapterMod = await import(/* webpackIgnore: true */ adapterPkg);
  } catch {
    throw Error(
      "MongoDB driver not installed. Run `npm install mongodb` to use MONGODB_URI, or provide a Postgres DATABASE_URL.",
    );
  }
  const client = new mongodb.MongoClient(mongoUri, {
    maxPoolSize: 8,
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await client.connect();
  } catch (error) {
    // Report only driver codes and categories. Connection messages may contain secrets.
    const kinds = new Set([error.name]);
    for (const server of error.reason?.servers?.values?.() || []) {
      const problem = server.error;
      if (!problem) continue;
      kinds.add(problem.name);
      if (/tls|ssl/i.test(problem.message)) kinds.add("TLS");
      if (/timed? ?out/i.test(problem.message)) kinds.add("timeout");
      if (problem.cause?.code) kinds.add(problem.cause.code);
    }
    console.error("MongoDB connect failed", ...[...kinds, error.code].filter(k => /^[A-Za-z0-9_]{1,64}$/.test(String(k ?? ""))));
    await client.close();
    throw error;
  }
  const dbName = env.MONGODB_DB || "wingos";
  const mdb = client.db(dbName);
  const jobStore = mdb.collection("wing_audit_checkpoints");
  await jobStore.createIndex({expiresAt:1},{expireAfterSeconds:0});
  const projectsCol = mdb.collection("wing_projects");
  const reportsCol = mdb.collection("wing_reports");
  const limitsCol = mdb.collection("wing_limits");
  const connectionsCol = mdb.collection("wing_connections");
  const telemetryCol = mdb.collection("wing_telemetry");
  const monitorsCol = mdb.collection("wing_monitors");
  const verifiedCol = mdb.collection("wing_verified_targets");
  const trafficTestsCol = mdb.collection("wing_traffic_tests");
  const trafficSamplesCol = mdb.collection("wing_traffic_samples");
  const auditLogsCol = mdb.collection("wing_audit_logs");

  await Promise.all([
    mdb.collection("user").createIndex({ email: 1 }, { unique: true }),
    mdb.collection("session").createIndex({ token: 1 }, { unique: true }),
    mdb.collection("session").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    mdb.collection("account").createIndex({ providerId: 1, accountId: 1 }, { unique: true }),
    projectsCol.createIndex({ owner: 1, updated: -1, created: -1 }),
    projectsCol.createIndex({ owner: 1, created: -1 }),
    projectsCol.createIndex({ id: 1 }, { unique: true }),
    reportsCol.createIndex({ owner: 1, projectId: 1, created: -1 }),
    reportsCol.createIndex({ owner: 1, created: -1 }),
    connectionsCol.createIndex({ owner: 1, projectId: 1 }, { unique: true }),
    connectionsCol.createIndex({ tokenHash: 1 }, { unique: true }),
    telemetryCol.createIndex({ owner: 1, projectId: 1, created: -1 }),
    monitorsCol.createIndex({ owner: 1, projectId: 1, created: -1 }),
    verifiedCol.createIndex({ owner: 1, projectId: 1, origin: 1 }, { unique: true }),
    trafficTestsCol.createIndex({ owner: 1, projectId: 1, created: -1 }),
    trafficTestsCol.createIndex({ id: 1 }, { unique: true }),
    trafficSamplesCol.createIndex({ owner: 1, testId: 1, created: -1 }),
    auditLogsCol.createIndex({ owner: 1, created: -1 }),
    reportsCol.createIndex({ id: 1 }, { unique: true }),
    limitsCol.createIndex({ id: 1 }, { unique: true }),
  ]).catch(async error => {
    await client.close();
    throw error;
  });

  const options = buildAuthOptions(
    mongoAdapterMod.mongodbAdapter(mdb, { client }),
    secret,
  );

  async function allow(bucket, key, max, seconds = 60, now = Date.now()) {
    const id = createHmac("sha256", secret)
      .update(bucket + "|" + key)
      .digest("hex");
    // Calculate expiry and increment in one operation, including concurrent first hits.
    const expired = { $lte: [{ $ifNull: ["$expires", 0] }, now] };
    const res = await limitsCol.findOneAndUpdate({ id }, [{ $set: {
      hits: { $cond: [expired, 1, { $add: ["$hits", 1] }] },
      expires: { $cond: [expired, now + seconds * 1000, "$expires"] },
    } }], { upsert: true, returnDocument: "after", updatePipeline: true });
    if (Math.random() < 0.01) {
      await limitsCol.deleteMany({ expires: { $lte: now } });
    }
    return (res?.hits ?? 1) <= max;
  }

  return {
    auditJobs: checkpoints(jobStore),
    allow,
    auth: betterAuth(options),
    projects: {
      async list(owner) {
        const docs = await projectsCol
          .find({ owner })
          .sort({ updated: -1, created: -1 })
          .limit(100)
          .toArray();
        return docs.map(normalizeProjectRow);
      },
      async get(owner, id) {
        const doc = await projectsCol.findOne({ owner, id });
        return normalizeProjectRow(doc);
      },
      async create(owner, data) {
        const count = await projectsCol.countDocuments({ owner });
        if (count >= 100) return null;
        const now = Date.now();
        const doc = {
          id: data.id,
          owner,
          name: data.name,
          url: data.url,
          repo: data.repo || "",
          envType: data.envType || "local",
          description: data.description || "",
          created: now,
          updated: now,
        };
        await projectsCol.insertOne(doc);
        return normalizeProjectRow(doc);
      },
      async update(owner, id, patch) {
        const updated = await projectsCol.findOneAndUpdate(
          { owner, id },
          { $set: { ...patch, updated: Date.now() } },
          { returnDocument: "after" },
        );
        return normalizeProjectRow(updated);
      },
      async remove(owner, id) {
        const res = await projectsCol.deleteOne({ owner, id });
        if (res.deletedCount > 0) {
          await reportsCol.deleteMany({ owner, projectId: id });
        }
        return res.deletedCount > 0;
      },
    },
    async history(owner) {
      return reportsCol.find({owner}, {projection:{_id:0, id:1, label:1, projectId:1, summary:1, created:1}})
        .sort({created:-1}).limit(100).toArray();
    },
    reports: {
      async list(owner, projectId) {
        const docs = await reportsCol
          .find({ owner, projectId })
          .sort({ created: -1 })
          .limit(50)
          .toArray();
        return docs.map((d) => ({
          id: d.id,
          projectId: d.projectId,
          label: d.label,
          summary: d.summary,
          payload: d.payload,
          created: Number(d.created),
        }));
      },
      async create(owner, projectId, data) {
        const count = await reportsCol.countDocuments({ owner, projectId });
        if (count >= 50) return null;
        const doc = {
          id: data.id,
          owner,
          projectId,
          label: data.label,
          summary: data.summary,
          payload: data.payload,
          created: Date.now(),
        };
        await reportsCol.insertOne(doc);
        return {
          id: doc.id,
          projectId: doc.projectId,
          label: doc.label,
          summary: doc.summary,
          payload: doc.payload,
          created: doc.created,
        };
      },
      async remove(owner, projectId, id) {
        const res = await reportsCol.deleteOne({ owner, projectId, id });
        return res.deletedCount > 0;
      },
    },
    async search(owner, { q = "", envType = "all", limit = 25 } = {}) {
      const term = String(q || "").trim().toLowerCase();
      const lim = Math.max(1, Math.min(50, Number(limit) || 25));
      const filter = { owner };
      if (envType && envType !== "all") filter.envType = envType;
      const [projDocs, repDocs] = await Promise.all([
        projectsCol.find(filter).sort({ updated: -1, created: -1 }).limit(100).toArray(),
        reportsCol.find({ owner }).sort({ created: -1 }).limit(50).toArray(),
      ]);
      const match = (s) => !term || String(s || "").toLowerCase().includes(term);
      const projects = projDocs
        .map(normalizeProjectRow)
        .filter((p) => match(p.name) || match(p.url) || match(p.repo) || match(p.description))
        .slice(0, lim);
      const reports = repDocs
        .filter((r) => match(r.label))
        .slice(0, lim)
        .map((d) => ({
          id: d.id,
          projectId: d.projectId,
          label: d.label,
          summary: d.summary,
          created: Number(d.created),
        }));
      return { projects, reports, usesIndex: true };
    },
    connections: {
      async get(owner, projectId) {
        const doc = await connectionsCol.findOne({ owner, projectId }, { projection: { _id: 0, tokenHash: 0 } });
        return formatConnection(doc);
      },
      async rotateToken(owner, projectId, rawToken, expiresAt = null) {
        const tokenHash = createHmac("sha256", secret).update(rawToken).digest("hex");
        const prefix = rawToken.slice(0, 12);
        const now = Date.now();
        await connectionsCol.updateOne(
          { owner, projectId },
          {
            $set: { owner, projectId, tokenHash, expiresAt, tokenPrefix: prefix, updated: now, lastSignal: 0, lastHeartbeat: 0, eventCount: 0, sdkVersion: "", env: "production" },
            $setOnInsert: { created: now },
          },
          { upsert: true },
        );
        return formatConnection({ owner, projectId, expiresAt, tokenPrefix: prefix, lastSignal: 0, lastHeartbeat: 0, eventCount: 0, sdkVersion: "", env: "production" });
      },
      async verifyToken(rawToken) {
        if (!rawToken || rawToken.length < 16) return null;
        const tokenHash = createHmac("sha256", secret).update(rawToken).digest("hex");
        return connectionsCol.findOne({ tokenHash, $or:[{expiresAt:null},{expiresAt:{$gt:Date.now()}}] }, { projection: { _id: 0 } });
      },
      async recordHeartbeat(tokenHash, meta = {}) {
        const now = Date.now();
        await connectionsCol.updateOne(
          { tokenHash },
          {
            $set: {
              lastHeartbeat: now,
              lastSignal: now,
              sdkVersion: String(meta.sdkVersion || "").slice(0, 32),
              env: String(meta.env || "production").slice(0, 32),
              updated: now,
            },
          },
        );
      },
      async recordEvent(tokenHash, event) {
        const now = Date.now();
        const conn = await connectionsCol.findOneAndUpdate(
          { tokenHash },
          {
            $set: { lastSignal: now, sdkVersion: String(event.sdkVersion || "").slice(0, 32), env: String(event.env || "production").slice(0, 32), updated: now },
            $inc: { eventCount: 1 },
          },
          { returnDocument: "after" },
        );
        if (!conn) return false;
        await telemetryCol.insertOne({
          owner: conn.owner,
          projectId: conn.projectId,
          kind: String(event.kind || "log").slice(0, 24),
          route: String(event.route || "").slice(0, 240),
          status: typeof event.status === "number" ? event.status : null,
          ms: typeof event.ms === "number" ? event.ms : null,
          message: String(event.message || "").slice(0, 400),
          appVersion: String(event.appVersion || "").slice(0, 32),
          created: now,
        });
        return true;
      },
    },
    telemetry: {
      async list(owner, projectId, limit = 80) {
        return telemetryCol.find({ owner, projectId }, { projection: { _id: 0 } }).sort({ created: -1 }).limit(limit).toArray();
      },
    },
    monitors: {
      async list(owner, projectId, limit = 60) {
        return monitorsCol.find({ owner, projectId }, { projection: { _id: 0 } }).sort({ created: -1 }).limit(limit).toArray();
      },
      async record(owner, projectId, sample) {
        const doc = { owner, projectId, ...sample, created: Date.now() };
        await monitorsCol.insertOne(doc);
        const { _id, ...clean } = doc;
        return clean;
      },
    },
    traffic: {
      async listVerifiedTargets(owner, projectId = null) {
        const q = projectId ? { owner, projectId } : { owner };
        return verifiedCol.find(q, { projection: { _id: 0 } }).sort({ updated: -1 }).limit(50).toArray();
      },
      async getVerification(owner, projectId, targetOrigin) {
        return verifiedCol.findOne({ owner, projectId, origin: targetOrigin.toLowerCase() }, { projection: { _id: 0 } });
      },
      async upsertVerification(owner, data) {
        const now = Date.now();
        const doc = {
          id: data.id,
          owner,
          projectId: data.projectId,
          origin: data.origin.toLowerCase(),
          url: data.url,
          method: data.method,
          token: data.token,
          verified: Boolean(data.verified),
          evidence: data.evidence || "",
          verifiedAt: data.verifiedAt || null,
          updated: now,
        };
        await verifiedCol.updateOne(
          { owner, projectId: data.projectId, origin: doc.origin },
          { $set: doc, $setOnInsert: { created: now } },
          { upsert: true },
        );
        return doc;
      },
      async createTest(owner, data) {
        const now = Date.now();
        const doc = {
          id: data.id,
          owner,
          projectId: data.projectId,
          name: data.name,
          targetUrl: data.targetUrl,
          mode: data.mode,
          status: data.status || "DRAFT",
          idempotencyKey: data.idempotencyKey || "",
          config: data.config || {},
          engine: "",
          summary: null,
          report: null,
          error: null,
          startedAt: null,
          endedAt: null,
          created: now,
          updated: now,
        };
        await trafficTestsCol.insertOne(doc);
        const { _id, ...clean } = doc;
        return clean;
      },
      async listTests(owner, projectId = null) {
        const q = projectId ? { owner, projectId } : { owner };
        return trafficTestsCol.find(q, { projection: { _id: 0, report: 0 } }).sort({ created: -1 }).limit(60).toArray();
      },
      async getTest(owner, id) {
        return trafficTestsCol.findOne({ owner, id }, { projection: { _id: 0 } });
      },
      async updateTest(owner, id, patch) {
        await trafficTestsCol.updateOne({ owner, id }, { $set: { ...patch, updated: Date.now() } });
      },
      async removeTest(owner, id) {
        const r = await trafficTestsCol.deleteOne({ owner, id });
        if (r.deletedCount > 0) await trafficSamplesCol.deleteMany({ owner, testId: id });
        return r.deletedCount > 0;
      },
      async addSample(owner, testId, sample) {
        await trafficSamplesCol.insertOne({ owner, testId, sample, created: Date.now() });
      },
      async listSamples(owner, testId, limit = 100) {
        const rows = await trafficSamplesCol.find({ owner, testId }, { projection: { _id: 0 } }).sort({ created: 1 }).limit(limit).toArray();
        return rows.map((r) => r.sample);
      },
      async audit(owner, projectId, action, details = {}) {
        await auditLogsCol.insertOne({ owner, projectId, action, details, created: Date.now() });
      },
    },
    close: () => client.close(),
  };
}

async function openSql(migrate, secret) {
  const isPostgres = dbMode === "postgres";
  if (!isPostgres) mkdirSync(WINGOS_DIR, { recursive: true, mode: 0o700 });

  const db = isPostgres
    ? new pg.Pool({
        connectionString: postgresUri,
        max: 6,
        connectionTimeoutMillis: 5000,
      })
    : new DatabaseSync(join(WINGOS_DIR, "data.sqlite"));

  if (!isPostgres) {
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;",
    );
  }

  const options = buildAuthOptions(db, secret);

  async function execSql(sql) {
    if (isPostgres) await db.query(sql);
    else db.exec(sql);
  }

  async function query(sql, args = []) {
    if (isPostgres) return (await db.query(sql, args)).rows;
    const params = [];
    const statement = sql.replace(/\$(\d+)/g, (_, i) => {
      params.push(args[Number(i) - 1]);
      return "?";
    });
    return db.prepare(statement).all(...params);
  }

  if (migrate || !isPostgres) {
    const { runMigrations } = await getMigrations(options);
    await runMigrations();

    for (const sql of [
      'CREATE TABLE IF NOT EXISTS wing_projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_owner ON wing_projects(owner,created)",
      "CREATE TABLE IF NOT EXISTS wing_limits (id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL)",
      'CREATE TABLE IF NOT EXISTS wing_reports (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, label TEXT NOT NULL, summary_json TEXT NOT NULL, payload_json TEXT NOT NULL, created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_reports_idx ON wing_reports(owner,project_id,created)",
      "CREATE INDEX IF NOT EXISTS wing_reports_owner_created ON wing_reports(owner,created DESC)",
      'CREATE TABLE IF NOT EXISTS wing_connections (owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, token_prefix TEXT NOT NULL, sdk_version TEXT DEFAULT \'\', env TEXT DEFAULT \'production\', last_signal BIGINT DEFAULT 0, last_heartbeat BIGINT DEFAULT 0, event_count INTEGER DEFAULT 0, created BIGINT NOT NULL, updated BIGINT NOT NULL, PRIMARY KEY (owner, project_id))',
      'CREATE TABLE IF NOT EXISTS wing_telemetry (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, kind TEXT NOT NULL, route TEXT DEFAULT \'\', status INTEGER, ms INTEGER, message TEXT DEFAULT \'\', app_version TEXT DEFAULT \'\', created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_telemetry_idx ON wing_telemetry(owner,project_id,created DESC)",
      'CREATE TABLE IF NOT EXISTS wing_monitors (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, available INTEGER NOT NULL, http_status INTEGER, ttfb_ms INTEGER, lcp_ms INTEGER, cls REAL, seo_score INTEGER, error_count INTEGER DEFAULT 0, source TEXT DEFAULT \'check\', created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_monitors_idx ON wing_monitors(owner,project_id,created DESC)",
      'CREATE TABLE IF NOT EXISTS wing_verified_targets (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, origin TEXT NOT NULL, url TEXT NOT NULL, method TEXT NOT NULL, token TEXT NOT NULL, verified INTEGER DEFAULT 0, evidence TEXT DEFAULT \'\', verified_at BIGINT, created BIGINT NOT NULL, updated BIGINT NOT NULL, UNIQUE (owner, project_id, origin))',
      'CREATE TABLE IF NOT EXISTS wing_traffic_tests (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES wing_projects(id) ON DELETE CASCADE, name TEXT NOT NULL, target_url TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, idempotency_key TEXT DEFAULT \'\', config_json TEXT NOT NULL, engine TEXT DEFAULT \'\', summary_json TEXT, report_json TEXT, error TEXT, started_at BIGINT, ended_at BIGINT, created BIGINT NOT NULL, updated BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_traffic_tests_idx ON wing_traffic_tests(owner,project_id,created DESC)",
      'CREATE TABLE IF NOT EXISTS wing_traffic_samples (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, test_id TEXT NOT NULL REFERENCES wing_traffic_tests(id) ON DELETE CASCADE, sample_json TEXT NOT NULL, created BIGINT NOT NULL)',
      "CREATE INDEX IF NOT EXISTS wing_traffic_samples_idx ON wing_traffic_samples(owner,test_id,created ASC)",
      'CREATE TABLE IF NOT EXISTS wing_audit_logs (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, project_id TEXT, action TEXT NOT NULL, details_json TEXT DEFAULT \'{}\', created BIGINT NOT NULL)',
    ]) {
      await execSql(sql);
    }

    const extraCols = [
      ["repo", "TEXT DEFAULT ''"],
      ["env_type", "TEXT DEFAULT 'local'"],
      ["description", "TEXT DEFAULT ''"],
      ["updated", "BIGINT DEFAULT 0"],
    ];
    if (isPostgres) {
      for (const [col, def] of extraCols) {
        await execSql(
          `ALTER TABLE wing_projects ADD COLUMN IF NOT EXISTS ${col} ${def}`,
        );
      }
    } else {
      const existing = new Set(
        db
          .prepare("PRAGMA table_info(wing_projects)")
          .all()
          .map((c) => c.name),
      );
      for (const [col, def] of extraCols) {
        if (!existing.has(col)) {
          db.exec(`ALTER TABLE wing_projects ADD COLUMN ${col} ${def}`);
        }
      }
    }
    // Create covering sort index after additive columns exist so ORDER BY updated DESC, created DESC avoids temp B-tree sorts.
    await execSql(
      "CREATE INDEX IF NOT EXISTS wing_owner_updated ON wing_projects(owner, updated DESC, created DESC)",
    );
  }

  async function allow(bucket, key, max, seconds = 60, now = Date.now()) {
    const id = createHmac("sha256", secret)
      .update(bucket + "|" + key)
      .digest("hex");
    const [row] = await query(
      "INSERT INTO wing_limits(id,hits,expires) VALUES ($1,1,$2) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN wing_limits.expires<=$3 THEN 1 ELSE wing_limits.hits+1 END, expires=CASE WHEN wing_limits.expires<=$3 THEN $2 ELSE wing_limits.expires END RETURNING hits",
      [id, now + seconds * 1000, now],
    );
    if (Math.random() < 0.01) {
      await query("DELETE FROM wing_limits WHERE expires<=$1", [now]);
    }
    return row.hits <= max;
  }

  return {
    query,
    allow,
    auth: betterAuth(options),
    projects: {
      async list(owner) {
        const rows = await query(
          "SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=$1 ORDER BY updated DESC, created DESC LIMIT 100",
          [owner],
        );
        return rows.map(normalizeProjectRow);
      },
      async get(owner, id) {
        const [row] = await query(
          "SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=$1 AND id=$2",
          [owner, id],
        );
        return normalizeProjectRow(row);
      },
      async create(owner, data) {
        const now = Date.now();
        const rows = await query(
          "INSERT INTO wing_projects(id,owner,name,url,repo,env_type,description,created,updated) SELECT $1,$2,$3,$4,$5,$6,$7,$8,$8 WHERE (SELECT COUNT(*) FROM wing_projects WHERE owner=$2)<100 RETURNING id,name,url,repo,env_type,description,created,updated",
          [
            data.id,
            owner,
            data.name,
            data.url,
            data.repo || "",
            data.envType || "local",
            data.description || "",
            now,
          ],
        );
        return rows.length ? normalizeProjectRow(rows[0]) : null;
      },
      async update(owner, id, patch) {
        const rows = await query(
          "UPDATE wing_projects SET name=$1,url=$2,repo=$3,env_type=$4,description=$5,updated=$6 WHERE owner=$7 AND id=$8 RETURNING id,name,url,repo,env_type,description,created,updated",
          [
            patch.name,
            patch.url,
            patch.repo || "",
            patch.envType || "local",
            patch.description || "",
            Date.now(),
            owner,
            id,
          ],
        );
        return rows.length ? normalizeProjectRow(rows[0]) : null;
      },
      async remove(owner, id) {
        const removed = await query(
          "DELETE FROM wing_projects WHERE owner=$1 AND id=$2 RETURNING id",
          [owner, id],
        );
        return removed.length > 0;
      },
    },
    async history(owner) {
      const rows = await query("SELECT id,project_id,label,summary_json,created FROM wing_reports WHERE owner=$1 ORDER BY created DESC LIMIT 100",[owner]);
      return rows.map(r=>({id:r.id,projectId:r.project_id,label:r.label,summary:JSON.parse(r.summary_json),created:Number(r.created)}));
    },
    reports: {
      async list(owner, projectId) {
        const rows = await query(
          "SELECT id,project_id,label,summary_json,payload_json,created FROM wing_reports WHERE owner=$1 AND project_id=$2 ORDER BY created DESC LIMIT 50",
          [owner, projectId],
        );
        return rows.map((r) => ({
          id: r.id,
          projectId: r.project_id,
          label: r.label,
          summary: JSON.parse(r.summary_json || "{}"),
          payload: JSON.parse(r.payload_json || "{}"),
          created: Number(r.created),
        }));
      },
      async create(owner, projectId, data) {
        const now = Date.now();
        const rows = await query(
          "INSERT INTO wing_reports(id,owner,project_id,label,summary_json,payload_json,created) SELECT $1,$2,$3,$4,$5,$6,$7 WHERE (SELECT COUNT(*) FROM wing_reports WHERE owner=$2 AND project_id=$3)<50 RETURNING id,project_id,label,summary_json,payload_json,created",
          [
            data.id,
            owner,
            projectId,
            data.label,
            JSON.stringify(data.summary || {}),
            JSON.stringify(data.payload || {}),
            now,
          ],
        );
        if (!rows.length) return null;
        const r = rows[0];
        return {
          id: r.id,
          projectId: r.project_id,
          label: r.label,
          summary: JSON.parse(r.summary_json || "{}"),
          payload: JSON.parse(r.payload_json || "{}"),
          created: Number(r.created),
        };
      },
      async remove(owner, projectId, id) {
        const rows = await query(
          "DELETE FROM wing_reports WHERE owner=$1 AND project_id=$2 AND id=$3 RETURNING id",
          [owner, projectId, id],
        );
        return rows.length > 0;
      },
    },
    async search(owner, { q = "", envType = "all", limit = 25 } = {}) {
      const term = String(q || "").trim().toLowerCase();
      const lim = Math.max(1, Math.min(50, Number(limit) || 25));
      const pattern = `%${term}%`;
      const envFilter = envType && envType !== "all" ? envType : null;
      const projSql = envFilter
        ? "SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=$1 AND env_type=$2 AND ($3='' OR LOWER(name) LIKE $4 OR LOWER(url) LIKE $4 OR LOWER(repo) LIKE $4 OR LOWER(description) LIKE $4) ORDER BY updated DESC, created DESC LIMIT $5"
        : "SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=$1 AND ($2='' OR LOWER(name) LIKE $3 OR LOWER(url) LIKE $3 OR LOWER(repo) LIKE $3 OR LOWER(description) LIKE $3) ORDER BY updated DESC, created DESC LIMIT $4";
      const projArgs = envFilter
        ? [owner, envFilter, term, pattern, lim]
        : [owner, term, pattern, lim];
      const repSql =
        "SELECT id,project_id,label,summary_json,created FROM wing_reports WHERE owner=$1 AND ($2='' OR LOWER(label) LIKE $3) ORDER BY created DESC LIMIT $4";
      const [projRows, repRows] = await Promise.all([
        query(projSql, projArgs),
        query(repSql, [owner, term, pattern, lim]),
      ]);
      const plan = isPostgres
        ? []
        : db
            .prepare(
              "EXPLAIN QUERY PLAN SELECT id,name,url,repo,env_type,description,created,updated FROM wing_projects WHERE owner=? ORDER BY updated DESC, created DESC LIMIT 100",
            )
            .all(owner)
            .map((r) => r.detail);
      return {
        projects: projRows.map(normalizeProjectRow),
        reports: repRows.map((r) => ({
          id: r.id,
          projectId: r.project_id,
          label: r.label,
          summary: JSON.parse(r.summary_json || "{}"),
          created: Number(r.created),
        })),
        usesIndex: isPostgres
          ? true
          : plan.some((d) => /USING INDEX wing_owner_updated/i.test(d)) &&
            !plan.some((d) => /TEMP B-TREE/i.test(d)),
        queryPlan: plan,
      };
    },
    connections: {
      async get(owner, projectId) {
        const [r] = await query(
          "SELECT owner,project_id,token_prefix,sdk_version,env,last_signal,last_heartbeat,event_count,updated FROM wing_connections WHERE owner=$1 AND project_id=$2",
          [owner, projectId],
        );
        return formatConnection(
          r
            ? {
                owner: r.owner,
                projectId: r.project_id,
                tokenPrefix: r.token_prefix,
                sdkVersion: r.sdk_version,
                env: r.env,
                lastSignal: Number(r.last_signal) || 0,
                lastHeartbeat: Number(r.last_heartbeat) || 0,
                eventCount: Number(r.event_count) || 0,
                updated: Number(r.updated) || 0,
              }
            : null,
        );
      },
      async rotateToken(owner, projectId, rawToken) {
        const tokenHash = createHmac("sha256", secret).update(rawToken).digest("hex");
        const prefix = rawToken.slice(0, 12);
        const now = Date.now();
        await query(
          "INSERT INTO wing_connections(owner,project_id,token_hash,token_prefix,sdk_version,env,last_signal,last_heartbeat,event_count,created,updated) VALUES ($1,$2,$3,$4,'','production',0,0,0,$5,$5) ON CONFLICT(owner,project_id) DO UPDATE SET token_hash=$3,token_prefix=$4,last_signal=0,last_heartbeat=0,event_count=0,sdk_version='',updated=$5",
          [owner, projectId, tokenHash, prefix, now],
        );
        return formatConnection({ owner, projectId, tokenPrefix: prefix, sdkVersion: "", env: "production", lastSignal: 0, lastHeartbeat: 0, eventCount: 0, updated: now });
      },
      async verifyToken(rawToken) {
        if (!rawToken || rawToken.length < 16) return null;
        const tokenHash = createHmac("sha256", secret).update(rawToken).digest("hex");
        const [r] = await query(
          "SELECT owner,project_id,token_hash FROM wing_connections WHERE token_hash=$1",
          [tokenHash],
        );
        return r ? { owner: r.owner, projectId: r.project_id, tokenHash: r.token_hash } : null;
      },
      async recordHeartbeat(tokenHash, meta = {}) {
        const now = Date.now();
        await query(
          "UPDATE wing_connections SET last_heartbeat=$1,last_signal=$1,sdk_version=$2,env=$3,updated=$1 WHERE token_hash=$4",
          [now, String(meta.sdkVersion || "").slice(0, 32), String(meta.env || "production").slice(0, 32), tokenHash],
        );
      },
      async recordEvent(tokenHash, event) {
        const now = Date.now();
        const [conn] = await query(
          "UPDATE wing_connections SET last_signal=$1,sdk_version=$2,env=$3,event_count=event_count+1,updated=$1 WHERE token_hash=$4 RETURNING owner,project_id",
          [now, String(event.sdkVersion || "").slice(0, 32), String(event.env || "production").slice(0, 32), tokenHash],
        );
        if (!conn) return false;
        await query(
          "INSERT INTO wing_telemetry(id,owner,project_id,kind,route,status,ms,message,app_version,created) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [
            crypto.randomUUID(),
            conn.owner,
            conn.project_id,
            String(event.kind || "log").slice(0, 24),
            String(event.route || "").slice(0, 240),
            typeof event.status === "number" ? event.status : null,
            typeof event.ms === "number" ? Math.round(event.ms) : null,
            String(event.message || "").slice(0, 400),
            String(event.appVersion || "").slice(0, 32),
            now,
          ],
        );
        return true;
      },
    },
    telemetry: {
      async list(owner, projectId, limit = 80) {
        const rows = await query(
          "SELECT kind,route,status,ms,message,app_version,created FROM wing_telemetry WHERE owner=$1 AND project_id=$2 ORDER BY created DESC LIMIT $3",
          [owner, projectId, Math.max(1, Math.min(200, Number(limit) || 80))],
        );
        return rows.map((r) => ({
          kind: r.kind,
          route: r.route,
          status: r.status == null ? null : Number(r.status),
          ms: r.ms == null ? null : Number(r.ms),
          message: r.message,
          appVersion: r.app_version,
          created: Number(r.created),
        }));
      },
    },
    monitors: {
      async list(owner, projectId, limit = 60) {
        const rows = await query(
          "SELECT id,available,http_status,ttfb_ms,lcp_ms,cls,seo_score,error_count,source,created FROM wing_monitors WHERE owner=$1 AND project_id=$2 ORDER BY created DESC LIMIT $3",
          [owner, projectId, Math.max(1, Math.min(200, Number(limit) || 60))],
        );
        return rows.map((r) => ({
          id: r.id,
          available: Boolean(r.available),
          httpStatus: r.http_status == null ? null : Number(r.http_status),
          ttfbMs: r.ttfb_ms == null ? null : Number(r.ttfb_ms),
          lcpMs: r.lcp_ms == null ? null : Number(r.lcp_ms),
          cls: r.cls == null ? null : Number(r.cls),
          seoScore: r.seo_score == null ? null : Number(r.seo_score),
          errorCount: r.error_count == null ? null : Number(r.error_count),
          source: r.source,
          created: Number(r.created),
        }));
      },
      async record(owner, projectId, sample) {
        const id = crypto.randomUUID();
        const created = Date.now();
        await query(
          "INSERT INTO wing_monitors(id,owner,project_id,available,http_status,ttfb_ms,lcp_ms,cls,seo_score,error_count,source,created) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
          [
            id,
            owner,
            projectId,
            sample.available ? 1 : 0,
            sample.httpStatus ?? null,
            sample.ttfbMs ?? null,
            sample.lcpMs ?? null,
            sample.cls ?? null,
            sample.seoScore ?? null,
            sample.errorCount ?? null,
            String(sample.source || "check").slice(0, 32),
            created,
          ],
        );
        return { id, ...sample, created };
      },
    },
    traffic: {
      async listVerifiedTargets(owner, projectId = null) {
        const rows = projectId
          ? await query("SELECT id,project_id,origin,url,method,token,verified,evidence,verified_at,created,updated FROM wing_verified_targets WHERE owner=$1 AND project_id=$2 ORDER BY updated DESC LIMIT 50", [owner, projectId])
          : await query("SELECT id,project_id,origin,url,method,token,verified,evidence,verified_at,created,updated FROM wing_verified_targets WHERE owner=$1 ORDER BY updated DESC LIMIT 50", [owner]);
        return rows.map((r) => ({ id: r.id, projectId: r.project_id, origin: r.origin, url: r.url, method: r.method, token: r.token, verified: Boolean(r.verified), evidence: r.evidence, verifiedAt: r.verified_at ? Number(r.verified_at) : null, updated: Number(r.updated) }));
      },
      async getVerification(owner, projectId, targetOrigin) {
        const [r] = await query("SELECT id,project_id,origin,url,method,token,verified,evidence,verified_at,updated FROM wing_verified_targets WHERE owner=$1 AND project_id=$2 AND origin=$3", [owner, projectId, targetOrigin.toLowerCase()]);
        return r ? { id: r.id, projectId: r.project_id, origin: r.origin, url: r.url, method: r.method, token: r.token, verified: Boolean(r.verified), evidence: r.evidence, verifiedAt: r.verified_at ? Number(r.verified_at) : null, updated: Number(r.updated) } : null;
      },
      async upsertVerification(owner, data) {
        const now = Date.now();
        const originKey = data.origin.toLowerCase();
        await query(
          "INSERT INTO wing_verified_targets(id,owner,project_id,origin,url,method,token,verified,evidence,verified_at,created,updated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) ON CONFLICT(owner,project_id,origin) DO UPDATE SET url=$5,method=$6,token=$7,verified=$8,evidence=$9,verified_at=$10,updated=$11",
          [data.id, owner, data.projectId, originKey, data.url, data.method, data.token, data.verified ? 1 : 0, data.evidence || "", data.verifiedAt || null, now],
        );
        return { id: data.id, projectId: data.projectId, origin: originKey, url: data.url, method: data.method, token: data.token, verified: Boolean(data.verified), evidence: data.evidence || "", verifiedAt: data.verifiedAt || null, updated: now };
      },
      async createTest(owner, data) {
        const now = Date.now();
        await query(
          "INSERT INTO wing_traffic_tests(id,owner,project_id,name,target_url,mode,status,idempotency_key,config_json,engine,created,updated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'',$10,$10)",
          [data.id, owner, data.projectId, data.name, data.targetUrl, data.mode, data.status || "DRAFT", data.idempotencyKey || "", JSON.stringify(data.config || {}), now],
        );
        return { id: data.id, projectId: data.projectId, name: data.name, targetUrl: data.targetUrl, mode: data.mode, status: data.status || "DRAFT", idempotencyKey: data.idempotencyKey || "", config: data.config || {}, engine: "", summary: null, report: null, error: null, startedAt: null, endedAt: null, created: now, updated: now };
      },
      async listTests(owner, projectId = null) {
        const rows = projectId
          ? await query("SELECT id,project_id,name,target_url,mode,status,idempotency_key,config_json,engine,summary_json,error,started_at,ended_at,created,updated FROM wing_traffic_tests WHERE owner=$1 AND project_id=$2 ORDER BY created DESC LIMIT 60", [owner, projectId])
          : await query("SELECT id,project_id,name,target_url,mode,status,idempotency_key,config_json,engine,summary_json,error,started_at,ended_at,created,updated FROM wing_traffic_tests WHERE owner=$1 ORDER BY created DESC LIMIT 60", [owner]);
        return rows.map((r) => ({ id: r.id, projectId: r.project_id, name: r.name, targetUrl: r.target_url, mode: r.mode, status: r.status, idempotencyKey: r.idempotency_key, config: JSON.parse(r.config_json || "{}"), engine: r.engine, summary: r.summary_json ? JSON.parse(r.summary_json) : null, error: r.error || null, startedAt: r.started_at ? Number(r.started_at) : null, endedAt: r.ended_at ? Number(r.ended_at) : null, created: Number(r.created), updated: Number(r.updated) }));
      },
      async getTest(owner, id) {
        const [r] = await query("SELECT id,project_id,name,target_url,mode,status,idempotency_key,config_json,engine,summary_json,report_json,error,started_at,ended_at,created,updated FROM wing_traffic_tests WHERE owner=$1 AND id=$2", [owner, id]);
        if (!r) return null;
        return { id: r.id, projectId: r.project_id, name: r.name, targetUrl: r.target_url, mode: r.mode, status: r.status, idempotencyKey: r.idempotency_key, config: JSON.parse(r.config_json || "{}"), engine: r.engine, summary: r.summary_json ? JSON.parse(r.summary_json) : null, report: r.report_json ? JSON.parse(r.report_json) : null, error: r.error || null, startedAt: r.started_at ? Number(r.started_at) : null, endedAt: r.ended_at ? Number(r.ended_at) : null, created: Number(r.created), updated: Number(r.updated) };
      },
      async updateTest(owner, id, patch) {
        const sets = ["updated=$1"];
        const args = [Date.now()];
        const map = { status: "status", engine: "engine", error: "error", startedAt: "started_at", endedAt: "ended_at" };
        for (const [k, col] of Object.entries(map)) {
          if (patch[k] !== undefined) { args.push(patch[k]); sets.push(`${col}=$${args.length}`); }
        }
        if (patch.summary !== undefined) { args.push(JSON.stringify(patch.summary)); sets.push(`summary_json=$${args.length}`); }
        if (patch.report !== undefined) { args.push(JSON.stringify(patch.report)); sets.push(`report_json=$${args.length}`); }
        args.push(owner, id);
        await query(`UPDATE wing_traffic_tests SET ${sets.join(",")} WHERE owner=$${args.length - 1} AND id=$${args.length}`, args);
      },
      async removeTest(owner, id) {
        const rows = await query("DELETE FROM wing_traffic_tests WHERE owner=$1 AND id=$2 RETURNING id", [owner, id]);
        return rows.length > 0;
      },
      async addSample(owner, testId, sample) {
        await query("INSERT INTO wing_traffic_samples(id,owner,test_id,sample_json,created) VALUES ($1,$2,$3,$4,$5)", [randomUUID(), owner, testId, JSON.stringify(sample), Date.now()]);
      },
      async listSamples(owner, testId, limit = 100) {
        const rows = await query("SELECT sample_json FROM wing_traffic_samples WHERE owner=$1 AND test_id=$2 ORDER BY created ASC LIMIT $3", [owner, testId, Math.max(1, Math.min(200, Number(limit) || 100))]);
        return rows.map((r) => JSON.parse(r.sample_json || "{}"));
      },
      async audit(owner, projectId, action, details = {}) {
        await query("INSERT INTO wing_audit_logs(id,owner,project_id,action,details_json,created) VALUES ($1,$2,$3,$4,$5,$6)", [randomUUID(), owner, projectId || null, String(action).slice(0, 64), JSON.stringify(details).slice(0, 2000), Date.now()]);
      },
    },
    close: () => (isPostgres ? db.end() : db.close()),
  };
}

async function open(migrate) {
  if (!ready) {
    throw Error("Configure missing auth settings: " + missingAuth.join(", "));
  }
  const secret = env.BETTER_AUTH_SECRET || devSecret();
  if (dbMode === "mongodb") return openMongo(secret);
  return openSql(migrate, secret);
}

function formatConnection(c) {
  if (!c || !c.tokenPrefix) {
    return {
      configured: false,
      status: "Not Connected",
      tokenPrefix: "",
      sdkVersion: "",
      env: "production",
      lastSignal: 0,
      lastHeartbeat: 0,
      eventCount: 0,
    };
  }
  const now = Date.now();
  const lastSignal = Number(c.lastSignal) || 0;
  const lastHeartbeat = Number(c.lastHeartbeat) || 0;
  const eventCount = Number(c.eventCount) || 0;
  let status = "Awaiting First Signal";
  if (lastSignal > 0) {
    if (now - lastSignal <= 3 * 60 * 1000 && eventCount > 0) status = "Receiving Telemetry";
    else if (now - Math.max(lastHeartbeat, lastSignal) <= 5 * 60 * 1000) status = "Connected";
    else status = "Connection Lost";
  }
  return {
    configured: true,
    expiresAt:c.expiresAt || null,
    status:c.expiresAt && c.expiresAt<=now ? "Expired" : status,
    tokenPrefix: c.tokenPrefix,
    sdkVersion: c.sdkVersion || "",
    env: c.env || "production",
    lastSignal,
    lastHeartbeat,
    eventCount,
  };
}

export function clientIP(request) {
  if (env.VERCEL) {
    const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    return ip && isIP(ip) ? ip : "127.0.0.1";
  }
  if (env.RENDER || env.RENDER_EXTERNAL_URL || isHosted) {
    for (const h of ["cf-connecting-ip", "x-forwarded-for"]) {
      const candidate = request.headers.get(h)?.split(",").at(-1)?.trim();
      if (candidate && isIP(candidate)) return candidate;
    }
  }
  return "127.0.0.1";
}

export function database() {
  if (!globalThis.wingDB) {
    globalThis.wingDB = open(false).catch((e) => {
      delete globalThis.wingDB;
      throw e;
    });
  }
  return globalThis.wingDB;
}

export async function migrate() {
  const conn = await open(true);
  await conn.close();
}
