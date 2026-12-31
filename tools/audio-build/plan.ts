/**
 * Synthesis plan: every entry, variant, and pregenerated builder combo, with the
 * voice it should use and whether its existing clip is still fresh (§6.4).
 */
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { composeBuilder, defaultContext, parseDimensionKey } from "../../src/core/context.ts";
import type { LanguagePack, SynthesisConfig } from "../../src/core/schema.ts";
import { synthesisHash, textHash } from "../lib/audio-hash.ts";
import { type AudioBuildConfig, type VoiceTier, voiceTier } from "./config.ts";

export const PIPELINE_VERSION = "yan-audio-2";

export type ItemKind = "entry" | "variant" | "combo";
export type ItemState = "fresh" | "new" | "changed";

export interface PlanItem {
  audioId: string;
  kind: ItemKind;
  /** Manifest `entryId`: the entry, or the builder group for combos. */
  ownerId: string;
  /** Variant index for kind "variant". */
  variantIndex?: number;
  native: string;
  /** Commons file title when this clip comes from a human recording (amendment A4). */
  recording?: string;
  /** IPA of the same text; its syllable count drives the clip quality gate. */
  ipa: string;
  voiceId: string;
  textHash: string;
  synthesisHash: string;
  filePath: string;
  state: ItemState;
}

export interface Plan {
  packId: string;
  /** Entry/builder-group ids an `--only` run is limited to; null for a full run. */
  scope: ReadonlySet<string> | null;
  synthesisConfig: SynthesisConfig;
  items: PlanItem[];
  /** Unique clips that must be synthesised (items sharing text+voice+settings share one file). */
  toSynthesize: PlanItem[];
  charsByTier: Partial<Record<VoiceTier, number>>;
  estimatedUsd: number;
  /** Changes whenever the text, voice, or settings to be synthesised change. */
  planHash: string;
}

export function synthesisConfigFor(s: AudioBuildConfig["synthesis"]): SynthesisConfig {
  return {
    pipelineVersion: PIPELINE_VERSION,
    requestEncoding: "LINEAR16",
    sampleRateHertz: s.sampleRateHertz,
    speakingRate: s.speakingRate,
    outputCodec: "mp3",
    bitrateKbps: s.bitrateKbps,
    channels: 1,
    loudnessLufs: s.loudnessLufs,
    trimSilence: s.trimSilence,
  };
}

/** Billable characters: Unicode code points of the input text (no SSML is sent). */
export const billableChars = (text: string) => [...text].length;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Voice for an item: a per-entry override for base entries, else the first context
 * rule whose pairs all hold, else the default voice.
 */
export function voiceFor(
  config: AudioBuildConfig,
  context: Readonly<Record<string, string>>,
  baseEntryId?: string,
) {
  const override = baseEntryId
    ? config.voices.byEntry.find((r) => r.entryIds.includes(baseEntryId))
    : undefined;
  if (override) return override.voice;
  const rule = config.voices.byContext.find((r) =>
    parseDimensionKey(r.dimensionKey).every(([dim, opt]) => context[dim] === opt),
  );
  return rule?.voice ?? config.voices.default;
}

