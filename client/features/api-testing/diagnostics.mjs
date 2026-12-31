import { parse, serialize } from "parse5";

export function inspectHtml(text, url) {
  const doc = parse(text);
  const info = { title: "", heading: "", images: 0, missingAlt: 0, links: 0, styles: 0, forms: 0, scripts: 0 };
  function walk(node, depth = 0) {
    if (depth > 70) {
      node.childNodes = [];
      return;
    }
    if (!node.childNodes) return;
    node.childNodes = node.childNodes.filter((child) => {
      const t = child.tagName;
      if (t === "a" && child.attrs.some((a) => a.name === "href")) info.links++;
      if (t === "form") info.forms++;
      if (t === "style" || (t === "link" && child.attrs.some((a) => a.name === "rel" && a.value === "stylesheet")))
        info.styles++;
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
  if (status === 400) return "Check required parameters and body format against the API contract.";
  if (status === 401) return "Authentication required. Check the token expiry, Authorization scheme or API key header.";
  if (status === 408) return "Request timed out. Check server response times.";
  if (status === 409) return "Resource conflict. Check the current version before editing.";
  if (status === 413) return "Payload too large. Review the upload size limit.";
  if (status === 415) return "Unsupported body format. Check Content-Type.";
  if (status === 422) return "Review field validation errors in the response body.";
  if (status === 502) return "Invalid upstream response. Check the backend and gateway logs.";
  if (status === 503) return "Service unavailable. Check deployment health and Retry-After.";
  if (status === 504) return "Gateway timeout. Check upstream response timings.";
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

export function responseFacts(reply) {
  if (!reply) return {};
  const facts = {};
  if (reply.capture) Object.assign(facts, { requests: reply.capture.requests, pageErrors: reply.capture.errors });
  if (/html/i.test(reply.contentType)) {
    const { images, scripts, missingAlt, heading, title, links, styles, forms } = inspectHtml(
      reply.body,
      reply.url,
    );
    Object.assign(facts, {
      images,
      scripts,
      missingAlt,
      links,
      styles,
      forms,
      hasHeading: !!heading,
      hasTitle: !!title,
      ...reply.capture?.dom,
    });
  } else if (/json/i.test(reply.contentType) && !reply.limited) {
    try {
      const value = JSON.parse(reply.body);
      facts.structure = Array.isArray(value) ? "array" : typeof value;
      facts.items = Object.keys(value ?? {}).length;
    } catch {
      facts.invalidJson = true;
    }
  }
  return facts;
}
