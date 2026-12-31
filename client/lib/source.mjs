import {indexModule} from "./symbols.mjs";
import {routeIndex,routePriority} from "./route-index.mjs";
import { analyzeCode, eligible, scrub } from "./inspect.mjs";

async function summarize(list, load, total = list.length) {
  const result = {
    modules:[],
    paths:list.map(item=>scrub(item.path)),
    routes: [],
    notes: [], middleware: [], guards: [], securitySignals: [],
    packages: [],
    imports: [],
    files: 0,
    skipped: 0,
    available: total,
  };
  const index=routeIndex();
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
      if (/(?:^|\/)package\.json$/i.test(item.path)) {
        try {
          const pkg = JSON.parse(text);
          for (const [name, version] of Object.entries({
            ...pkg.dependencies,
            ...pkg.devDependencies,
            ...pkg.optionalDependencies,
          })) {
            if (result.packages.length < 100) {
              result.packages.push({
                name: scrub(name),
                version: scrub(String(version)),
                file: scrub(item.path),
                dev: Boolean(pkg.devDependencies?.[name] && !pkg.dependencies?.[name] && !pkg.optionalDependencies?.[name]),
                optional: Boolean(pkg.optionalDependencies?.[name]),
              });
            }
          }
          result.files++;
        } catch {
          result.skipped++;
        }
        continue;
      }
      const part = analyzeCode(item.path, text);
      result.modules.push(indexModule(item.path,text));
      index.read(scrub(item.path),text);
      result.middleware.push(...part.middleware.slice(0,150-result.middleware.length));
      result.routes.push(...part.routes.slice(0, 300 - result.routes.length));
      result.notes.push(...part.notes.slice(0, 80 - result.notes.length));
      if (part.guards && result.guards.length < 80) result.guards.push(part.guards);
      if (part.securitySignals?.length && result.securitySignals.length < 120) {
        result.securitySignals.push(...part.securitySignals.slice(0, 120 - result.securitySignals.length));
      }
      for (const m of text.matchAll(/(?:import|from|require)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        if (result.imports.length < 240) {
          result.imports.push({ from: scrub(item.path), target: scrub(m[1]) });
        }
      }
      result.files++;
    } catch {
      result.skipped++;
    }
  }
  if (!result.files)
    throw Error(
      "No readable JS or TS files. Check the selection or GitHub rate limit.",
    );
  result.routes=index.resolve(result.routes);
  result.truncated=result.available>result.files||result.routes.length>=1200;
  return result;
}

export function fromFolder(files) {
  const list = Array.from(files, (file) => ({
    file,
    size: file.size,
    path: (file.webkitRelativePath || file.name).replace(/^[^/]+\//, ""),
  })).filter(
    (x) =>
      eligible(x.path, x.size) ||
      (/(?:^|\/)package\.json$/i.test(x.path) &&
        !/node_modules|\.next|dist|build/i.test(x.path)),
  );
  list.sort((a,b)=>routePriority(b)-routePriority(a));
  return summarize(list.slice(0, 300), (item) => item.file.text(), list.length);
}
