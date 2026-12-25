import { parse } from "parse5";
import { scrub } from "./inspect-utils.mjs";

// Parse inert HTML text without executing scripts or fetching subresources.
export function htmlInfo(text) {
  const info = {
    title: "",
    description: false,
    descriptionText: "",
    descriptionLength: 0,
    canonical: "",
    ogTitle: "",
    ogDescription: "",
    ogImage: false,
    viewport: false,
    robots: "",
    lang: "",
    favicon: false,
    h1: 0,
    h2: 0,
    h3: 0,
    h1Texts: [],
    images: 0,
    missingAlt: 0,
    imagesList: [],
    links: 0,
    scripts: 0,
    externalScripts: [],
    stylesheets: [],
  };
  const stack = [parse(text)];
  while (stack.length) {
    const node = stack.pop();
    if (node.childNodes) {
      for (const child of node.childNodes) stack.push(child);
    }
    if (!node.tagName) continue;
    const attr = (key) => node.attrs?.find((a) => a.name === key)?.value;
    const textContent = (n) => {
      if (!n) return "";
      if (n.value) return n.value;
      if (n.childNodes) return n.childNodes.map(textContent).join(" ");
      return "";
    };
    switch (node.tagName) {
      case "html":
        info.lang = scrub(attr("lang") || "").slice(0, 24);
        break;
      case "title":
        if (!info.title) {
          info.title = scrub(textContent(node)).trim().slice(0, 150);
        }
        break;
      case "meta": {
        const name = attr("name")?.toLowerCase();
        const prop = attr("property")?.toLowerCase();
        const content = attr("content")?.trim() || "";
        if (name === "description" && content) {
          info.description = true;
          info.descriptionLength = content.length;
          info.descriptionText = scrub(content).slice(0, 200);
        }
        if (name === "viewport" && content) info.viewport = true;
        if (name === "robots" && content) info.robots = scrub(content).slice(0, 80);
        if (prop === "og:title" && content) info.ogTitle = scrub(content).slice(0, 150);
        if (prop === "og:description" && content) info.ogDescription = scrub(content).slice(0, 180);
        if (prop === "og:image" && content) info.ogImage = true;
        break;
      }
      case "link": {
        const rel = attr("rel")?.toLowerCase() || "";
        const href = attr("href") || "";
        if (rel === "canonical" && href) info.canonical = scrub(href).slice(0, 200);
        if (rel.includes("icon") && href) info.favicon = true;
        if (rel === "stylesheet" && href && info.stylesheets.length < 25) {
          info.stylesheets.push(scrub(href).slice(0, 180));
        }
        break;
      }
      case "h1":
        info.h1++;
        if (info.h1Texts.length < 5) {
          const t = scrub(textContent(node)).trim().slice(0, 120);
          if (t) info.h1Texts.push(t);
        }
        break;
      case "h2":
        info.h2++;
        break;
      case "h3":
        info.h3++;
        break;
      case "img": {
        info.images++;
        const alt = attr("alt");
        const src = attr("src") || attr("data-src") || "";
        if (alt === undefined) info.missingAlt++;
        if (info.imagesList.length < 30) {
          info.imagesList.push({
            src: scrub(src).slice(0, 160),
            hasAlt: alt !== undefined,
            emptyAlt: alt === "",
            loading: scrub(attr("loading") || "").slice(0, 16),
          });
        }
        break;
      }
      case "a":
        if (attr("href")) info.links++;
        break;
      case "script": {
        info.scripts++;
        const src = attr("src");
        if (src && info.externalScripts.length < 30) {
          info.externalScripts.push({
            src: scrub(src).slice(0, 180),
            defer: attr("defer") !== undefined,
            async: attr("async") !== undefined,
            type: scrub(attr("type") || "classic").slice(0, 24),
          });
        }
        break;
      }
      default:
        break;
    }
  }
  return info;
}
