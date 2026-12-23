import { analyzeCode, eligible } from "./inspect.mjs";
async function summarize(list, load, total = list.length) {
  const result = {
    routes: [],
    notes: [],
    files: 0,
    skipped: 0,
    available: total,
  };
  let bytes = 0;
  for (const item of list) {
    if (bytes + item.size > 6000000) break;
    bytes += item.size;
    try {
      const text = await load(item);
      if (text.length > 250000) {
        result.skipped++;
        continue;
      }
      const part = analyzeCode(item.path, text);
      result.routes.push(...part.routes.slice(0, 300 - result.routes.length));
      result.notes.push(...part.notes.slice(0, 80 - result.notes.length));
      result.files++;
    } catch {
      result.skipped++;
    }
  }
  if (!result.files)
    throw Error(
      "No readable JS or TS files. Check the selection or GitHub rate limit.",
    );
  return result;
}
export function fromFolder(files) {
  const list = Array.from(files, (file) => ({
    file,
    size: file.size,
    path: file.webkitRelativePath || file.name,
  })).filter((x) => eligible(x.path, x.size));
  return summarize(list.slice(0, 300), (item) => item.file.text(), list.length);
}
export async function fromGitHub(value) {
  const slug = value
    .trim()
    .replace(/^https:\/\/github\.com\//, "")
    .replace(/\/$/, "");
  if (!/^[a-z\d-]{1,39}\/[\w.-]{1,100}$/i.test(slug) || /\/\.+$/.test(slug))
    throw Error("Enter a public owner/repository name.");
  async function get(path) {
    const res = await fetch(
      "https://api.github.com/repos/" + slug + "/git/" + path,
      {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!res.ok)
      throw Error(
        "Cannot read this public GitHub repository. Check the name or API limit.",
      );
    return res.json();
  }
  const tree = await get("trees/HEAD?recursive=1");
  const list = tree.tree.filter(
    (x) =>
      x.type === "blob" &&
      x.mode !== "120000" &&
      /^[0-9a-f]{40}$/.test(x.sha) &&
      eligible(x.path, x.size),
  );
  list.sort(
    (a, b) =>
      Number(/(route|server|app|index)/i.test(b.path)) -
      Number(/(route|server|app|index)/i.test(a.path)),
  );
  const result = await summarize(
    list.slice(0, 16),
    async (x) => {
      const blob = await get("blobs/" + x.sha);
      if (blob.encoding !== "base64") throw Error();
      return new TextDecoder().decode(
        Uint8Array.from(atob(blob.content), (c) => c.charCodeAt(0)),
      );
    },
    list.length,
  );
  return { ...result, truncated: tree.truncated };
}