export function buildPlan(
  pack: LanguagePack,
  config: AudioBuildConfig,
  packDir: string,
  only?: ReadonlySet<string>,
  /** audioIds to re-synthesise even if fresh (e.g. clips that failed `qa`). */
  redo?: ReadonlySet<string>,
): Plan {
  const unknown = [
    ...config.voices.byEntry.flatMap((r) => r.entryIds),
    ...config.recordings.map((r) => r.entryId),
  ].filter((id) => !pack.entries[id]);
  if (unknown.length)
    throw new Error(`voices.byEntry/recordings list unknown entries: ${unknown.join(", ")}`);
  const recordingFor = new Map(config.recordings.map((r) => [r.entryId, r.commonsFile]));
  const synthesisConfig = synthesisConfigFor(config.synthesis);
  const sHash = synthesisHash(synthesisConfig);
  const defaults = defaultContext(pack.contextDimensions);
  const items: PlanItem[] = [];

  const add = (
    item: Omit<PlanItem, "textHash" | "synthesisHash" | "filePath" | "state" | "voiceId">,
    context: Record<string, string>,
  ) => {
    const recording = item.kind === "entry" ? recordingFor.get(item.ownerId) : undefined;
    // The recording's title stands in for the voice, so swapping files changes textHash.
    const voiceId = recording
      ? `commons:${recording}`
      : voiceFor(config, context, item.kind === "entry" ? item.ownerId : undefined);
    const tHash = textHash(item.native, pack.speechLang, voiceId);
    const filePath = `${tHash.slice(0, 16)}-${sHash.slice(0, 8)}.mp3`;
    const existing = pack.audioManifest[item.audioId];
    const fileOk = existing && existsSync(join(packDir, "audio", existing.filePath));
    const fresh =
      !redo?.has(item.audioId) &&
      existing &&
      fileOk &&
      existing.textHash === tHash &&
      existing.synthesisHash === sHash &&
      existing.voiceId === voiceId &&
      statSync(join(packDir, "audio", existing.filePath)).size === existing.bytes;
    items.push({
      ...item,
      ...(recording ? { recording } : {}),
      voiceId,
      textHash: tHash,
      synthesisHash: sHash,
      filePath: fresh ? existing.filePath : filePath,
      state: fresh ? "fresh" : existing ? "changed" : "new",
    });
  };

  for (const entry of Object.values(pack.entries)) {
    if (only && !only.has(entry.id)) continue;
    add(
      {
        audioId: entry.audioId ?? `a.${entry.id}`,
        kind: "entry",
        ownerId: entry.id,
        native: entry.native,
        ipa: entry.ipa,
      },
      defaults,
    );
    (entry.variants ?? []).forEach((v, i) => {
      add(
        {
          audioId: v.audioId ?? `a.${entry.id}.${slug(v.dimensionKey)}`,
          kind: "variant",
          ownerId: entry.id,
          variantIndex: i,
          native: v.native,
          ipa: v.ipa,
        },
        { ...defaults, ...Object.fromEntries(parseDimensionKey(v.dimensionKey)) },
      );
    });
  }
  for (const group of pack.builderGroups) {
    if (only && !only.has(group.id)) continue;
    for (const combo of group.pregeneratedCombos ?? []) {
      const ctx = Object.fromEntries(parseDimensionKey(combo.dimensionKey));
      const phrase = composeBuilder(group, combo.slotChoices, pack.entries, ctx);
      add(
        {
          audioId: combo.audioId,
          kind: "combo",
          ownerId: group.id,
          native: phrase.native,
          ipa: phrase.ipa,
        },
        { ...defaults, ...ctx },
      );
    }
  }

  const ids = new Map<string, number>();
  for (const item of items) ids.set(item.audioId, (ids.get(item.audioId) ?? 0) + 1);
  const dupes = [...ids].filter(([, n]) => n > 1).map(([id]) => id);
  if (dupes.length) throw new Error(`audioIds declared more than once: ${dupes.join(", ")}`);

  // Files are content-addressed and written atomically, so an existing file with the
  // planned name is a complete clip for exactly this text, voice, and settings: reuse it
  // (covers interrupted runs and clips shared with items outside an --only scope).
  const unique = new Map<string, PlanItem>();
  for (const item of items) {
    if (item.state === "fresh" || unique.has(item.filePath)) continue;
    if (!redo?.has(item.audioId) && existsSync(join(packDir, "audio", item.filePath))) continue;
    unique.set(item.filePath, item);
  }
  const toSynthesize = [...unique.values()];

  const charsByTier: Partial<Record<VoiceTier, number>> = {};
  let estimatedUsd = 0;
  for (const item of toSynthesize) {
    if (item.recording) continue; // recordings are free
    const tier = voiceTier(item.voiceId);
    if (!tier) throw new Error(`Unknown voice tier for "${item.voiceId}"; cannot price it.`);
    const rate = config.pricing.usdPerMillionChars[tier];
    if (rate === undefined) throw new Error(`No price for tier ${tier} in audio.config.json.`);
    const chars = billableChars(item.native);
    charsByTier[tier] = (charsByTier[tier] ?? 0) + chars;
    estimatedUsd += (chars * rate) / 1_000_000;
  }

  const planHash = createHash("sha256")
    .update(
      JSON.stringify([
        pack.id,
        toSynthesize.map((i) => [i.audioId, i.filePath, i.voiceId, i.native]),
        config.pricing,
      ]),
    )
    .digest("hex");

  return {
    packId: pack.id,
    scope: only ?? null,
    synthesisConfig,
    items,
    toSynthesize,
    charsByTier,
    estimatedUsd,
    planHash,
  };
}
