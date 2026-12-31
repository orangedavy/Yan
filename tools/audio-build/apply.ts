/**
 * Runs a plan: synthesises missing clips, writes content-addressed MP3s, records
 * audioIds + manifest entries in the pack, and removes stale clips.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { AudioManifestEntry, LanguagePack } from "../../src/core/schema.ts";
import { ClipQualityError, processClip } from "./clip.ts";
import { type AudioBuildConfig, licenseNote } from "./config.ts";
import type { Plan } from "./plan.ts";
import { type Attribution, commonsSource, type RecordingSource } from "./recordings.ts";
import type { Synthesizer } from "./synth.ts";

/** Generative voices vary per call, so a rejected take is re-synthesised up to this many times. */
export const MAX_TAKES = 4;

export function pitchCheckFor(config: AudioBuildConfig, voiceId: string) {
  return {
    checkTones: config.qa.checkTones,
    referenceHz: config.qa.referenceF0Hz[voiceId],
    toleranceSemitones: config.qa.toleranceSemitones,
  };
}

function recordingFields(
  attribution: Attribution | undefined,
  config: AudioBuildConfig,
  note: string,
) {
  if (!attribution) return { provider: config.license.provider, licenseNote: note };
  return {
    provider: "Wikimedia Commons (openly licensed recording)",
    licenseNote: `${attribution.license}, ${attribution.author}, ${attribution.sourceUrl}; trimmed and level-adjusted`,
    source: "recording" as const,
    attribution,
  };
}

export interface ApplyOptions {
  concurrency?: number;
  log?: (line: string) => void;
  now?: () => Date;
  process?: typeof processClip;
  recordings?: RecordingSource;
  /** Where downloaded recordings are cached (default: tools/audio-build/.cache). */
  cacheDir?: string;
}

async function pool<T>(items: readonly T[], size: number, run: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await run(item);
    }
  });
  await Promise.all(workers);
}

export async function applyPlan(
  pack: LanguagePack,
  plan: Plan,
  config: AudioBuildConfig,
  packDir: string,
  synth: Synthesizer,
  options: ApplyOptions = {},
): Promise<LanguagePack> {
  const log = options.log ?? (() => {});
  const process = options.process ?? processClip;
  const recordings =
    options.recordings ?? commonsSource(options.cacheDir ?? join(import.meta.dirname, ".cache"));
  /** Keyed by recording title: entries sharing a recording share one fetch. */
  const attributions = new Map<string, Attribution>();
  const audioDir = join(packDir, "audio");
  mkdirSync(audioDir, { recursive: true });

  let done = 0;
  let takes = 0;
  const failures: string[] = [];
  const needsListening: string[] = [];
  await pool(plan.toSynthesize, options.concurrency ?? 3, async (item) => {
    let mp3: Buffer | null = null;
    let reason = "";
    if (item.recording) {
      // Human recordings cannot be retaken: process once (trim + gain), no tone check.
      const { wav, attribution } = await recordings.fetch(
        item.recording,
        plan.synthesisConfig.sampleRateHertz,
      );
      attributions.set(item.recording, attribution);
      try {
        mp3 = await process(wav, plan.synthesisConfig);
      } catch (e) {
        if (!(e instanceof ClipQualityError)) throw e;
        failures.push(`${item.audioId} (${item.recording}): ${e.message}`);
        return;
      }
    }
    for (let take = 1; !item.recording && take <= MAX_TAKES && !mp3; take++) {
      takes++;
      const wav = await synth.synthesize(
        item.native,
        item.voiceId,
        pack.speechLang,
        plan.synthesisConfig,
      );
      try {
        mp3 = await process(
          wav,
          plan.synthesisConfig,
          item.ipa,
          pitchCheckFor(config, item.voiceId),
        );
      } catch (e) {
        if (!(e instanceof ClipQualityError)) throw e;
        reason = e.message;
        log(`  retake ${item.audioId} (${take}/${MAX_TAKES}): ${reason}`);
        // Last take failing only the pitch check: keep it (the tracker can be wrong) and flag it.
        if (take === MAX_TAKES && e.pitchOnly) {
          mp3 = await process(wav, plan.synthesisConfig, item.ipa);
          needsListening.push(`${item.audioId} "${item.native}": ${reason}`);
        }
      }
    }
    if (!mp3) {
      failures.push(`${item.audioId} "${item.native}": ${reason}`);
      return;
    }
    // Atomic: a file with the final name is always complete (the planner relies on this).
    const tmp = join(audioDir, `.${item.filePath}.tmp`);
    writeFileSync(tmp, mp3);
    renameSync(tmp, join(audioDir, item.filePath));
    log(`  [${++done}/${plan.toSynthesize.length}] ${item.audioId} (${item.voiceId})`);
  });
  if (plan.toSynthesize.length)
    log(`  ${takes} synthesis call(s) for ${plan.toSynthesize.length} clip(s)`);
  if (needsListening.length)
    log(
      `  Kept after ${MAX_TAKES} takes despite a pitch finding (please listen):\n  - ${needsListening.join("\n  - ")}`,
    );
  if (failures.length)
    throw new Error(
      `No clean take after ${MAX_TAKES} attempts (finished clips are kept; re-run to retry):\n- ${failures.join("\n- ")}`,
    );

  const next: LanguagePack = structuredClone(pack);
  const generatedAt = (options.now?.() ?? new Date()).toISOString();
  const note = licenseNote(config);
  const manifest: Record<string, AudioManifestEntry> = {};

  for (const item of plan.items) {
    const entry = next.entries[item.ownerId];
    if (item.kind === "entry" && entry) entry.audioId = item.audioId;
    if (item.kind === "variant" && entry?.variants && item.variantIndex !== undefined) {
      const variant = entry.variants[item.variantIndex];
      if (variant) variant.audioId = item.audioId;
    }
    const previous = pack.audioManifest[item.audioId];
    const file = join(audioDir, item.filePath);
    if (!existsSync(file))
      throw new Error(`Expected clip missing after synthesis: ${item.filePath}`);
    manifest[item.audioId] =
      item.state === "fresh" && previous
        ? { ...previous, bytes: statSync(file).size }
        : {
            audioId: item.audioId,
            entryId: item.ownerId,
            textHash: item.textHash,
            voiceId: item.voiceId,
            ...recordingFields(
              item.recording ? attributions.get(item.recording) : undefined,
              config,
              note,
            ),
            format: "mp3",
            filePath: item.filePath,
            bytes: statSync(file).size,
            generatedAt,
            synthesisConfig: plan.synthesisConfig,
            synthesisHash: item.synthesisHash,
          };
  }
  // An --only run keeps records for owners outside its scope that still exist; a full
  // run drops every record the plan no longer declares.
  if (plan.scope) {
    const scope = plan.scope;
    const owners = new Set([...Object.keys(next.entries), ...next.builderGroups.map((g) => g.id)]);
    for (const [id, m] of Object.entries(pack.audioManifest)) {
      if (!(id in manifest) && !scope.has(m.entryId) && owners.has(m.entryId)) manifest[id] = m;
    }
  }
  next.audioManifest = Object.fromEntries(
    Object.entries(manifest).sort(([a], [b]) => (a < b ? -1 : 1)),
  );

  const referenced = new Set(Object.values(next.audioManifest).map((m) => m.filePath));
  for (const name of readdirSync(audioDir)) {
    if (name.endsWith(".mp3") && !referenced.has(name)) {
      rmSync(join(audioDir, name));
      log(`  removed stale clip ${name}`);
    }
  }
  return next;
}
