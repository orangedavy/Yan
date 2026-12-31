/**
 * Per-pack audio build settings: `packs/<pack>/audio.config.json`.
 * Build tooling configuration only; not part of the pack data contract (§5).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const isoDate = z.iso.date();

export const VOICE_TIERS = [
  "Standard",
  "WaveNet",
  "Neural2",
  "Chirp3-HD",
  "Studio",
  "Azure-Neural",
  "Azure-HD",
] as const;
export type VoiceTier = (typeof VOICE_TIERS)[number];

export const AudioBuildConfigSchema = z.strictObject({
  $schema: z.string().optional(),
  /** TTS provider for this pack (Appendix B A5: Azure; Google kept for older packs). */
  provider: z.enum(["google", "azure"]).default("google"),
  voices: z.strictObject({
    /** Exact provider voice name chosen after audition (never from memory). */
    default: z.string().min(1),
    /** Voice per context, e.g. a speaker-gender variant; first matching rule wins. */
    byContext: z
      .array(z.strictObject({ dimensionKey: z.string().min(1), voice: z.string().min(1) }))
      .default([]),
    /** Voice for specific entries whose base form implies a speaker (e.g. a female-only particle). */
    byEntry: z
      .array(
        z.strictObject({ entryIds: z.array(z.string().min(1)).min(1), voice: z.string().min(1) }),
      )
      .default([]),
    /** Why these voices were chosen (audition notes), recorded for review. */
    auditionNote: z.string().min(1),
  }),
  synthesis: z.strictObject({
    speakingRate: z.number().min(0.25).max(2).default(1),
    sampleRateHertz: z.int().positive().default(24000),
    bitrateKbps: z.int().min(24).max(32).default(32),
    loudnessLufs: z.number().min(-30).max(-10).default(-16),
    trimSilence: z.boolean().default(true),
  }),
  /**
   * Amendment A4: openly licensed human recordings used instead of TTS for an entry's
   * base form (e.g. Wikimedia Commons "File:…" titles from Lingua Libre).
   */
  recordings: z
    .array(
      z.strictObject({ entryId: z.string().min(1), commonsFile: z.string().startsWith("File:") }),
    )
    .default([]),
  /** Optional acoustic checks on every take (see clip.ts). */
  qa: z
    .strictObject({
      /** Check one-syllable tone contours from IPA tone marks (tonal languages). */
      checkTones: z.boolean().default(false),
      /** Usual median F0 per voice; takes outside the tolerance are re-synthesised. */
      referenceF0Hz: z.record(z.string(), z.number().positive()).default({}),
      toleranceSemitones: z.number().positive().default(6),
    })
    .default({ checkTones: false, referenceF0Hz: {}, toleranceSemitones: 6 }),
  pricing: z.strictObject({
    /** Rates in USD per 1M characters, re-checked on `checkedOn` against the pricing page. */
    checkedOn: isoDate,
    source: z.url(),
    usdPerMillionChars: z.partialRecord(z.enum(VOICE_TIERS), z.number().nonnegative()),
  }),
  license: z.strictObject({
    provider: z.string().min(1),
    termsUrls: z.array(z.url()).min(1),
    checkedOn: isoDate,
    permittedUse: z.string().min(1),
    /** Who approved the intended use after reading the terms; synthesis refuses without it. */
    approvedBy: z.string().min(1).optional(),
  }),
});

export type AudioBuildConfig = z.infer<typeof AudioBuildConfigSchema>;

export const CONFIG_FILE = "audio.config.json";

export function loadAudioConfig(packDir: string): AudioBuildConfig {
  const file = join(packDir, CONFIG_FILE);
  if (!existsSync(file)) throw new Error(`Missing ${file}. Create it after auditioning voices.`);
  const parsed = AudioBuildConfigSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid ${file}:\n${lines.join("\n")}`);
  }
  return parsed.data;
}

/** Tier from a Google voice name, e.g. "xx-XX-Neural2-A" → "Neural2"; null if unknown. */
export function voiceTier(voiceName: string): VoiceTier | null {
  // Azure: "xx-XX-Name:DragonLatestNeural" (HD) or "xx-XX-NameNeural" (standard neural).
  if (/^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+:Dragon\w*Neural$/.test(voiceName)) return "Azure-HD";
  if (/^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/.test(voiceName)) return "Azure-Neural";
  if (/-Chirp3-HD-/.test(voiceName)) return "Chirp3-HD";
  if (/-Neural2-/.test(voiceName)) return "Neural2";
  if (/-Wavenet-/i.test(voiceName)) return "WaveNet";
  if (/-Studio-/.test(voiceName)) return "Studio";
  if (/-Standard-/.test(voiceName)) return "Standard";
  return null;
}

export function licenseNote(config: AudioBuildConfig): string {
  const l = config.license;
  return `${l.provider}; terms checked ${l.checkedOn} (${l.termsUrls.join(", ")}); permitted use: ${l.permittedUse}; approved by ${l.approvedBy ?? "NOT APPROVED"}.`;
}
