import { api } from "../../lib/api.mjs";
import { decodePreview, readPreview } from "./preview.mjs";

// Never replay a failed request through the other transport.
export async function sendOnce(spec, mode, signal, timeoutSeconds) {
  const { url, method, headers, body } = spec;
  if (Object.values(headers).some((v) => /[\r\n]/.test(v)))
    throw Error("Remove line breaks from request headers.");
  let result;
  if (mode === "server") {
    result = await api("proxy-request", spec, "POST", signal);
  } else {
    if (new URL(url).hostname === "[::1]") throw Error("Use localhost or 127.0.0.1 for a local browser request.");
    const start = performance.now();
    const response = await fetch(url, {
      method,
      headers,
      body,
      mode: "cors",
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutSeconds * 1000)]),
    });
    const contentType = response.headers.get("content-type") || "";
    const preview = await readPreview(response, contentType);
    result = {
      url,
      method,
      status: response.status,
      ms: Math.round(performance.now() - start),
      contentType,
      headers: Object.fromEntries(response.headers),
      ...preview,
    };
  }
  const decoded = await decodePreview(result);
  signal.throwIfAborted();
  return decoded;
}
