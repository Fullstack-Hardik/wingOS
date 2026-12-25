import { z } from "zod";

export const TRAFFIC_MODES = [
  "light",
  "concurrent",
  "gradual",
  "endurance",
  "journey",
  "hybrid-k6",
];

export const DEVICE_PROFILES = {
  desktop: {
    id: "desktop",
    label: "Desktop (Emulated 1440×900)",
    emulated: true,
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 WingOS-TrafficTest/1.0",
  },
  tablet: {
    id: "tablet",
    label: "Tablet (Emulated 768×1024)",
    emulated: true,
    viewport: { width: 768, height: 1024 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 WingOS-TrafficTest/1.0",
  },
  mobile: {
    id: "mobile",
    label: "Mobile (Emulated 390×844)",
    emulated: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 WingOS-TrafficTest/1.0",
  },
};

export const HARD_LIMITS = {
  maxConcurrency: Number(process.env.TRAFFIC_MAX_CONCURRENCY) || 4,
  maxPlannedSessions: Number(process.env.TRAFFIC_MAX_SESSIONS) || 20,
  maxDurationSec: Number(process.env.TRAFFIC_MAX_DURATION_SEC) || 120,
  maxProtocolVus: Number(process.env.TRAFFIC_MAX_PROTOCOL_VUS) || 10,
};

const BLOCKED_ACTION_TEXT_RE = /\b(delete|remove|destroy|drop|reset|purchase|buy|pay|checkout|transfer|unsubscribe|cancel\s+account|logout)\b/i;

export const journeyStepSchema = z
  .object({
    type: z.enum(["open", "wait", "navigate", "scroll", "click", "search", "assertText"]),
    target: z.string().trim().max(260).optional().default(""),
    value: z.string().trim().max(180).optional().default(""),
    timeoutMs: z.number().int().min(500).max(15000).optional().default(8000),
  })
  .strict()
  .superRefine((step, ctx) => {
    if ((step.type === "click" || step.type === "search") && BLOCKED_ACTION_TEXT_RE.test(step.target + " " + step.value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Destructive or transactional journey actions (delete/checkout/pay/etc.) are blocked.",
      });
    }
    if (step.type === "search" && /password|cvv|card|token|secret/i.test(step.target)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Entering sensitive credentials/payment fields is blocked.",
      });
    }
  });

export const verifyTargetSchema = z
  .object({
    projectId: z.string().uuid(),
    url: z.string().trim().min(1).max(1800),
    method: z.enum(["http", "dns", "local"]).default("http"),
    token: z.string().trim().max(128).optional(),
    action: z.enum(["generate", "verify"]).default("verify"),
  })
  .strict();

export const createTrafficTestSchema = z
  .object({
    projectId: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    targetUrl: z.string().trim().min(1).max(1800),
    mode: z.enum(TRAFFIC_MODES).default("light"),
    concurrency: z.number().int().min(1).max(HARD_LIMITS.maxConcurrency).default(2),
    plannedSessions: z.number().int().min(1).max(HARD_LIMITS.maxPlannedSessions).default(4),
    durationSec: z.number().int().min(5).max(HARD_LIMITS.maxDurationSec).default(30),
    rampUpSec: z.number().int().min(0).max(60).default(5),
    navigationTimeoutMs: z.number().int().min(3000).max(30000).default(15000),
    deviceProfile: z.enum(["desktop", "tablet", "mobile"]).default("desktop"),
    cacheEnabled: z.boolean().default(false),
    allowThirdParty: z.boolean().default(false),
    captureScreenshots: z.boolean().default(false),
    protocolVus: z.number().int().min(0).max(HARD_LIMITS.maxProtocolVus).default(0),
    journey: z.array(journeyStepSchema).max(12).default([]),
    thresholds: z
      .object({
        maxErrorRatePct: z.number().min(1).max(100).default(30),
        maxAvgLoadMs: z.number().min(200).max(30000).default(8000),
        maxP95Ms: z.number().min(200).max(30000).default(12000),
      })
      .strict()
      .default({ maxErrorRatePct: 30, maxAvgLoadMs: 8000, maxP95Ms: 12000 }),
    idempotencyKey: z.string().trim().max(96).optional(),
  })
  .strict();

export const TEST_STATES = [
  "DRAFT",
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLING",
  "CANCELLED",
];
