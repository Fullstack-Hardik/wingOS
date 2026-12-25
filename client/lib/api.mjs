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
  const data = await response.json().catch(() => ({}));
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
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1800));
    const job = await api("inspect/jobs/" + id);
    if (job.state === "done") return job.result;
    if (job.state === "failed") throw Error(job.error || "Analysis failed");
  }
  throw Error("Analysis exceeded the time limit. Try a smaller page or retry later.");
}
