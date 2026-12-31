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
import { type AudioBuildConfig, licenseNote } from "./config.ts";
import { encodeMp3 } from "./encode.ts";
import type { Plan } from "./plan.ts";
import type { Synthesizer } from "./synth.ts";

export interface ApplyOptions {
  concurrency?: number;
  log?: (line: string) => void;
  now?: () => Date;
  encode?: typeof encodeMp3;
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
  const encode = options.encode ?? encodeMp3;
  const audioDir = join(packDir, "audio");
  mkdirSync(audioDir, { recursive: true });

  let done = 0;
  await pool(plan.toSynthesize, options.concurrency ?? 3, async (item) => {
    const wav = await synth.synthesize(
      item.native,
      item.voiceId,
      pack.speechLang,
      plan.synthesisConfig,
    );
    const mp3 = await encode(wav, plan.synthesisConfig);
    // Atomic: a file with the final name is always complete (the planner relies on this).
    const tmp = join(audioDir, `.${item.filePath}.tmp`);
    writeFileSync(tmp, mp3);
    renameSync(tmp, join(audioDir, item.filePath));
    log(`  [${++done}/${plan.toSynthesize.length}] ${item.audioId} (${item.voiceId})`);
  });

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
        ? previous
        : {
            audioId: item.audioId,
            entryId: item.ownerId,
            textHash: item.textHash,
            voiceId: item.voiceId,
            provider: config.license.provider,
            licenseNote: note,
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
