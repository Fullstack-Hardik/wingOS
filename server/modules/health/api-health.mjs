/**
 * Centralized API Health Center & Provider Error Classifier.
 * Tracks real request counts, errors, latency, exposed rate-limit/quota headers,
 * and redacted diagnostic messages. NEVER stores or returns API keys or tokens.
 */
import { scrub } from "../../inspect-utils.mjs";

const env = process.env;

function extractRateHeaders(headers) {
  if (!headers) return null;
  const get = (k) =>
    typeof headers.get === "function"
      ? headers.get(k)
      : headers[k] ?? headers[k.toLowerCase()] ?? null;

  const limit =
    get("x-ratelimit-requests-limit") ||
    get("x-ratelimit-limit-requests") ||
    get("x-ratelimit-limit") ||
    get("ratelimit-limit") ||
    get("x-ratelimit-rapid-free-plans-hard-limit-limit") ||
    null;
  const remaining =
    get("x-ratelimit-requests-remaining") ||
    get("x-ratelimit-remaining-requests") ||
    get("x-ratelimit-remaining") ||
    get("ratelimit-remaining") ||
    get("x-ratelimit-rapid-free-plans-hard-limit-remaining") ||
    null;
  const reset =
    get("x-ratelimit-requests-reset") ||
    get("x-ratelimit-reset-requests") ||
    get("x-ratelimit-reset") ||
    get("ratelimit-reset") ||
    get("x-ratelimit-rapid-free-plans-hard-limit-reset") ||
    null;
  const retryAfter = get("retry-after") || null;

  if (!limit && !remaining && !reset && !retryAfter) return null;
  return {
    limit: limit != null ? String(limit) : null,
    remaining: remaining != null ? String(remaining) : null,
    reset: reset != null ? String(reset) : null,
    retryAfter: retryAfter != null ? String(retryAfter) : null,
  };
}

/**
 * Classifies an upstream provider failure accurately without generic "quota exceeded" lies.
 */
export function classifyProviderError(providerLabel, { status = 0, bodyText = "", error = null, headers = null } = {}) {
  const lower = `${bodyText || ""} ${error?.message || ""}`.toLowerCase();
  const rate = extractRateHeaders(headers);

  if (error?.name === "TimeoutError" || error?.name === "AbortError" || /timed?\s*out/i.test(lower)) {
    return {
      category: "Timeout",
      healthStatus: "Degraded",
      message: `${providerLabel}: Request timed out before provider responded.`,
      retryAfter: null,
    };
  }
  if (
    /quotaexceeded|dailylimitexceeded|insufficient_quota|exceeded your current quota|billing|hard limit/i.test(lower) ||
    (rate && rate.remaining === "0" && status === 429)
  ) {
    return {
      category: "Quota Exhausted",
      healthStatus: "Quota Exhausted",
      message: `${providerLabel}: Quota exhausted${rate?.reset ? ` (reset: ${rate.reset})` : ""}.${status ? ` (HTTP ${status})` : ""}`,
      retryAfter: rate?.retryAfter || null,
    };
  }
  if (status === 402 || /payment required|subscription/i.test(lower)) {
    return {
      category: "Billing / Subscription",
      healthStatus: "Quota Exhausted",
      message: `${providerLabel}: Billing or active subscription required (HTTP ${status || 402}).`,
      retryAfter: null,
    };
  }
  if (status === 429 || /rate\s*limit|too many requests|ratelimitexceeded/i.test(lower)) {
    return {
      category: "Rate Limited",
      healthStatus: "Rate Limited",
      message: `${providerLabel}: Rate limit hit (HTTP 429)${rate?.retryAfter ? ` — retry after ${rate.retryAfter}s` : ""}.`,
      retryAfter: rate?.retryAfter || null,
    };
  }
  if (status === 401 || /invalid api key|authenticationerror|unauthorized|bad credentials|expired/i.test(lower)) {
    return {
      category: "Authentication Failed",
      healthStatus: "Authentication Failed",
      message: `${providerLabel}: Authentication failed — API key missing, invalid, or expired (HTTP ${status || 401}).`,
      retryAfter: null,
    };
  }
  if (status === 403 || /forbidden|access denied|insufficient permission|not subscribed/i.test(lower)) {
    return {
      category: "Missing Permissions",
      healthStatus: "Authentication Failed",
      message: `${providerLabel}: Access forbidden or missing required permissions/subscription (HTTP ${status || 403}).`,
      retryAfter: null,
    };
  }
  if (status >= 500 && status <= 599) {
    return {
      category: "Provider Outage",
      healthStatus: "Degraded",
      message: `${providerLabel}: Upstream server error (HTTP ${status}).`,
      retryAfter: rate?.retryAfter || null,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      category: "Invalid Request",
      healthStatus: "Degraded",
      message: `${providerLabel}: Request rejected (HTTP ${status}).`,
      retryAfter: null,
    };
  }
  if (error) {
    return {
      category: "Network / Internal Error",
      healthStatus: "Unavailable",
      message: `${providerLabel}: ${scrub(error.message || "Unexpected error").slice(0, 180)}`,
      retryAfter: null,
    };
  }
  return {
    category: "Unknown Error",
    healthStatus: "Degraded",
    message: `${providerLabel}: Request failed.`,
    retryAfter: null,
  };
}

