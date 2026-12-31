/**
 * Small acoustic measurements for TTS clip QA: PCM decoding, an autocorrelation
 * F0 tracker, and the high-frequency share of energy at speech onset
 * (affricates/fricatives such as "ch" carry far more 3–8 kHz energy than stops such as "d").
 */

export interface Pcm {
  samples: Float32Array;
  sampleRate: number;
}

/** 16-bit PCM WAV → mono float samples. */
export function readPcm(wav: Buffer): Pcm {
  let sampleRate = 0;
  let channels = 1;
  for (let off = 12; off + 8 <= wav.length; ) {
    const id = wav.toString("ascii", off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === "fmt ") {
      channels = wav.readUInt16LE(off + 10);
      sampleRate = wav.readUInt32LE(off + 12);
    }
    if (id === "data") {
      const end = Math.min(off + 8 + size, wav.length);
      const n = Math.floor((end - off - 8) / 2 / channels);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = wav.readInt16LE(off + 8 + i * 2 * channels) / 32768;
      return { samples, sampleRate };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error("no data chunk");
}

export interface F0Frame {
  t: number;
  f0: number | null;
}

/** Normalised-autocorrelation pitch track (70–400 Hz), 40 ms frames every 10 ms. */
export function f0Track({ samples, sampleRate }: Pcm, minHz = 70, maxHz = 400): F0Frame[] {
  const win = Math.round(0.04 * sampleRate);
  const hop = Math.round(0.01 * sampleRate);
  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.ceil(sampleRate / minHz);
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const frames: F0Frame[] = [];
  for (let start = 0; start + win + maxLag < samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += (samples[start + i] ?? 0) ** 2;
    const rms = Math.sqrt(energy / win);
    let best = 0;
    let bestLag = 0;
    if (rms > peak * 0.05) {
      for (let lag = minLag; lag <= maxLag; lag++) {
        let num = 0;
        let e2 = 0;
        for (let i = 0; i < win; i++) {
          const a = samples[start + i] ?? 0;
          const b = samples[start + i + lag] ?? 0;
          num += a * b;
          e2 += b * b;
        }
        const r = num / Math.sqrt(energy * e2 + 1e-12);
        if (r > best) {
          best = r;
          bestLag = lag;
        }
      }
    }
    frames.push({
      t: (start + win / 2) / sampleRate,
      f0: best > 0.75 ? sampleRate / bestLag : null,
    });
  }
  return frames;
}

export const semitones = (hz: number, refHz = 100) => 12 * Math.log2(hz / refHz);

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** Share of spectral energy between loHz and hiHz in a window starting at `at` seconds. */
export function bandShare(
  { samples, sampleRate }: Pcm,
  at: number,
  dur = 0.04,
  loHz = 3000,
  hiHz = 8000,
): number {
  const n = 1024;
  const start = Math.max(0, Math.round(at * sampleRate));
  const len = Math.min(n, Math.round(dur * sampleRate));
  let band = 0;
  let total = 0;
  for (let k = 1; k < n / 2; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < len; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1));
      const x = (samples[start + i] ?? 0) * w;
      const ang = (2 * Math.PI * k * i) / n;
      re += x * Math.cos(ang);
      im -= x * Math.sin(ang);
    }
    const p = re * re + im * im;
    const hz = (k * sampleRate) / n;
    total += p;
    if (hz >= loHz && hz <= hiHz) band += p;
  }
  return total > 0 ? band / total : 0;
}

/** First time (s) the 10 ms RMS exceeds `ratio` of the clip's peak RMS. */
export function onsetTime({ samples, sampleRate }: Pcm, ratio = 0.1): number {
  const hop = Math.round(0.005 * sampleRate);
  const win = Math.round(0.01 * sampleRate);
  const rms: number[] = [];
  for (let s = 0; s + win < samples.length; s += hop) {
    let e = 0;
    for (let i = 0; i < win; i++) e += (samples[s + i] ?? 0) ** 2;
    rms.push(Math.sqrt(e / win));
  }
  const peak = Math.max(...rms);
  const idx = rms.findIndex((r) => r > peak * ratio);
  return Math.max(0, idx) * (hop / sampleRate);
}

export type Tone = "falling" | "rising" | "low" | "high" | "mid";
const TONE_MARKS: Record<string, Tone> = {
  "\u0302": "falling",
  "\u030c": "rising",
  "\u0300": "low",
  "\u0301": "high",
};

/** Tone of a single IPA syllable from its combining tone diacritic (none = mid). */
export function ipaTone(syllable: string): Tone {
  for (const ch of syllable.normalize("NFD")) {
    const tone = TONE_MARKS[ch];
    if (tone) return tone;
  }
  return "mid";
}

export interface PitchCheck {
  /** Expected contour of a one-syllable word; checked only for falling, rising and low. */
  tone?: Tone;
  /** The voice's usual median F0; takes far outside it are rejected. */
  referenceHz?: number;
  toleranceSemitones?: number;
}

/**
 * Pitch problem for a take's speech region, or null. Contours compare the medians of the
 * first and last quarter of voiced frames, after folding back tracker octave errors.
 */
export function pitchProblem(frames: readonly F0Frame[], check: PitchCheck): string | null {
  const st = smooth(fixOctaveJumps(frames.flatMap((f) => (f.f0 ? [semitones(f.f0)] : []))));
  if (st.length < 8) return null;
  const mid = median(st);
  const tol = check.toleranceSemitones ?? 6;
  if (check.referenceHz && Math.abs(mid - semitones(check.referenceHz)) > tol)
    return `pitch ${(mid - semitones(check.referenceHz)).toFixed(1)} semitones from the voice's usual level`;
  // Isolated tones often start with a short rise (falling) or dip (rising), so compare the
  // end with the peak or trough of the first 60% rather than with the very start.
  const q = Math.max(2, Math.floor(st.length / 5));
  const end = median(st.slice(-q));
  const early = st.slice(0, Math.max(q, Math.floor(st.length * 0.6)));
  const peak = Math.max(...early);
  const trough = Math.min(...early);
  if (check.tone === "falling" && end > peak - 3)
    return `falling tone does not fall (${(end - peak).toFixed(1)} st from peak)`;
  if (check.tone === "rising" && end < trough + 3)
    return `rising tone does not rise (${(end - trough).toFixed(1)} st from trough)`;
  if (check.tone === "low" && end > median(st.slice(0, q)) + 1) return "low tone rises";
  return null;
}

/** 5-frame moving median, so single tracker errors do not set peaks or troughs. */
export function smooth(values: readonly number[]): number[] {
  return values.map((_, i) => median(values.slice(Math.max(0, i - 2), i + 3)));
}

/** Undo pitch-tracker octave errors: a jump of ~an octave between neighbours is folded back. */
export function fixOctaveJumps(st: readonly number[]): number[] {
  const out: number[] = [];
  for (const v of st) {
    const prev = out[out.length - 1];
    if (prev === undefined) {
      out.push(v);
      continue;
    }
    const candidates = [v, v - 12, v + 12];
    out.push(candidates.reduce((a, b) => (Math.abs(b - prev) < Math.abs(a - prev) ? b : a)));
  }
  return out;
}
