export async function api(path, body, method = body !== undefined && body !== null ? "POST" : "GET", signal) {
  let response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: body !== undefined && body !== null ? { "content-type": "application/json" } : {},
      body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(48000)]) : AbortSignal.timeout(48000),
    });
  } catch {
    const err = Error("No server response. Check your connection and try again.");
    err.status = 503;
    throw err;
  }
  let data;
  try { data = await response.json(); } catch { const e = Error(response.status >= 500 ? "Backend temporarily unavailable (HTTP " + response.status + "). Retry the check." : "Invalid server response (HTTP " + response.status + ")."); e.status=response.status; throw e; }
  if (!response.ok) {
    const err = new Error(
      data.error && typeof data.error === "string"
        ? data.error
        : data.message || `Request failed (HTTP ${response.status}).`,
    );
    err.status = response.status;
    if (response.status === 429) err.message = "Request limit reached. Try again in " + (Number(response.headers.get("Retry-After")) || 60) + " seconds.";
    throw err;
  }
  return data;
}

export async function analysisJob(kind, url, options = {}) {
  const { id } = await api("inspect/jobs", { kind, url, ...options });
  return trackJob(id, kind, {url, ...options});
}

export async function auditJob(kind, options, onStage) {
  const data = await api("audit/" + kind, { ...options, background: true });
  return data.id ? trackJob(data.id, kind, options, onStage) : data;
}

export function pendingJob(project) {
  try {
    const item = JSON.parse(sessionStorage.getItem("wing-job:" + project.id));
    if (item?.url === project.url && Date.now() - item.started < 210000) return item;
  } catch {}
}

export async function trackJob(id, kind, options, onStage) {
  const key = "wing-job:" + options.projectId;
  try {
    if (options.projectId) sessionStorage.setItem(key, JSON.stringify({id, kind, url: options.url, started: Date.now()}));
  } catch {}
  try {
    return await pollJob(id, onStage);
  } finally {
    try {
      if (JSON.parse(sessionStorage.getItem(key))?.id === id) sessionStorage.removeItem(key);
    } catch {}
  }
}

async function pollJob(id, onStage) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw Error("Server did not return a valid analysis job ID.");
  const deadline = Date.now() + 210000;
  let misses = 0, failures = 0;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1800));
    let job;
    try { job = await api("inspect/jobs/" + id); }
    catch (e) {
      if (e.status === 404 && ++misses <= 3) {
        onStage?.("Looking for the saved analysis…");
        await new Promise(resolve=>setTimeout(resolve,2500));
        continue;
      }
      if (++failures >= 3 || ![502, 503, 504].includes(e.status)) throw e;
      onStage?.("Backend reconnecting. Checking saved job…");
      await new Promise(resolve => setTimeout(resolve, 5000));
      continue;
    }
    failures = 0;
    if (job.stage) onStage?.(job.stage);
    if (job.state === "done") return job.result;
    if (job.state === "failed") throw Error(job.error || "Analysis failed");
  }
  throw Error("Analysis exceeded the time limit. Try a smaller page or retry later.");
}
