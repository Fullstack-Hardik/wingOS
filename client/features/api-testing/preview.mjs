export async function readPreview(response, type) {
  if (!response.body) return { body: "", bytes: 0 };
  const binary = type && !/json|text|xml|javascript|svg|yaml|markdown|urlencoded/i.test(type);
  const reader = response.body.getReader();
  const buffer = new Uint8Array(65536);
  let used = 0,
    limited = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, buffer.length - used);
      buffer.set(slice, used);
      used += slice.length;
      if (slice.length < value.length) {
        limited = true;
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const data = buffer.subarray(0, used);
  const encoded = btoa(Array.from(data, (b) => String.fromCharCode(b)).join(""));
  if (!binary) return { body: new TextDecoder().decode(data), encoded, limited, bytes: used };
  return { encoding: "base64", body: encoded, limited, bytes: used };
}

export async function decodePreview(result) {
  if (result.encoding !== "base64" || !/bson/i.test(result.contentType)) return result;
  const raw = result.body;
  if (result.limited) return { ...result, raw, body: "Incomplete BSON · preview limit reached" };
  const { deserialize, EJSON } = await import("bson");
  try {
    const doc = deserialize(
      Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)),
      { promoteValues: false },
    );
    return { ...result, raw, body: EJSON.stringify(doc, { relaxed: false }) };
  } catch {
    return { ...result, raw, body: "Invalid BSON document. Inspect the Base64 bytes in Raw." };
  }
}
