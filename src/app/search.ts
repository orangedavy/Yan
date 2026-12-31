/** Offline pack search (PRD §6.3) over native, romanization, informal spellings, and gloss. */
import { type ActiveContext, resolveEntry } from "../core/context.ts";
import type { Entry, LanguagePack } from "../core/schema.ts";

/** Case-, width- and mark-insensitive form used on both sides of a comparison. */
export const fold = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface SearchHit {
  entry: Entry;
  rank: number;
}

export function searchEntries(
  pack: LanguagePack,
  query: string,
  context: ActiveContext,
  limit = 50,
): SearchHit[] {
  const q = fold(query);
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const entry of Object.values(pack.entries)) {
    const r = resolveEntry(entry, context);
    const forms = [r.native, r.romanization, entry.native, entry.romanization]
      .concat(entry.informalSpellings ?? [])
      .map(fold);
    const gloss = fold(entry.glossEn);
    let rank = Number.POSITIVE_INFINITY;
    for (const f of forms) {
      if (f === q) rank = Math.min(rank, 0);
      else if (f.startsWith(q)) rank = Math.min(rank, 1);
      else if (f.includes(q)) rank = Math.min(rank, 2);
    }
    if (gloss === q) rank = Math.min(rank, 1);
    else if (gloss.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) rank = Math.min(rank, 3);
    else if (gloss.includes(q)) rank = Math.min(rank, 4);
    if (Number.isFinite(rank)) hits.push({ entry, rank });
  }
  return hits
    .sort((a, b) => a.rank - b.rank || a.entry.glossEn.localeCompare(b.entry.glossEn))
    .slice(0, limit);
}
