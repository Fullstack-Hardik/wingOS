import { parser } from "@lezer/javascript";
const js = parser.configure({ dialect: "ts jsx" });
const routeMethod = /^(get|post|put|patch|delete|head|options|all)$/i;
const normalize = (file) => file.replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, "");
function relative(file, path) {
  const parts = file.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return normalize(parts.join("/"));
}
function join(prefix, path) {
  return prefix.replace(/\/$/, "") + (path === "/" && prefix ? "" : path);
}
// Read syntax trees without evaluating imports, handlers, or template expressions.
export function routePriority(item) {
  const p = item.path;
  if (/(?:^|\/)(?:tests?|__tests__|fixtures|examples)\/|\.(test|spec)\./i.test(p)) return -1;
  if (/(?:^|\/)(?:routes?|routers?|api)(?:\/|\.)|(?:routes?|router)\.[cm]?[jt]s$/i.test(p)) return 4;
  if (/(?:^|\/)(?:index|server|app|main)\.[cm]?[jt]s$/i.test(p)) return 3;
  if (/controller|package\.json/i.test(p)) return 2;
  return 0;
}
export function routeIndex() {
  const mounts = new Map(),
    candidates = [];
  function read(file, text) {
    const imports = new Map(),
      registered = new Set(["router", "app", "fastify", "server"]);
    const value = (node) => (node ? text.slice(node.from, node.to) : "");
    const lines = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === "\n") lines.push(i + 1);
    let line = 0;
    js.parse(text).iterate({
      enter(ref) {
        if (candidates.length >= 1200) return false;
        if (!["ImportDeclaration", "VariableDeclaration", "CallExpression"].includes(ref.name)) return;
        const node = ref.node;
        if (ref.name !== "CallExpression") {
          const declaration = value(node).slice(0, 500);
          const binding = declaration.match(
            /^(?:import\s+|(?:const|let|var)\s+)([\w$]+)\s*(?:from\s*|=\s*require\s*\(\s*)['"](\.[^'"]+)['"]/,
          );
          if (binding) imports.set(binding[1], relative(file, binding[2]));
          const router = declaration.match(/^(?:const|let|var)\s+([\w$]+)\s*=\s*(?:express\.)?Router\s*\(/);
          if (router) registered.add(router[1]);
          return;
        }
        const member = node.firstChild;
        if (member?.name !== "MemberExpression") return;
        const method = value(member.lastChild);
        if (method !== "use" && !routeMethod.test(method)) return;
        let root = member.firstChild;
        let args = node.lastChild;
        for (let n = 0; n < 10 && root?.name === "CallExpression"; n++) {
          if (value(root.firstChild?.lastChild) === "route") {
            args = root.lastChild;
            root = root.firstChild.firstChild;
            break;
          }
          root = root.firstChild?.firstChild;
        }
        if (!registered.has(value(root))) return;
        const literal = args?.firstChild?.nextSibling;
        if (!["String", "TemplateString"].includes(literal?.name)) return;
        const path = value(literal).slice(1, -1);
        if (!/^\/[\w./:*~-]*$/.test(path)) return;
        if (method === "use") {
          for (let a = literal.nextSibling; a; a = a.nextSibling) {
            const dest = imports.get(value(a));
            if (!dest) continue;
            const links = mounts.get(dest) || [];
            if (links.length < 12) links.push({ parent: normalize(file), path });
            mounts.set(dest, links);
          }
          return;
        }
        while (lines[line + 1] <= ref.from) line++;
        candidates.push({ file, line: line + 1, path, method: method.toUpperCase() });
      },
    });
  }
  function resolve(existing) {
    const seen = new Map();
    for (const route of [...existing, ...candidates]) {
      let budget = 60;
      function add(file, path, parents) {
        if (--budget < 0 || parents.includes(file) || parents.length > 10 || seen.size >= 1200) return;
        const links = mounts.get(file);
        if (links) {
          for (const link of links) add(link.parent, join(link.path, path), [...parents, file]);
          return;
        }
        seen.set(route.method + " " + path, { ...route, path });
      }
      add(normalize(route.file), route.path, []);
    }
    return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  }
  return { read, resolve };
}