const PROVIDER_DEFS = [
  {
    id: "groq-planner",
    provider: "Groq Cloud",
    service: "AI Planner (openai/gpt-oss-120b)",
    features: "Auto Plan, Traffic Test Strategy, Root Cause Prioritization",
    configured: () => Boolean(env.GROQ_PLANNER_API_KEY?.trim() || env.GROQ_WRITER_API_KEY?.trim()),
    configNote: () => (env.GROQ_PLANNER_API_KEY?.trim() ? "GROQ_PLANNER_API_KEY set" : env.GROQ_WRITER_API_KEY?.trim() ? "Fallback to GROQ_WRITER_API_KEY" : "Missing GROQ_PLANNER_API_KEY"),
    hasKey: true,
  },
  {
    id: "groq-executor",
    provider: "Groq Cloud",
    service: "AI Executor (qwen/qwen3.8-27b)",
    features: "AI Fix Execution Guidance, Traffic Report Analysis, Dual-Agent Answer",
    configured: () => Boolean(env.GROQ_WRITER_API_KEY?.trim() || env.GROQ_PLANNER_API_KEY?.trim()),
    configNote: () => (env.GROQ_WRITER_API_KEY?.trim() ? "GROQ_WRITER_API_KEY set" : env.GROQ_PLANNER_API_KEY?.trim() ? "Fallback to GROQ_PLANNER_API_KEY" : "Missing GROQ_WRITER_API_KEY"),
    hasKey: true,
  },
  {
    id: "github-api",
    provider: "GitHub",
    service: "REST & Git Trees API",
    features: "Repo Picker, Full Repo Mindmap, CodeMirror 6 Source Viewer",
    configured: () => true,
    configNote: () => (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET ? "OAuth app configured (higher per-user limits)" : "Public unauthenticated API (60 req/hr/IP)"),
    hasKey: false,
  },
  {
    id: "google-oauth",
    provider: "Google Cloud",
    service: "Google OAuth 2.0",
    features: "Account Sign-In",
    configured: () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    configNote: () => (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "GOOGLE_CLIENT_ID & SECRET set" : "Missing Google OAuth credentials"),
    hasKey: true,
  },
  {
    id: "youtube-data",
    provider: "Google Cloud",
    service: "YouTube Data API v3",
    features: "YouTube Hub Search & Video Metadata (separate utility branch)",
    configured: () => Boolean(env.YOUTUBE_DATA_API_KEY?.trim()),
    configNote: () => (env.YOUTUBE_DATA_API_KEY?.trim() ? "YOUTUBE_DATA_API_KEY set" : "Missing YOUTUBE_DATA_API_KEY"),
    hasKey: true,
  },
  {
    id: "youtube-download",
    provider: "External Provider",
    service: "YouTube Download Adapter",
    features: "YouTube Hub Downloads (separate utility branch)",
    configured: () => Boolean(env.YOUTUBE_DOWNLOAD_API_KEY?.trim() && env.YOUTUBE_DOWNLOAD_API_URL?.trim()),
    configNote: () =>
      !env.YOUTUBE_DOWNLOAD_API_KEY?.trim()
        ? "Missing YOUTUBE_DOWNLOAD_API_KEY"
        : !env.YOUTUBE_DOWNLOAD_API_URL?.trim()
          ? "Key saved, YOUTUBE_DOWNLOAD_API_URL template missing"
          : "Key & endpoint URL configured",
    hasKey: true,
  },
  {
    id: "rapidapi-news",
    provider: "RapidAPI",
    service: "Real-Time News Data",
    features: "Tools News Feed, Optional AI News Context",
    configured: () => Boolean(env.RAPIDAPI_KEY?.trim()),
    configNote: () => (env.RAPIDAPI_KEY?.trim() ? `RAPIDAPI_KEY set (${env.RAPIDAPI_NEWS_HOST || "real-time-news-data.p.rapidapi.com"})` : "Missing RAPIDAPI_KEY"),
    hasKey: true,
  },
  {
    id: "rapidapi-postman",
    provider: "RapidAPI / Postman",
    service: "Postman Hub Proxy",
    features: "Optional Collection Proxy inside API Testing",
    configured: () => Boolean(env.RAPIDAPI_KEY?.trim()),
    configNote: () => (env.RAPIDAPI_KEY?.trim() ? `RAPIDAPI_KEY set (${env.RAPIDAPI_POSTMAN_HOST || "postman6.p.rapidapi.com"}) — note: upstream may require Postman X-Api-Key` : "Missing RAPIDAPI_KEY"),
    hasKey: true,
  },
  {
    id: "browser-engine",
    provider: "Self-Hosted",
    service: "Playwright + Chromium / CDP",
    features: "Console, Network Waterfall, Traffic Testing, Fullscreen Browser",
    configured: () => true,
    configNote: () => (env.BROWSER_WS_ENDPOINT?.trim() ? "Remote CDP WebSocket endpoint configured" : "Local Chrome/Edge/Chromium auto-detection"),
    hasKey: false,
  },
  {
    id: "lighthouse",
    provider: "Self-Hosted",
    service: "Lighthouse Engine (npm)",
    features: "Performance, SEO, Accessibility & Best Practices Audits (No PageSpeed API required)",
    configured: () => true,
    configNote: () => "Bundled server-side via lighthouse npm package",
    hasKey: false,
  },
  {
    id: "pagespeed",
    provider: "Google Cloud",
    service: "PageSpeed Insights API (Deprecated/Optional)",
    features: "Not required — WingOS uses self-hosted Lighthouse instead",
    configured: () => Boolean(env.PAGESPEED_API_KEY?.trim()),
    configNote: () => (env.PAGESPEED_API_KEY?.trim() ? "Optional key set (unused in favor of Lighthouse)" : "Not configured (not required)"),
    hasKey: true,
  },
  {
    id: "redis",
    provider: "Infrastructure",
    service: "Redis / BullMQ Queue",
    features: "Distributed Traffic Worker Job Queue",
    configured: () => Boolean(env.REDIS_URL?.trim()),
    configNote: () => (env.REDIS_URL?.trim() ? "REDIS_URL configured" : "Not configured — using bounded in-process queue fallback"),
    hasKey: true,
  },
  {
    id: "database",
    provider: "Infrastructure",
    service: "Primary Database",
    features: "Auth, Projects, Reports, Monitoring, Verified Targets & Traffic Tests",
    configured: () => true,
    configNote: () =>
      env.MONGODB_URI
        ? "MongoDB configured (MONGODB_URI)"
        : env.DATABASE_URL
          ? "PostgreSQL configured (DATABASE_URL)"
          : "SQLite local database (development fallback)",
    hasKey: false,
  },
];

