#!/usr/bin/env node
/**
 * Measure coverage for every workspace package and fail if any included source
 * file is below the threshold.
 *
 * Usage:
 *   node scripts/coverage.mjs [--threshold=100] [--no-build] [--filter=parse]
 *
 * Coverage scope comes from each package's vitest config. A package whose
 * config does not set `coverage.include` still reports only the files its tests
 * loaded, which is why every library package sets it explicitly.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const args = new Set(process.argv.slice(2));
const thresholdArg = process.argv.find((arg) => arg.startsWith("--threshold="));
const filterArg = process.argv.find((arg) => arg.startsWith("--filter="));
const threshold = thresholdArg ? Number(thresholdArg.split("=")[1]) : 100;
const filter = filterArg ? filterArg.split("=")[1] : undefined;

if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
  console.error(`Invalid threshold: ${thresholdArg}`);
  process.exit(1);
}

function discoverTargets() {
  const targets = [];
  const packagesDir = join(root, "packages");
  for (const name of readdirSync(packagesDir).sort()) {
    const dir = join(packagesDir, name);
    const hasConfig =
      existsSync(join(dir, "vitest.config.ts")) ||
      existsSync(join(dir, "vitest.config.mts")) ||
      existsSync(join(dir, "vitest.config.js"));
    const hasTests = existsSync(join(dir, "src", "__tests__"));
    if (hasConfig && hasTests) targets.push(`packages/${name}`);
  }
  const web = join(root, "apps", "web");
  if (
    existsSync(join(web, "vitest.config.ts")) &&
    existsSync(join(web, "src"))
  ) {
    targets.push("apps/web");
  }
  return targets;
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function percent(value) {
  return typeof value === "number" ? value : 0;
}

function summarize(summary) {
  const failures = [];
  for (const [file, data] of Object.entries(summary)) {
    if (file === "total") continue;
    const metrics = {
      statements: percent(data.statements?.pct),
      branches: percent(data.branches?.pct),
      functions: percent(data.functions?.pct),
      lines: percent(data.lines?.pct),
    };
    const below = Object.entries(metrics).filter(
      ([, value]) => value < threshold
    );
    if (below.length > 0) {
      failures.push({
        file,
        metrics,
        below: below.map(([name]) => name),
      });
    }
  }
  return failures;
}

const targets = discoverTargets().filter(
  (target) => !filter || target.includes(filter)
);

if (targets.length === 0) {
  console.error("No coverage targets found.");
  process.exit(1);
}

if (!args.has("--no-build")) {
  console.log("Building workspace before coverage...");
  const build = run("bun", ["run", "build"], root);
  if (build.status !== 0) {
    process.stdout.write(build.stdout);
    process.stderr.write(build.stderr);
    console.error("Build failed.");
    process.exit(1);
  }
}

let failed = false;
const rows = [];
const totals = {
  statements: { total: 0, covered: 0, skipped: 0 },
  branches: { total: 0, covered: 0, skipped: 0 },
  functions: { total: 0, covered: 0, skipped: 0 },
  lines: { total: 0, covered: 0, skipped: 0 },
};

function addTotals(total) {
  for (const metric of Object.keys(totals)) {
    const value = total?.[metric];
    if (!value) continue;
    totals[metric].total += value.total ?? 0;
    totals[metric].covered += value.covered ?? 0;
    totals[metric].skipped += value.skipped ?? 0;
  }
}

function pct(metric) {
  const value = totals[metric];
  if (value.total === 0) return 100;
  return Math.floor((value.covered / value.total) * 10000) / 100;
}

for (const target of targets) {
  const cwd = join(root, target);
  process.stdout.write(`\n=== ${target} ===\n`);

  const result = run(
    "bunx",
    [
      "vitest",
      "run",
      "--coverage",
      "--coverage.reporter=json-summary",
      "--coverage.reporter=text-summary",
    ],
    cwd
  );

  if (result.status !== 0) {
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
    console.error(`${target}: tests or coverage failed.`);
    failed = true;
    rows.push({ target, status: "FAILED" });
    continue;
  }

  const summaryPath = join(cwd, "coverage", "coverage-summary.json");
  if (!existsSync(summaryPath)) {
    console.error(`${target}: no coverage summary written.`);
    failed = true;
    rows.push({ target, status: "NO SUMMARY" });
    continue;
  }

  const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
  const total = summary.total;
  addTotals(total);
  const failures = summarize(summary);

  rows.push({
    target,
    status: failures.length === 0 ? "OK" : "LOW",
    lines: percent(total.lines?.pct),
    branches: percent(total.branches?.pct),
    statements: percent(total.statements?.pct),
    functions: percent(total.functions?.pct),
    failures,
  });

  if (failures.length > 0) {
    failed = true;
    for (const failure of failures) {
      console.error(
        `${target}: ${failure.file} is below ${threshold}% ` +
          `(lines ${failure.metrics.lines}%, branches ${failure.metrics.branches}%, ` +
          `functions ${failure.metrics.functions}%, statements ${failure.metrics.statements}%)`
      );
    }
  }
}

console.log("\n=== Coverage summary ===");
console.log(
  ["target", "lines", "branches", "functions", "statements"]
    .map((label) => label.padEnd(30))
    .join("")
);
for (const row of rows) {
  const cells =
    row.status === "OK" || row.status === "LOW"
      ? [
          row.target,
          `${row.lines}%`,
          `${row.branches}%`,
          `${row.functions}%`,
          `${row.statements}%`,
        ]
      : [row.target, row.status, "", "", ""];
  console.log(cells.map((cell) => String(cell).padEnd(30)).join(""));
}

const mergedTotal = {
  lines: { ...totals.lines, pct: pct("lines") },
  statements: { ...totals.statements, pct: pct("statements") },
  functions: { ...totals.functions, pct: pct("functions") },
  branches: { ...totals.branches, pct: pct("branches") },
};

console.log(
  `\nAggregate: lines ${mergedTotal.lines.pct}%, branches ${mergedTotal.branches.pct}%, ` +
    `functions ${mergedTotal.functions.pct}%, statements ${mergedTotal.statements.pct}%`
);

// The coverage-badge action reads this file from the repository root.
const mergedPath = join(root, "coverage", "coverage-summary.json");
mkdirSync(join(root, "coverage"), { recursive: true });
writeFileSync(
  mergedPath,
  `${JSON.stringify({ total: mergedTotal }, null, 2)}\n`
);
console.log(`Merged coverage summary written to ${mergedPath}`);

if (failed) {
  console.error(`\nCoverage gate failed at ${threshold}%.`);
  process.exit(1);
}

console.log(`\nCoverage gate passed at ${threshold}%.`);
