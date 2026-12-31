/** WAV → mono MP3 at the configured bitrate, with optional silence trim and loudness normalisation. */
import { spawn } from "node:child_process";
import type { SynthesisConfig } from "../../src/core/schema.ts";

/** Keeps ~80 ms of lead-in/out so initial consonants and final stops are not clipped. */
const TRIM =
  "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08," +
  "areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08,areverse";

export function ffmpegArgs(cfg: SynthesisConfig): string[] {
  const filters = [
    ...(cfg.trimSilence ? [TRIM] : []),
    ...(cfg.loudnessLufs !== undefined ? [`loudnorm=I=${cfg.loudnessLufs}:TP=-1.5:LRA=11`] : []),
  ];
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    "pipe:0",
    ...(filters.length ? ["-af", filters.join(",")] : []),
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
  ];
}

export function encodeMp3(wav: Buffer, cfg: SynthesisConfig): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", ffmpegArgs(cfg));
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    proc.stdout.on("data", (d: Buffer) => out.push(d));
    proc.stderr.on("data", (d: Buffer) => err.push(d));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0 && out.length) resolve(Buffer.concat(out));
      else reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(err).toString()}`));
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(wav);
  });
}
