// Verify all literal relative imports resolve before a production build is deployed.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname, resolve, relative } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const ignored = new Set(["node_modules", ".wingos", ".git", ".next", "test-results", "playwright-report"]);
function* sources(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (entry.isFile() && entry.name.endsWith(".mjs")) yield path;
  }
}

test("all server modules have their literal local import targets present", () => {
  const missing = [];
  const imports = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g;
  for (const path of sources(root)) {
    // Skip this file: its regular expression is itself an import-like string.
    if (path === fileURLToPath(import.meta.url)) continue;
    for (const [, specifier] of readFileSync(path, "utf8").matchAll(imports)) {
      const target = resolve(dirname(path), specifier);
      if (!existsSync(target)) missing.push(relative(root, path) + " -> " + specifier);
    }
  }
  assert.deepEqual(missing, [], "Missing local server modules");
});
