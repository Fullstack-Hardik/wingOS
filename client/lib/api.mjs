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
