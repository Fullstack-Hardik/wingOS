import { parse } from "parse5";
import { scrub } from "./inspect.mjs";
// Parse inert response text. No scripts, images or links are loaded.
export function htmlInfo(text) {
  const info = {
    title: "",
    description: false,
    h1: 0,
    images: 0,
    missingAlt: 0,
  };
  const stack = [parse(text)];
  while (stack.length) {
    const node = stack.pop();
    if (node.childNodes) for (const child of node.childNodes) stack.push(child);
    if (!node.tagName) continue;
    const attr = (key) => node.attrs.find((a) => a.name === key)?.value;
    if (node.tagName === "title")
      info.title = scrub(node.childNodes[0]?.value || "")
        .trim()
        .slice(0, 150);
    if (
      node.tagName === "meta" &&
      attr("name")?.toLowerCase() === "description" &&
      attr("content")?.trim()
    )
      info.description = true;
    if (node.tagName === "h1") info.h1++;
    if (node.tagName === "img") {
      info.images++;
      if (attr("alt") === undefined) info.missingAlt++;
    }
  }
  return info;
}
