export async function readPreview(response, type) {
  if (!response.body) return { body: "" };
  if (!/json|text|xml|javascript|svg/i.test(type)) {
    await response.body.cancel();
    return { body: "", omitted: true };
  }
  const reader = response.body.getReader();
  const buffer = new Uint8Array(65536);
  let used = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return { body: new TextDecoder().decode(buffer.subarray(0, used)) };
      const slice = value.subarray(0, buffer.length - used);
      buffer.set(slice, used);
      used += slice.length;
      if (slice.length < value.length) return { body: new TextDecoder().decode(buffer), limited: true };
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
