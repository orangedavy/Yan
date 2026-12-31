/**
 * Clip post-processing and quality gate.
 *
 * Generative voices can return breaths, clicks, stray syllables, or near-empty
 * audio for very short inputs. Each clip is analysed, trimmed to its speech,
 * checked against its expected syllable count, then given one fixed gain measured
 * on the speech only (so silence and noise are never boosted dynamically).
 */
import { spawn } from "node:child_process";
import type { SynthesisConfig } from "../../src/core/schema.ts";
import { f0Track, ipaTone, type PitchCheck, pitchProblem, readPcm } from "./acoustics.ts";

/** Below this level (dBFS) audio counts as silence when finding speech. */
const SILENCE_DB = -45;
/** Edge fragments shorter than this (s) are breaths or clicks and are dropped. */
const EDGE_FRAGMENT_S = 0.1;
/** Silence kept before and after the speech (s). */
const PAD_S = 0.08;
const FADE_S = 0.01;
/** Integrated loudness (LUFS) under which the speech is treated as missing. */
const MIN_SPEECH_LUFS = -40;

export type Segment = readonly [start: number, end: number];

export class ClipQualityError extends Error {
  /** Pitch/tone findings may be tracker false positives; other findings are not. */
  readonly pitchOnly: boolean;
  constructor(message: string, pitchOnly = false) {
    super(message);
    this.pitchOnly = pitchOnly;
  }
}

function run(args: string[], input?: Buffer): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", ["-hide_banner", "-nostats", ...args]);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    proc.stdout.on("data", (d: Buffer) => out.push(d));
    proc.stderr.on("data", (d: Buffer) => err.push(d));
    proc.on("error", reject);
    proc.on("close", (code) => {
      const stderr = Buffer.concat(err).toString();
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr });
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(input ?? Buffer.alloc(0));
  });
}

/** Duration of a PCM WAV from its header (ffmpeg reports N/A for piped input). */
export function wavDuration(wav: Buffer): number {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE")
    throw new Error("expected a RIFF/WAVE buffer");
  let byteRate = 0;
  for (let off = 12; off + 8 <= wav.length; ) {
    const id = wav.toString("ascii", off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === "fmt ") byteRate = wav.readUInt32LE(off + 16);
    if (id === "data") {
      // Streamed WAVs may carry a placeholder size; fall back to the bytes present.
      const bytes = Math.min(size, wav.length - off - 8);
      return byteRate ? bytes / byteRate : 0;
    }
    off += 8 + size + (size % 2);
  }
  return 0;
}

/** Voiced segments from ffmpeg silencedetect output over a clip of known duration. */
export function parseVoiced(stderr: string, duration: number): Segment[] {
  const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) =>
    Math.max(0, Number(m[1])),
  );
  const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const voiced: Segment[] = [];
  let t = 0;
  starts.forEach((start, i) => {
    if (start > t + 0.02) voiced.push([t, start]);
    t = ends[i] ?? duration;
  });
  if (duration > t + 0.02) voiced.push([t, duration]);
  return voiced;
}

/** Drops short fragments at either edge (breaths, clicks) while keeping at least one segment. */
export function dropEdgeFragments(voiced: readonly Segment[]): Segment[] {
  const segs = [...voiced];
  const len = (s: Segment) => s[1] - s[0];
  while (segs.length > 1 && len(segs[0] as Segment) < EDGE_FRAGMENT_S) segs.shift();
  while (segs.length > 1 && len(segs[segs.length - 1] as Segment) < EDGE_FRAGMENT_S) segs.pop();
  return segs;
}

/** Syllables in an IPA string written with "." and spaces between syllables. */
export const syllableCount = (ipa: string) =>
  ipa.split(/[.\s]+/).filter((s) => /\p{L}/u.test(s)).length;

/** Reason a take should be rejected, or null if it looks like clean speech. */
export function qualityProblem(segs: readonly Segment[], syllables: number): string | null {
  if (segs.length === 0) return "no speech";
  const span = (segs[segs.length - 1] as Segment)[1] - (segs[0] as Segment)[0];
  if (syllables <= 1 && segs.length > 1) return "extra sound around a one-syllable word";
  const maxSpan = 0.45 + 0.55 * Math.max(1, syllables);
  if (span > maxSpan)
    return `speech lasts ${span.toFixed(2)}s, more than expected for ${syllables} syllable(s)`;
  if (span < 0.12) return "speech too short";
  return null;
}

function loudnessJson(stderr: string): Record<string, string> {
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(stderr);
  if (!m) throw new Error("loudnorm analysis missing");
  return JSON.parse(m[0]);
}

export type PitchOptions = {
  checkTones: boolean;
  referenceHz?: number | undefined;
  toleranceSemitones?: number;
};

/**
 * Speech segments of a take, or a ClipQualityError explaining why it should be
 * re-synthesised. Shared by the build (raw takes) and `audio qa` (shipped clips).
 */
