/**
 * Real-time Execution Lifecycle Tracker & SSE Broadcaster.
 * States: IDLE -> QUEUED -> RUNNING -> COMPLETED | FAILED | CANCELLED | PARTIALLY COMPLETED
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";

const MAX_JOBS = 120;

function getJobStore() {
  if (!globalThis.wingJobs) {
    globalThis.wingJobs = {
      jobs: new Map(),
      emitter: new EventEmitter(),
    };
    globalThis.wingJobs.emitter.setMaxListeners(100);
  }
  return globalThis.wingJobs;
}

export function createJob(owner, type, meta = {}) {
  const { jobs, emitter } = getJobStore();
  if (jobs.size >= MAX_JOBS) {
    const oldest = [...jobs.keys()][0];
    if (oldest) jobs.delete(oldest);
  }
  const job = {
    id: randomUUID(),
    owner,
    type,
    status: "QUEUED",
    stage: "Queued in worker",
    stages: [{ stage: "Queued in worker", status: "done", at: Date.now() }],
    meta,
    error: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    completedAt: null,
  };
  jobs.set(job.id, job);
  emitter.emit(`job:${job.id}`, job);
  return job;
}

export function updateJobStage(jobId, stage, status = "RUNNING") {
  const { jobs, emitter } = getJobStore();
  const job = jobs.get(jobId);
  if (!job) return null;
  job.status = status;
  job.stage = stage;
  job.updatedAt = Date.now();
  job.stages.push({ stage, status: "active", at: Date.now() });
  emitter.emit(`job:${jobId}`, { ...job, stages: [...job.stages] });
  return job;
}

export function finishJob(jobId, status = "COMPLETED", error = null, summary = null) {
  const { jobs, emitter } = getJobStore();
  const job = jobs.get(jobId);
  if (!job) return null;
  job.status = status;
  job.error = error ? String(error).slice(0, 400) : null;
  job.summary = summary;
  job.updatedAt = Date.now();
  job.completedAt = Date.now();
  job.stage = status === "COMPLETED" ? "Completed" : status === "FAILED" ? "Failed" : status;
  job.stages.push({ stage: job.stage, status: status.toLowerCase(), at: Date.now() });
  emitter.emit(`job:${jobId}`, { ...job, stages: [...job.stages] });
  return job;
}

export function getJob(owner, jobId) {
  const { jobs } = getJobStore();
  const job = jobs.get(jobId);
  if (!job || job.owner !== owner) return null;
  return job;
}

export function subscribeJob(owner, jobId, res) {
  const { emitter } = getJobStore();
  const job = getJob(owner, jobId);
  if (!job) return false;

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const send = (payload) => {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {}
  };
  send(job);
  if (["COMPLETED", "FAILED", "CANCELLED", "PARTIALLY COMPLETED"].includes(job.status)) {
    res.end();
    return true;
  }
  const onUpdate = (updated) => {
    send(updated);
    if (["COMPLETED", "FAILED", "CANCELLED", "PARTIALLY COMPLETED"].includes(updated.status)) {
      cleanup();
      res.end();
    }
  };
  const cleanup = () => {
    emitter.off(`job:${jobId}`, onUpdate);
    clearInterval(ping);
  };
  const ping = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      cleanup();
    }
  }, 15000);
  if (ping.unref) ping.unref();
  emitter.on(`job:${jobId}`, onUpdate);
  res.on("close", cleanup);
  return true;
}
