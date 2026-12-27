import { createElement } from "react";
import { parseFragment } from "parse5";
import { marked } from "marked";
const allowed = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol li table tr tbody thead th td blockquote pre code strong em del b i u br hr div span sub sup".split(
    " ",
  ),
);

function documentPreview(html) {
  let remaining = 3500;
  function render(nodes, depth) {
    if (depth > 30 || remaining <= 0) return null;
    return nodes.map((node, i) => {
      if (--remaining < 0) return null;
      if (node.nodeName === "#text") return node.value;
      if (["script", "style", "iframe", "object", "svg", "template", "noscript"].includes(node.tagName))
        return null;
      if (!node.childNodes) return null;
      if (["br", "hr"].includes(node.tagName)) return createElement(node.tagName, { key: i });
      const children = render(node.childNodes, depth + 1);
      return allowed.has(node.tagName) ? createElement(node.tagName, { key: i }, children) : children;
    });
  }
  const content = render(parseFragment(html).childNodes, 0);
  return (
    <article className="labDocument">
      {content}
      {remaining <= 0 && <p>Preview shortened</p>}
    </article>
  );
}

export default function SafeMarkdown({ text }) {
  return documentPreview(marked.parse(text, { async: false }));
}
