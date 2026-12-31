import type { LanguagePack } from "../core/schema.ts";

/**
 * Quick Repair phrases: the say-lines of the pack's "repair" scripts, or, if a pack
 * has none, every repair phrase referenced by its scripts (first-seen order).
 */
export function repairEntryIds(pack: LanguagePack): string[] {
  const fromRepairScripts = pack.scripts
    .filter((s) => s.category === "repair")
    .flatMap((s) =>
      [...s.steps].sort((a, b) => a.stepOrder - b.stepOrder).map((st) => st.sayEntryId),
    );
  const ids = fromRepairScripts.length
    ? fromRepairScripts
    : pack.scripts.flatMap((s) => s.steps.flatMap((st) => st.repairIds));
  return [...new Set(ids)].filter((id) => pack.entries[id] !== undefined);
}
