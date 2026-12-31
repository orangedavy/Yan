/**
 * Synthesis backends. The Google client is loaded lazily and authenticates with
 * Application Default Credentials only (`gcloud auth application-default login`).
 */
import type { SynthesisConfig } from "../../src/core/schema.ts";

export interface VoiceInfo {
  name: string;
  languageCodes: string[];
  ssmlGender: string;
  naturalSampleRateHertz: number;
}

export interface Synthesizer {
  listVoices(languageCode: string): Promise<VoiceInfo[]>;
  /** Returns WAV (LINEAR16) bytes for plain-text input. */
  synthesize(
    text: string,
    voice: string,
    languageCode: string,
    cfg: SynthesisConfig,
  ): Promise<Buffer>;
}

const RETRYABLE = new Set([4, 8, 13, 14]); // DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, INTERNAL, UNAVAILABLE

export async function withRetry<T>(fn: () => Promise<T>, attempts = 6, baseMs = 500): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (i >= attempts || code === undefined || !RETRYABLE.has(code)) throw e;
      // Per-minute quotas (RESOURCE_EXHAUSTED) need waits on the order of the quota window.
      const base = code === 8 ? Math.max(baseMs, 8000) : baseMs;
      const delay = base * 2 ** (i - 1) * (0.5 + Math.random());
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

export async function googleSynthesizer(): Promise<Synthesizer> {
  const { TextToSpeechClient } = await import("@google-cloud/text-to-speech");
  const client = new TextToSpeechClient();
  return {
    async listVoices(languageCode) {
      const [res] = await withRetry(() => client.listVoices({ languageCode }));
      return (res.voices ?? []).map((v) => ({
        name: v.name ?? "",
        languageCodes: v.languageCodes ?? [],
        ssmlGender: String(v.ssmlGender ?? ""),
        naturalSampleRateHertz: v.naturalSampleRateHertz ?? 0,
      }));
    },
    async synthesize(text, voice, languageCode, cfg) {
      const [res] = await withRetry(() =>
        client.synthesizeSpeech({
          input: { text },
          voice: { name: voice, languageCode },
          audioConfig: {
            audioEncoding: "LINEAR16",
            sampleRateHertz: cfg.sampleRateHertz,
            speakingRate: cfg.speakingRate,
          },
        }),
      );
      if (!res.audioContent) throw new Error(`No audio returned for "${text}"`);
      return Buffer.from(res.audioContent as Uint8Array);
    },
  };
}
