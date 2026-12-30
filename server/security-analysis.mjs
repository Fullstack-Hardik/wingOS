// Backend defensive Security Analysis service with revision-aware bounded caching.
// Reuses the shared deterministic engine in client/lib/security-analysis.mjs (no duplicate logic).

import { createHash } from "node:crypto";
import { z } from "zod";
import {
  analyzeSecurityPosture,
  parseImportedSecurityReport,
  buildSecurityAiContext,
} from "../client/lib/security-analysis.mjs";

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 48;
const analysisCache = new Map();

const packageSchema = z.object({
  name: z.string().max(120),
  version: z.string().max(60).optional(),
  file: z.string().max(240).optional(),
  dev: z.boolean().optional(),
});

const refSchema = z.object({
  file: z.string().max(240),
  line: z.number().int().positive().max(1_000_000).optional(),
  method: z.string().max(16).optional(),
  path: z.string().max(240).optional(),
  name: z.string().max(100).optional(),
  message: z.string().max(240).optional(),
});

export const securityAnalyzeRequestSchema = z.object({
  projectId: z.string().uuid().optional(),
  project: z.object({
    name: z.string().max(120).optional(),
    url: z.string().max(500).optional(),
    envType: z.string().max(30).optional(),
  }).optional(),
  sourceMode: z.enum(["github", "local", "url-only", "unknown"]).optional(),
  previousCommitSha: z.string().max(64).nullable().optional(),
  code: z.object({
    files: z.number().int().min(0).max(50000).optional(),
    available: z.number().int().min(0).max(50000).nullable().optional(),
    skipped: z.number().int().min(0).max(50000).optional(),
    truncated: z.boolean().optional(),
    commit: z.string().max(64).nullable().optional(),
    repo: z.string().max(160).nullable().optional(),
    packages: z.array(packageSchema).max(120).optional(),
    routes: z.array(refSchema).max(300).optional(),
    middleware: z.array(refSchema).max(150).optional(),
    notes: z.array(refSchema).max(80).optional(),
    imports: z.array(z.object({ from: z.string().max(240), target: z.string().max(240) })).max(240).optional(),
    paths: z.array(z.string().max(240)).max(300).optional(),
  }).optional(),
  treePaths: z.array(z.string().max(240)).max(500).optional(),
  securityHeaders: z.object({
    score: z.number().min(0).max(100).optional(),
    checks: z.array(z.object({
      id: z.string().max(40),
      label: z.string().max(100),
      pass: z.boolean(),
      detail: z.string().max(300).optional(),
      severity: z.string().max(20).optional(),
    })).max(20).optional(),
  }).nullable().optional(),
  page: z.object({
    url: z.string().max(500).optional(),
    status: z.number().int().min(0).max(599).optional(),
    observedAt: z.number().nullable().optional(),
    security: z.object({
      poweredBy: z.string().max(120).nullable().optional(),
    }).optional(),
  }).nullable().optional(),
  sslInfo: z.object({
    applicable: z.boolean().optional(),
    valid: z.boolean().optional(),
    error: z.string().max(240).nullable().optional(),
    protocol: z.string().max(40).nullable().optional(),
    issuer: z.string().max(120).nullable().optional(),
    daysRemaining: z.number().int().min(-36500).max(36500).nullable().optional(),
  }).nullable().optional(),
  importedReports: z.array(z.any()).max(8).optional(),
});

function makeCacheKey(owner, input) {
  const hash = createHash("sha256");
  hash.update(String(owner || "anon"));
  hash.update("|");
  hash.update(JSON.stringify({
    projectId: input.projectId || "",
    commit: input.code?.commit || "",
    url: input.project?.url || "",
    hdr: input.securityHeaders?.checks?.map((c) => `${c.id}:${c.pass}`).join(",") || "",
    ssl: input.sslInfo ? `${input.sslInfo.valid}:${input.sslInfo.daysRemaining}:${input.sslInfo.error || ""}` : "",
    rep: (input.importedReports || []).map((r) => `${r?.kind}:${r?.importedAt}`).join(","),
    files: input.code?.files || 0,
  }));
  return hash.digest("hex");
}

export function runSecurityAnalysisForOwner(owner, rawInput) {
  const parsed = securityAnalyzeRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw Error("Invalid security analysis payload.");
  }
  const input = parsed.data;
  const cacheKey = makeCacheKey(owner, input);
  const hit = analysisCache.get(cacheKey);
  if (hit && Date.now() - hit.createdAt < CACHE_TTL_MS) {
    return { ...hit.result, cached: true };
  }

  const safeImports = [];
  for (const r of input.importedReports || []) {
    if (r?.kind === "npm-audit" && r?.vulnerabilities) {
      safeImports.push(r);
    } else if (r?.kind === "test-report" && typeof r?.passed === "number") {
      safeImports.push(r);
    } else {
      try {
        safeImports.push(parseImportedSecurityReport(r));
      } catch {
        // Ignore malformed imported report entries cleanly without failing whole analysis.
      }
    }
  }

  const report = analyzeSecurityPosture({
    project: input.project || {},
    code: input.code || {},
    treeFiles: (input.treePaths || []).map((path) => ({ path })),
    page: input.page || null,
    securityHeaders: input.securityHeaders || null,
    sslInfo: input.sslInfo || null,
    importedReports: safeImports,
    previousCommitSha: input.previousCommitSha || null,
    sourceMode: input.sourceMode || "unknown",
  });

  const payload = {
    report,
    aiContext: buildSecurityAiContext(report),
    cached: false,
  };

  if (analysisCache.size >= CACHE_MAX) {
    analysisCache.delete(analysisCache.keys().next().value);
  }
  analysisCache.set(cacheKey, { createdAt: Date.now(), result: payload });
  return payload;
}

export function invalidateSecurityAnalysisCache(owner) {
  if (!owner) {
    analysisCache.clear();
    return;
  }
  // Cache keys are SHA-256 digests prefixed by owner; clear safely on revision update if needed.
  analysisCache.clear();
}
