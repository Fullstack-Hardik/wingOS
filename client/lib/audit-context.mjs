// Pack IDs by status. Keep measured examples only for actionable rows.
export function auditContext(report, focus, commit, syncError) {
  if (!report) return null;
  const lab = focus?.local ? report.localReport : report;
  if (!lab || lab.runtimeError) return null;
  const groups = {};
  const examples = [];
  const categories = Object.entries(lab.categories || {});
  categories.sort(([a], [b]) => Number(b === focus?.id) - Number(a === focus?.id));
  for (const [id, category] of categories) {
    const rows = category.audits || [];
    const statuses = {};
    for (const status of ["failed", "error", "warning", "manual", "info", "passed"]) {
      const matches = rows.filter(row => row.status === status);
      if (!matches.length) continue;
      const names = matches.map(row => row.id || row.title);
      const list = names.join(", ");
      statuses[status] = { count: names.length, ids: list.length > 475 ? list.slice(0, 475).replace(/, [^,]*$/, "") + " …" : list };
      if (!["failed", "error", "warning"].includes(status)) continue;
      for (const row of matches) {
        if (examples.length >= 10) break;
        const sample = row.items?.[0];
        examples.push([row.id, row.title, row.displayValue, sample?.selector || sample?.url, sample?.reason]
          .filter(Boolean).join(" · ").slice(0, 220));
      }
    }
    groups[id] = { score: category.score, ...statuses };
  }
  return {
    focus: focus?.id, provider: lab.provider || "local", device: lab.formFactor,
    measuredAt: lab.fetchedAt, repoAtRun: report.repoAtRun?.slice(0, 12),
    source: syncError ? "sync failed" : !report.repoAtRun || !commit ? "unverified"
      : report.repoAtRun === commit ? "same revision" : "revision changed since audit",
    metrics: Object.fromEntries(["fcpMs", "lcpMs", "tbtMs", "cls", "speedIndexMs"]
      .map(key => [key, lab.metrics?.[key]])),
    groups, examples,
  };
}

export function changedPaths(before, after) {
  if (!before || before.repo !== after.repo || before.truncated || after.truncated) return;
  const visible = tree => new Map(tree.files.filter(f => !f.sensitive && f.sha).map(f => [f.path, f.sha]));
  const old = visible(before);
  const next = visible(after);
  const changes = [];
  for (const [path, sha] of next) {
    if (old.get(path) !== sha) changes.push({ path, change: old.has(path) ? "modified" : "added" });
  }
  for (const path of old.keys()) if (!next.has(path)) changes.push({ path, change: "deleted" });
  return { from: before.commit.slice(0, 12), count: changes.length, files: changes.slice(0, 12) };
}
