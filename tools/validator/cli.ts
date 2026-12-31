/**
 * Usage: node tools/validator/cli.ts --tier draft|verified [--pack <dir>]
 *        [--audio-budget-override "<reason>"] [--verbose] [--json]
 * Exit code 1 when any blocker is found for the chosen tier.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { LanguagePack } from "../../src/core/schema.ts";
import { scanUniversality } from "./universality.ts";
import {
  classify,
  type Issue,
  type ReportedIssue,
  type Tier,
  validateBundle,
  validatePack,
} from "./validate.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const PACKS_DIR = join(ROOT, "packs");
const FIXTURES_DIR = join(PACKS_DIR, "fixtures");
const BUNDLES_DIR = join(PACKS_DIR, "bundles");
const SHELL_DIR = join(ROOT, "src");

const { values } = parseArgs({
  options: {
    tier: { type: "string", default: "draft" },
    pack: { type: "string", multiple: true },
    "audio-budget-override": { type: "string" },
    verbose: { type: "boolean", default: false },
    json: { type: "boolean", default: false },
  },
});

if (values.tier !== "draft" && values.tier !== "verified") {
  console.error(`--tier must be "draft" or "verified" (got "${values.tier}")`);
  process.exit(2);
}
const tier: Tier = values.tier;

function findPackDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (existsSync(join(dir, "pack.json"))) return [dir];
  return readdirSync(dir)
    .map((name) => join(dir, name))
    .filter((p) => statSync(p).isDirectory())
    .flatMap(findPackDirs);
}

function readJson(file: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(readFileSync(file, "utf8")) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const reports: Array<{ target: string; issues: ReportedIssue[] }> = [];
const validPacks: LanguagePack[] = [];
const packDirs = values.pack?.map((p) => resolve(p)) ?? findPackDirs(PACKS_DIR);

for (const dir of packDirs) {
  const file = join(dir, "pack.json");
  const json = readJson(file);
  let issues: Issue[];
  if (!json.ok) {
    issues = [{ code: "json", path: "", message: json.error, blocksAt: "draft" }];
  } else {
    const result = validatePack(json.value, {
      packDir: dir,
      audioBudgetOverride: values["audio-budget-override"],
    });
    issues = result.issues;
    if (result.pack) validPacks.push(result.pack);
  }
  // Fixtures are deliberately draft test data and never part of a release.
  const isFixture = !relative(FIXTURES_DIR, dir).startsWith("..");
  reports.push({
    target: `${relative(ROOT, file)}${isFixture && tier === "verified" ? " (fixture: draft tier)" : ""}`,
    issues: classify(issues, isFixture ? "draft" : tier),
  });
}

if (!values.pack && existsSync(BUNDLES_DIR)) {
  const packIds = new Set(validPacks.map((p) => p.id));
  for (const name of readdirSync(BUNDLES_DIR).filter((n) => n.endsWith(".json"))) {
    const file = join(BUNDLES_DIR, name);
    const json = readJson(file);
    const issues: Issue[] = json.ok
      ? validateBundle(json.value, packIds)
      : [{ code: "json", path: "", message: json.error, blocksAt: "draft" }];
    reports.push({ target: relative(ROOT, file), issues: classify(issues, tier) });
  }
}

reports.push({
  target: "universality scan (src/)",
  issues: classify(scanUniversality(SHELL_DIR, validPacks, ROOT), tier),
});

const blockers = reports.reduce(
  (n, r) => n + r.issues.filter((i) => i.severity === "blocker").length,
  0,
);

if (values.json) {
  console.log(JSON.stringify({ tier, blockers, reports }, null, 2));
} else {
  console.log(`Yán validator — ${tier} tier\n`);
  for (const { target, issues } of reports) {
    const b = issues.filter((i) => i.severity === "blocker");
    const w = issues.filter((i) => i.severity === "warning");
    console.log(
      `${b.length ? "✗" : "✓"} ${target}: ${b.length} blocker(s), ${w.length} warning(s)`,
    );
    for (const i of b) console.log(`    BLOCKER [${i.code}] ${i.path}: ${i.message}`);
    if (values.verbose) {
      for (const i of w) console.log(`    warn    [${i.code}] ${i.path}: ${i.message}`);
    } else if (w.length) {
      const byCode = Map.groupBy(w, (i) => i.code);
      const summary = [...byCode].map(([code, list]) => `${code}×${list.length}`).join(", ");
      console.log(`    warnings: ${summary} (use --verbose for details)`);
    }
  }
  console.log(`\n${blockers ? `FAIL: ${blockers} blocker(s)` : "PASS"} at ${tier} tier`);
}
// exitCode (not process.exit) so piped output, e.g. --json, is fully flushed.
process.exitCode = blockers ? 1 : 0;
