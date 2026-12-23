import { parse } from "parse5";
import { scrub } from "./inspect-utils.mjs";

// Parse inert HTML text without executing scripts or fetching subresources.
export function htmlInfo(text) {
  const info = {
    title: "",
    description: false,
    descriptionText: "",
    canonical: "",
    ogTitle: "",
    ogImage: false,
    viewport: false,
    robots: "",
    lang: "",
    h1: 0,
    h2: 0,
    images: 0,
    missingAlt: 0,
    links: 0,
    scripts: 0,
  };
  const stack = [parse(text)];
  while (stack.length) {
    const node = stack.pop();
    if (node.childNodes) {
      for (const child of node.childNodes) stack.push(child);
    }
    if (!node.tagName) continue;
    const attr = (key) => node.attrs?.find((a) => a.name === key)?.value;
    switch (node.tagName) {
      case "html":
        info.lang = scrub(attr("lang") || "").slice(0, 24);
        break;
      case "title":
        if (!info.title) {
          info.title = scrub(node.childNodes?.[0]?.value || "")
            .trim()
            .slice(0, 150);
        }
        break;
      case "meta": {
        const name = attr("name")?.toLowerCase();
        const prop = attr("property")?.toLowerCase();
        const content = attr("content")?.trim() || "";
        if (name === "description" && content) {
          info.description = true;
          info.descriptionText = scrub(content).slice(0, 200);
        }
        if (name === "viewport" && content) info.viewport = true;
        if (name === "robots" && content) info.robots = scrub(content).slice(0, 80);
        if (prop === "og:title" && content) info.ogTitle = scrub(content).slice(0, 150);
        if (prop === "og:image" && content) info.ogImage = true;
        break;
      }
      case "link":
        if (attr("rel")?.toLowerCase() === "canonical" && attr("href")) {
          info.canonical = scrub(attr("href")).slice(0, 200);
        }
        break;
      case "h1":
        info.h1++;
        break;
      case "h2":
        info.h2++;
        break;
      case "img":
        info.images++;
        if (attr("alt") === undefined) info.missingAlt++;
        break;
      case "a":
        if (attr("href")) info.links++;
        break;
      case "script":
        info.scripts++;
        break;
      default:
        break;
    }
  }
  return info;
}
