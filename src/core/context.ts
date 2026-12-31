/**
 * PRD §5 deterministic variant fallback, shared by the app shell and the validator.
 */
import type { BuilderFrame, BuilderGroup, ContextDimension, Entry } from "./schema.ts";

/** Active context: dimension id -> option id. */
export type ActiveContext = Readonly<Record<string, string>>;

export type ResolvedVia = "exact" | "partial" | "base";

export interface ResolvedText {
  native: string;
  romanization: string;
  ipa: string;
  prosodyLabel?: string | undefined;
  status: Entry["status"];
  audioId?: string | undefined;
  via: ResolvedVia;
}

export function parseDimensionKey(key: string): Array<[string, string]> {
  if (key === "") return [];
  return key.split(",").map((pair) => {
    const [dim = "", opt = ""] = pair.split("=");
    return [dim, opt];
  });
}

export function makeDimensionKey(context: ActiveContext): string {
  return Object.keys(context)
    .sort()
    .map((dim) => `${dim}=${context[dim]}`)
    .join(",");
}

export function defaultContext(dimensions: readonly ContextDimension[]): Record<string, string> {
  return Object.fromEntries(dimensions.map((d) => [d.id, d.defaultOptionId]));
}

/**
 * Picks the best candidate for the active context: (1) exact key, else (2) the
 * candidate whose pairs all agree with the context and match the most dimensions
 * (ties: first declared), else (3) null so the caller uses its base.
 */
export function pickByDimensionKey<T extends { dimensionKey: string }>(
  candidates: readonly T[],
  context: ActiveContext,
): { item: T; via: Exclude<ResolvedVia, "base"> } | null {
  const activeKey = makeDimensionKey(context);
  const exact = candidates.find((c) => c.dimensionKey === activeKey);
  if (exact) return { item: exact, via: "exact" };

  let best: T | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const pairs = parseDimensionKey(candidate.dimensionKey);
    if (pairs.length === 0) continue;
    if (!pairs.every(([dim, opt]) => context[dim] === opt)) continue;
    if (pairs.length > bestScore) {
      best = candidate;
      bestScore = pairs.length;
    }
  }
  return best ? { item: best, via: "partial" } : null;
}

export function resolveEntry(entry: Entry, context: ActiveContext): ResolvedText {
  const picked = pickByDimensionKey(entry.variants ?? [], context);
  const source = picked ? picked.item : entry;
  return {
    native: source.native,
    romanization: source.romanization,
    ipa: source.ipa,
    prosodyLabel: source.prosodyLabel,
    status: source.status,
    audioId: source.audioId,
    via: picked ? picked.via : "base",
  };
}

export function resolveFrame(group: BuilderGroup, context: ActiveContext): BuilderFrame {
  const picked = pickByDimensionKey(group.frames, context);
  if (picked) return picked.item;
  const base = group.frames.find((f) => f.dimensionKey === "") ?? group.frames[0];
  if (!base) throw new Error(`builder group ${group.id} has no frames`);
  return base;
}

export interface ComposedPhrase {
  native: string;
  romanization: string;
  ipa: string;
  glossEn: string;
}

/** Fixed-frame substitution with pre-inflected slot entries; no morphology. */
export function composeBuilder(
  group: BuilderGroup,
  slotChoices: Readonly<Record<string, string>>,
  entries: Readonly<Record<string, Entry>>,
  context: ActiveContext,
): ComposedPhrase {
  const frame = resolveFrame(group, context);
  const fill = (template: string, pick: (e: Entry, r: ResolvedText) => string) =>
    template.replace(/\{([a-z0-9._-]+)\}/g, (match, slotId: string) => {
      const entryId = slotChoices[slotId];
      const entry = entryId ? entries[entryId] : undefined;
      return entry ? pick(entry, resolveEntry(entry, context)) : match;
    });
  return {
    native: fill(frame.nativeTemplate, (_e, r) => r.native),
    romanization: fill(frame.romanizationTemplate, (_e, r) => r.romanization),
    ipa: fill(frame.ipaTemplate, (_e, r) => r.ipa),
    glossEn: fill(frame.glossEnTemplate, (e) => e.glossEn),
  };
}

/** Every full context over the given dimension ids (cartesian product). */
export function allContexts(
  dimensions: readonly ContextDimension[],
  dimensionIds: readonly string[],
): Array<Record<string, string>> {
  let result: Array<Record<string, string>> = [{}];
  for (const dimId of dimensionIds) {
    const dim = dimensions.find((d) => d.id === dimId);
    if (!dim) continue;
    result = result.flatMap((ctx) => dim.options.map((o) => ({ ...ctx, [dimId]: o.id })));
  }
  return result;
}
