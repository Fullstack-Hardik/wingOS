import test from "node:test";
import assert from "node:assert/strict";
import { keepReport, readReport } from "../lighthouse-reports.mjs";

test("Lighthouse HTML is private, temporary and bounded", t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const id = keepReport("owner", "<html>result</html>");
  assert.equal(readReport("owner", id), "<html>result</html>");
  assert.equal(readReport("other", id), null);
  assert.equal(keepReport("anon", "html"), null);
  assert.equal(keepReport("owner", "x".repeat(3200000)), null);
  t.mock.timers.tick(300001);
  assert.equal(readReport("owner", id), null);
  const first = keepReport("owner", "first");
  for (let i = 0; i < 6; i++) keepReport("owner", "new");
  assert.equal(readReport("owner", first), null);
});
