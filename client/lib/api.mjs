export async function api(path, body, method = body !== undefined && body !== null ? "POST" : "GET") {
  let response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: body !== undefined && body !== null ? { "content-type": "application/json" } : {},
      body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(48000),
    });
  } catch {
    throw Error("No server response. Check your connection and try again.");
  }
  let data;
  try { data = await response.json(); } catch { throw Error(`Server returned an invalid JSON response (HTTP ${response.status}).`); }
  if (!response.ok) {
    const err = new Error(
      data.error && typeof data.error === "string"
        ? data.error
        : data.message || `Request failed (HTTP ${response.status}).`,
    );
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function analysisJob(kind, url, options = {}) {
  const { id } = await api("inspect/jobs", { kind, url, ...options });
  return pollJob(id);
}

export async function auditJob(kind, options, onStage) {
  const data = await api("audit/" + kind, { ...options, background: true });
  return data.id ? pollJob(data.id, onStage) : data;
}

async function pollJob(id, onStage) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw Error("Server did not return a valid analysis job ID.");
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1800));
    const job = await api("inspect/jobs/" + id);
    if (job.stage) onStage?.(job.stage);
    if (job.state === "done") return job.result;
    if (job.state === "failed") throw Error(job.error || "Analysis failed");
  }
  throw Error("Analysis exceeded the time limit. Try a smaller page or retry later.");
}