function getStatsMap() {
  if (!globalThis.wingApiHealthStats) {
    globalThis.wingApiHealthStats = new Map();
  }
  return globalThis.wingApiHealthStats;
}

function ensureEntry(id) {
  const map = getStatsMap();
  if (!map.has(id)) {
    map.set(id, {
      requests: 0,
      errors: 0,
      totalLatencyMs: 0,
      lastOkAt: null,
      lastFailAt: null,
      lastCheckedAt: null,
      latestError: null,
      latestErrorCategory: null,
      healthStatus: null,
      rateLimit: null,
    });
  }
  return map.get(id);
}

export function recordProviderCall(id, { ok, latencyMs = 0, status = 0, headers = null, bodyText = "", error = null, providerLabel = id } = {}) {
  const s = ensureEntry(id);
  s.requests += 1;
  s.lastCheckedAt = Date.now();
  if (typeof latencyMs === "number" && latencyMs >= 0) s.totalLatencyMs += latencyMs;
  const rate = extractRateHeaders(headers);
  if (rate) s.rateLimit = rate;

  if (ok) {
    s.lastOkAt = Date.now();
    s.healthStatus = "Operational";
    s.latestError = null;
    s.latestErrorCategory = null;
    return null;
  }
  s.errors += 1;
  s.lastFailAt = Date.now();
  const classified = classifyProviderError(providerLabel, { status, bodyText, error, headers });
  s.healthStatus = classified.healthStatus;
  s.latestError = classified.message;
  s.latestErrorCategory = classified.category;
  return classified;
}

