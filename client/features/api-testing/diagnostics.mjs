import { parse, serialize } from "parse5";

export function inspectHtml(text, url) {
  const doc = parse(text);
  const info = { title: "", heading: "", images: 0, missingAlt: 0, scripts: 0 };
  function walk(node, depth = 0) {
    if (depth > 70) {
      node.childNodes = [];
      return;
    }
    if (!node.childNodes) return;
    node.childNodes = node.childNodes.filter((child) => {
      const t = child.tagName;
      if (t === "script") info.scripts++;
      if (["script", "object", "embed", "iframe", "base", "link", "meta", "template", "frame"].includes(t))
        return false;
      if (t === "title" || t === "h1") {
        const value = child.childNodes
          .map((c) => c.value || "")
          .join("")
          .trim()
          .slice(0, 180);
        if (t === "title") info.title ||= value;
        else info.heading ||= value;
      }
      if (t === "img") {
        info.images++;
        if (!child.attrs.some((a) => a.name === "alt")) info.missingAlt++;
      }
      if (child.attrs)
        child.attrs = child.attrs.filter((a) => {
          if (a.name === "src" && t === "img") {
            try {
              const asset = new URL(a.value, url);
              if (asset.protocol === "https:" && asset.origin === new URL(url).origin) {
                a.value = asset.href;
                return true;
              }
            } catch {}
            return false;
          }
          return !/^(on|src|href|action|formaction|poster|background|ping|data$)/i.test(a.name);
        });
      walk(child, depth + 1);
      return true;
    });
  }
  walk(doc);
  return {
    ...info,
    html:
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src https:; form-action 'none'\">" +
      serialize(doc),
  };
}

export function nextCheck(status) {
  if (status === 401) return "Check the login token or API key in Authorization.";
  if (status === 403) return "Verify this account has permission for the selected operation.";
  if (status === 404) return "Check the route prefix, project URL and path parameters.";
  if (status === 405) return "Choose a method supported by this route.";
  if (status === 429) return "Pause requests and check Retry-After in Headers.";
  if (status >= 500) return "Check application logs for this request and verify upstream services.";
  if (status >= 400) return "Compare the request body and headers with the API contract.";
  if (status === 304) return "The resource was unchanged. Check the cache validators in Headers.";
  if (status >= 300) return "Check Location in Headers and the redirect policy in Settings.";
  return "The server accepted this request. Verify the returned content or add a test for the expected result.";
}
