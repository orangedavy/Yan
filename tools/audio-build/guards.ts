/** §6.4 cost and licensing guardrails, enforced before any billable synthesis. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_TAKES } from "./apply.ts";
import type { AudioBuildConfig } from "./config.ts";
import type { Plan } from "./plan.ts";

export const BUDGET_USD = 5;

export interface DryRunStamp {
  packId: string;
  planHash: string;
  estimatedUsd: number;
  at: string;
}

const stampFile = (cacheDir: string, packId: string) =>
  join(cacheDir, "dry-runs", `${packId}.json`);

export function recordDryRun(cacheDir: string, plan: Plan, now = new Date()) {
  mkdirSync(join(cacheDir, "dry-runs"), { recursive: true });
  const stamp: DryRunStamp = {
    packId: plan.packId,
    planHash: plan.planHash,
    estimatedUsd: plan.estimatedUsd,
    at: now.toISOString(),
  };
  writeFileSync(stampFile(cacheDir, plan.packId), `${JSON.stringify(stamp, null, 2)}\n`);
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Reasons synthesis must not run; empty means it may proceed. */
export function synthesisBlockers(
  plan: Plan,
  config: AudioBuildConfig,
  cacheDir: string,
  opts: { budgetOverride?: string | undefined; today?: Date } = {},
): string[] {
  const blockers: string[] = [];
  const file = stampFile(cacheDir, plan.packId);
  const stamp: DryRunStamp | null = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : null;
  if (!stamp || stamp.planHash !== plan.planHash)
    blockers.push(
      "Run --dry-run first: there is no dry-run for exactly this text, voice, and pricing.",
    );
  if (config.pricing.checkedOn !== localDate(opts.today ?? new Date()))
    blockers.push(
      `Pricing was last checked ${config.pricing.checkedOn}. Re-check ${config.pricing.source} today and update pricing.checkedOn.`,
    );
  if (!config.license.approvedBy)
    blockers.push(
      "license.approvedBy is empty: the terms must be reviewed and approved before synthesis.",
    );
  if (plan.estimatedUsd * MAX_TAKES > BUDGET_USD && !opts.budgetOverride)
    blockers.push(
      `Worst-case estimate US$${(plan.estimatedUsd * MAX_TAKES).toFixed(2)} exceeds US$${BUDGET_USD}. Ask Davy, then pass --approve-over-budget "<reason>".`,
    );
  return blockers;
}

export function formatPlan(plan: Plan, config: AudioBuildConfig): string {
  const counts = { fresh: 0, new: 0, changed: 0 };
  for (const i of plan.items) counts[i.state]++;
  const voices = [...new Set(plan.toSynthesize.map((i) => i.voiceId))];
  const lines = [
    `Pack ${plan.packId}: ${plan.items.length} clips declared — ${counts.fresh} fresh, ${counts.new} new, ${counts.changed} modified`,
    `To synthesise: ${plan.toSynthesize.length} unique clip(s)${voices.length ? ` with ${voices.join(", ")}` : ""}`,
  ];
  for (const [tier, chars] of Object.entries(plan.charsByTier)) {
    const rate =
      config.pricing.usdPerMillionChars[tier as keyof typeof config.pricing.usdPerMillionChars];
    lines.push(`  ${tier}: ${chars.toLocaleString("en")} billable characters × US$${rate}/1M`);
  }
  lines.push(
    `Estimated cost: US$${plan.estimatedUsd.toFixed(4)} (conservative: assumes no free tier remains; billing is the authority)`,
    `Rejected takes are re-synthesised (up to ${MAX_TAKES} calls per clip), so the worst case is US$${(plan.estimatedUsd * MAX_TAKES).toFixed(4)}`,
    `Rates checked ${config.pricing.checkedOn} at ${config.pricing.source}`,
  );
  return lines.join("\n");
}
