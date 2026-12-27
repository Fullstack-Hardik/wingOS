import { useState } from "react";
export default function LocalCapture({ url, onResult }) {
  const [error, setError] = useState("");
  async function read(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 3000000) throw Error();
      const c = JSON.parse(await file.text());
      const count = (n) => Number.isSafeInteger(n) && n >= 0;
      if (
        c.version !== 1 ||
        c.url !== url ||
        typeof c.body !== "string" ||
        c.body.length > 65536 ||
        typeof c.contentType !== "string" ||
        !/^text\/(html|plain)|^application\/(?:[\w.+-]+\+)?json/i.test(c.contentType) ||
        ![c.status, c.ms, c.bytes, c.requests, c.errors].every(count) ||
        c.status < 100 ||
        c.status > 599
      )
        throw Error();
      if (c.screenshot && (typeof c.screenshot !== "string" || !/^\/9j\/[a-z0-9+/=]+$/i.test(c.screenshot)))
        throw Error();
      const dom = {};
      if (c.dom)
        for (const key of ["images", "scripts", "missingAlt", "links", "forms", "styles"]) {
          if (!count(c.dom[key])) throw Error();
          dom[key] = c.dom[key];
        }
      onResult({
        requestId: crypto.randomUUID(),
        url,
        method: "GET",
        body: c.body,
        contentType: c.contentType,
        status: c.status,
        ms: c.ms,
        bytes: c.bytes,
        limited: !!c.limited,
        headers: { "content-type": c.contentType },
        capture: { requests: c.requests, errors: c.errors, dom, screenshot: c.screenshot || "" },
      });
    } catch {
      setError("Choose a valid Wing capture for this exact URL, under 3 MB.");
    }
  }
  return (
    <div className="auditPanel captureHelp">
      <strong>Inspect with local Chromium</strong>
      <p>
        For a trusted local app, download the inspector into a development folder. Run these commands there, then
        open the generated JSON here.
      </p>
      <a download href="/wing-local.mjs">
        Download wing-local.mjs ↓
      </a>
      <pre>
        {'npm install -D playwright\nnpx playwright install chromium\nnode wing-local.mjs "' +
          (/^[\w.:/~%-]+$/.test(url) ? url : "YOUR_LOCAL_URL") +
          '"'}
      </pre>
      <small>
        Fresh session · same-origin GET only · no query or custom headers. The file contains response data and may
        include a screenshot. Keep it private.
      </small>
      <input aria-label="Open local capture" type="file" accept=".json" onChange={read} />
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