export async function checkTake(
  wav: Buffer,
  trimSilence: boolean,
  ipa?: string,
  pitch?: PitchOptions,
): Promise<Segment[]> {
  const analysis = await run(
    ["-i", "pipe:0", "-af", `silencedetect=n=${SILENCE_DB}dB:d=0.03`, "-f", "null", "-"],
    wav,
  );
  const voiced = parseVoiced(analysis.stderr, wavDuration(wav));
  const segs = trimSilence ? dropEdgeFragments(voiced) : voiced;
  const problem =
    ipa === undefined
      ? segs.length
        ? null
        : "no speech"
      : qualityProblem(segs, syllableCount(ipa));
  if (problem) throw new ClipQualityError(problem);

  if (pitch && ipa !== undefined) {
    const first0 = segs[0] as Segment;
    const last0 = segs[segs.length - 1] as Segment;
    const frames = f0Track(readPcm(wav)).filter((f) => f.t >= first0[0] && f.t <= last0[1]);
    const oneSyllable = syllableCount(ipa) === 1;
    const check: PitchCheck = {
      ...(pitch.checkTones && oneSyllable ? { tone: ipaTone(ipa) } : {}),
      ...(pitch.referenceHz ? { referenceHz: pitch.referenceHz } : {}),
      ...(pitch.toleranceSemitones ? { toleranceSemitones: pitch.toleranceSemitones } : {}),
    };
    const issue = pitchProblem(frames, check);
    if (issue) throw new ClipQualityError(issue, true);
  }

  return segs;
}

/** Analyse, gate, trim, apply a measured fixed gain, and encode one clip. */
export async function processClip(
  wav: Buffer,
  cfg: SynthesisConfig,
  /** When omitted (auditions), only missing or too-quiet speech is rejected. */
  ipa?: string,
  /** Optional tone/register check (one-syllable tone contours need checkTones). */
  pitch?: PitchOptions,
): Promise<Buffer> {
  const segs = await checkTake(wav, cfg.trimSilence, ipa, pitch);

  const first = segs[0] as Segment;
  const last = segs[segs.length - 1] as Segment;
  const trim = cfg.trimSilence
    ? [`atrim=start=${first[0].toFixed(3)}:end=${last[1].toFixed(3)}`, "asetpts=PTS-STARTPTS"]
    : [];
  // Measure on the speech padded with silence: R128 needs 400 ms blocks, and silent
  // blocks fall below the absolute gate, so padding does not change the result.
  const target = cfg.loudnessLufs ?? -16;
  const measure = await run(
    [
      "-i",
      "pipe:0",
      "-af",
      [...trim, "apad=whole_dur=1", `loudnorm=I=${target}:TP=-1.5:print_format=json`].join(","),
      "-f",
      "null",
      "-",
    ],
    wav,
  );
  const m = loudnessJson(measure.stderr);
  const lufs = Number(m.input_i);
  const peak = Number(m.input_tp);
  if (!Number.isFinite(lufs) || lufs < MIN_SPEECH_LUFS)
    throw new ClipQualityError(`speech too quiet (${m.input_i} LUFS)`);
  // One fixed gain (no dynamic processing), capped so true peak stays at or below -1.5 dBFS.
  const gain = Math.min(target - lufs, -1.5 - (Number.isFinite(peak) ? peak : 0));

  const speechLen = last[1] - first[0];
  const filters = [
    ...trim,
    `volume=${gain.toFixed(2)}dB`,
    `afade=t=in:d=${FADE_S}`,
    `afade=t=out:st=${Math.max(0, speechLen - FADE_S).toFixed(3)}:d=${FADE_S}`,
    `adelay=${Math.round(PAD_S * 1000)}:all=1`,
    `apad=pad_dur=${PAD_S}`,
  ];
  const encoded = await run(
    [
      "-i",
      "pipe:0",
      "-af",
      filters.join(","),
      "-ac",
      "1",
      "-ar",
      String(cfg.sampleRateHertz),
      "-c:a",
      "libmp3lame",
      "-b:a",
      `${cfg.bitrateKbps}k`,
      "-f",
      "mp3",
      "pipe:1",
    ],
    wav,
  );
  // Re-check the finished clip exactly as `audio qa` will, so the two never disagree.
  if (pitch && ipa !== undefined) {
    const decoded = await run(
      [
        "-i",
        "pipe:0",
        "-ac",
        "1",
        "-ar",
        String(cfg.sampleRateHertz),
        "-c:a",
        "pcm_s16le",
        "-f",
        "wav",
        "pipe:1",
      ],
      encoded.stdout,
    );
    await checkTake(decoded.stdout, true, ipa, pitch);
  }
  return encoded.stdout;
}

/** Decodes any audio file to 16-bit mono PCM WAV (for re-checking shipped clips). */
export async function decodeToWav(file: string, sampleRate: number): Promise<Buffer> {
  const { stdout } = await run([
    "-i",
    file,
    "-ac",
    "1",
    "-ar",
    String(sampleRate),
    "-c:a",
    "pcm_s16le",
    "-f",
    "wav",
    "pipe:1",
  ]);
  return stdout;
}