export function isAdminUser(user) {
  const email = String(user?.email || "").trim().toLowerCase();
  if (!email) return false;
  const allow = String(env.ADMIN_EMAILS || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (!allow.length) return false;
  return allow.includes(email);
}

export function getApiHealthInventory() {
  const map = getStatsMap();
  return PROVIDER_DEFS.map((def) => {
    const isConf = def.configured();
    const s = map.get(def.id) || {
      requests: 0,
      errors: 0,
      totalLatencyMs: 0,
      lastOkAt: null,
      lastFailAt: null,
      lastCheckedAt: null,
      latestError: null,
      latestErrorCategory: null,
      healthStatus: null,
      rateLimit: null,
    };
    const avgLatencyMs = s.requests ? Math.round(s.totalLatencyMs / s.requests) : null;
    let status = "Not Checked";
    if (!isConf) status = "Not Configured";
    else if (s.healthStatus) status = s.healthStatus;

    return {
      id: def.id,
      provider: def.provider,
      service: def.service,
      features: def.features,
      configured: isConf,
      configNote: def.configNote(),
      status,
      requests: s.requests,
      errors: s.errors,
      avgLatencyMs,
      lastOkAt: s.lastOkAt,
      lastFailAt: s.lastFailAt,
      lastCheckedAt: s.lastCheckedAt,
      latestError: s.latestError,
      latestErrorCategory: s.latestErrorCategory,
      rateLimit: s.rateLimit,
    };
  });
}

export async function runProviderHealthCheck(providerId, { getBrowserStatus, dbMode, testRedis } = {}) {
  const def = PROVIDER_DEFS.find((d) => d.id === providerId);
  if (!def) throw Error("Unknown provider ID.");
  if (!def.configured()) {
    return { id: providerId, status: "Not Configured", message: def.configNote() };
  }

  const t0 = performance.now();
  try {
    if (providerId === "groq-planner" || providerId === "groq-executor") {
      const key =
        providerId === "groq-planner"
          ? env.GROQ_PLANNER_API_KEY?.trim() || env.GROQ_WRITER_API_KEY?.trim()
          : env.GROQ_WRITER_API_KEY?.trim() || env.GROQ_PLANNER_API_KEY?.trim();
      const targetModel =
        providerId === "groq-planner"
          ? env.GROQ_PLANNER_MODEL?.trim() || "openai/gpt-oss-120b"
          : env.GROQ_WRITER_MODEL?.trim() || "qwen/qwen3.8-27b";
      const r = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: "Bearer " + key },
        signal: AbortSignal.timeout(7000),
      });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      if (!r.ok) {
        const cls = recordProviderCall(providerId, { ok: false, latencyMs: ms, status: r.status, headers: r.headers, bodyText: text, providerLabel: def.service });
        return { id: providerId, status: cls.healthStatus, latencyMs: ms, message: cls.message, category: cls.category };
      }
      const data = JSON.parse(text || "{}");
      const found = (data.data || []).some((m) => m.id === targetModel);
      recordProviderCall(providerId, { ok: found, latencyMs: ms, status: r.status, headers: r.headers, bodyText: found ? "" : `Model ${targetModel} unavailable`, providerLabel: def.service });
      return {
        id: providerId,
        status: found ? "Operational" : "Degraded",
        latencyMs: ms,
        message: found ? `Connected — ${targetModel} available (${data.data?.length || 0} models)` : `Key valid, but primary model ${targetModel} not listed (fallback may be used).`,
      };
    }

    if (providerId === "github-api") {
      const r = await fetch("https://api.github.com/rate_limit", {
        headers: { "User-Agent": "WingOS-HealthCheck" },
        signal: AbortSignal.timeout(7000),
      });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      const data = JSON.parse(text || "{}");
      const core = data?.resources?.core;
      recordProviderCall(providerId, {
        ok: r.ok,
        latencyMs: ms,
        status: r.status,
        headers: {
          "x-ratelimit-limit": core?.limit,
          "x-ratelimit-remaining": core?.remaining,
          "x-ratelimit-reset": core?.reset,
        },
        bodyText: r.ok ? "" : text,
        providerLabel: "GitHub API",
      });
      return {
        id: providerId,
        status: r.ok ? (core?.remaining === 0 ? "Rate Limited" : "Operational") : "Degraded",
        latencyMs: ms,
        message: r.ok ? `Core rate limit: ${core?.remaining ?? "?"}/${core?.limit ?? "?"} remaining` : `HTTP ${r.status}`,
      };
    }

    if (providerId === "youtube-data") {
      const u = new URL("https://www.googleapis.com/youtube/v3/videos");
      u.searchParams.set("part", "id");
      u.searchParams.set("id", "M7lc1UVf-VE"); // Lightweight 1-unit metadata probe
      u.searchParams.set("key", env.YOUTUBE_DATA_API_KEY.trim());
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      const cls = recordProviderCall(providerId, { ok: r.ok, latencyMs: ms, status: r.status, headers: r.headers, bodyText: r.ok ? "" : text, providerLabel: "YouTube Data API v3" });
      return { id: providerId, status: r.ok ? "Operational" : cls.healthStatus, latencyMs: ms, message: r.ok ? "Connected (1-unit probe succeeded)." : cls.message };
    }

    if (providerId === "rapidapi-news") {
      const host = env.RAPIDAPI_NEWS_HOST?.trim() || "real-time-news-data.p.rapidapi.com";
      const r = await fetch(`https://${host}/search?query=tech&limit=1&time_published=anytime&country=US&lang=en`, {
        headers: { "x-rapidapi-key": env.RAPIDAPI_KEY.trim(), "x-rapidapi-host": host },
        signal: AbortSignal.timeout(8000),
      });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      const cls = recordProviderCall(providerId, { ok: r.ok, latencyMs: ms, status: r.status, headers: r.headers, bodyText: r.ok ? "" : text, providerLabel: "RapidAPI News" });
      return { id: providerId, status: r.ok ? "Operational" : cls.healthStatus, latencyMs: ms, message: r.ok ? "Connected — RapidAPI News responding." : cls.message };
    }

    if (providerId === "rapidapi-postman") {
      const host = env.RAPIDAPI_POSTMAN_HOST?.trim() || "postman6.p.rapidapi.com";
      const r = await fetch(`https://${host}/me`, {
        headers: { "x-rapidapi-key": env.RAPIDAPI_KEY.trim(), "x-rapidapi-host": host },
        signal: AbortSignal.timeout(8000),
      });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      const cls = recordProviderCall(providerId, { ok: r.ok, latencyMs: ms, status: r.status, headers: r.headers, bodyText: r.ok ? "" : text, providerLabel: "RapidAPI Postman" });
      return {
        id: providerId,
        status: r.ok ? "Operational" : cls.healthStatus,
        latencyMs: ms,
        message: r.ok ? "Connected." : cls.message + " (Note: Postman upstream requires a Postman X-Api-Key, not just RapidAPI key.)",
      };
    }

    if (providerId === "browser-engine") {
      const status = getBrowserStatus ? await getBrowserStatus() : { available: false, label: "Check unavailable" };
      const ms = Math.round(performance.now() - t0);
      recordProviderCall(providerId, { ok: status.available, latencyMs: ms, providerLabel: "Browser Engine", error: status.available ? null : Error(status.label) });
      return { id: providerId, status: status.available ? "Operational" : "Unavailable", latencyMs: ms, message: status.label };
    }

    if (providerId === "lighthouse") {
      const mod = await import("lighthouse").catch(() => null);
      const ok = Boolean(mod?.default);
      const ms = Math.round(performance.now() - t0);
      recordProviderCall(providerId, { ok, latencyMs: ms, providerLabel: "Lighthouse", error: ok ? null : Error("lighthouse package not loadable") });
      return { id: providerId, status: ok ? "Operational" : "Unavailable", latencyMs: ms, message: ok ? "Self-hosted Lighthouse engine loaded." : "Install lighthouse in server workspace." };
    }

    if (providerId === "database") {
      const ms = Math.round(performance.now() - t0);
      recordProviderCall(providerId, { ok: true, latencyMs: ms, providerLabel: "Database" });
      return { id: providerId, status: "Operational", latencyMs: ms, message: `Active backend DB mode: ${dbMode || "unknown"}` };
    }

    if (providerId === "redis") {
      const ok = testRedis ? await testRedis() : false;
      const ms = Math.round(performance.now() - t0);
      recordProviderCall(providerId, { ok, latencyMs: ms, providerLabel: "Redis / BullMQ", error: ok ? null : Error("Redis ping failed") });
      return { id: providerId, status: ok ? "Operational" : "Unavailable", latencyMs: ms, message: ok ? "Redis reachable." : "REDIS_URL unreachable; falling back to in-process queue." };
    }

    return { id: providerId, status: "Operational", message: "Configuration present (no active ping probe for this provider)." };
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    const cls = recordProviderCall(providerId, { ok: false, latencyMs: ms, error: err, providerLabel: def.service });
    return { id: providerId, status: cls.healthStatus, latencyMs: ms, message: cls.message, category: cls.category };
  }
}
