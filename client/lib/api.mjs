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
  let data = null;
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const location = response.headers.get("location") || "";
  if (response.status >= 300 && response.status < 400) {
    const dest = location ? ` to ${location}` : "";
    const err = new Error(
      `WingOS API redirected (HTTP ${response.status})${dest} instead of returning JSON. Check authentication or deployment routing.`,
    );
    err.status = response.status;
    err.redirectLocation = location || null;
    err.kind = "redirect";
    throw err;
  }
  if (response.status === 204 || method === "HEAD") {
    return response.ok ? {} : (() => {
      const err = new Error(`Request failed (HTTP ${response.status}).`);
      err.status = response.status;
      throw err;
    })();
  }
  const rawText = await response.text().catch(() => "");
  if (!rawText.trim()) {
    if (!response.ok) {
      const err = new Error(`Request failed (HTTP ${response.status}).`);
      err.status = response.status;
      throw err;
    }
    return {};
  }
  const looksJson = contentType.includes("json") || /^\s*[{[]/.test(rawText);
  if (looksJson) {
    try {
      data = JSON.parse(rawText);
    } catch {
      const preview = rawText.trim().slice(0, 80);
      const err = new Error(
        response.status >= 500
          ? `Backend temporarily unavailable (HTTP ${response.status}). Retry the check.`
          : `Invalid JSON response from server (HTTP ${response.status}): ${preview}`,
      );
      err.status = response.status;
      err.kind = "invalid_json";
      throw err;
    }
  } else {
    const snippet = rawText.trim().replace(/\s+/g, " ").slice(0, 120);
    const isRedirectText = /^redirecting\b/i.test(snippet);
    const err = new Error(
      isRedirectText
        ? `Server responded with a redirect message (HTTP ${response.status}) instead of JSON. Verify the backend route or session.`
        : response.status >= 500
          ? `Backend temporarily unavailable (HTTP ${response.status}). Retry the check.`
          : `Unexpected non-JSON response (HTTP ${response.status}, ${contentType || "unknown type"}): ${snippet}`,
    );
    err.status = response.status;
    err.kind = isRedirectText ? "redirect" : "non_json";
    throw err;
  }
  if (!response.ok) {
    const err = new Error(
      data?.error && typeof data.error === "string"
        ? data.error
        : data?.message || `Request failed (HTTP ${response.status}).`,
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

export async function auditJob(kind, options, onStage, signal) {
  const data = await api("audit/" + kind, { ...options, background: true }, "POST", signal);
  return data.id ? trackJob(data.id, kind, options, onStage, signal) : data;
}

export function pendingJob(project) {
  try {
    const item = JSON.parse(sessionStorage.getItem("wing-job:" + project.id));
    if ((item?.projectRoot || item?.url) === project.url && Date.now() - item.started < 90000) return item;
  } catch {}
}

export async function trackJob(id, kind, options, onStage, signal) {
  const key = "wing-job:" + options.projectId;
  try {
    if (options.projectId) sessionStorage.setItem(key, JSON.stringify({id, kind, repoAtRun: options.repoAtRun, url: options.url, projectRoot: options.projectRoot || options.url, started: Date.now()}));
  } catch {}
  try {
    return await pollJob(id, onStage, signal);
  } finally {
    try {
      if (JSON.parse(sessionStorage.getItem(key))?.id === id) sessionStorage.removeItem(key);
    } catch {}
  }
}

async function pollJob(id, onStage, signal) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw Error("Server did not return a valid analysis job ID.");
  const deadline = Date.now() + 180000;
  let misses = 0, failures = 0, partial;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw Error("Analysis cancelled.");
    await new Promise(resolve => setTimeout(resolve, 1600));
    if (signal?.aborted) throw Error("Analysis cancelled.");
    let job;
    try {
      job = await api("inspect/jobs/" + id + (partial ? "" : "?checkpoint=1"), undefined, "GET", signal);
    }
    catch (e) {
      if (signal?.aborted || e?.name === "AbortError") throw Error("Analysis cancelled.");
      if (e.status === 404 && ++misses <= 3) {
        onStage?.("Looking for the saved analysis…");
        await new Promise(resolve=>setTimeout(resolve,2000));
        continue;
      }
      if (![502, 503, 504].includes(e.status)) {
        if (partial && e.status === 404) return partial;
        throw e;
      }
      if (++failures >= 6) {
        if (partial) return partial;
        throw e;
      }
      onStage?.("Backend reconnecting. Checking saved job…");
      await new Promise(resolve => setTimeout(resolve, Math.min(4000, 800 * failures)));
      continue;
    }
    failures = misses = 0;
    if (job.state === "partial") partial = job.result;
    if (job.stage) onStage?.(job.stage);
    if (job.state === "done") return job.result;
    if (job.state === "failed") throw Error(job.error || "Analysis failed");
  }
  if (partial) return partial;
  throw Error("Analysis exceeded the time limit. Try a smaller page or retry later.");
}
