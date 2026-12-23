export async function api(path, body, method = body ? "POST" : "GET") {
  let response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(24000),
    });
  } catch {
    throw Error("No server response. Check your connection.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(
      data.error && typeof data.error === "string"
        ? data.error
        : data.message || "Could not complete this request.",
    );
  return data;
}
