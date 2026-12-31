/**
 * Device text-to-speech (PRD §6.3/§6.4 fallback). Only on-device voices are used,
 * so reading aloud never goes to the network.
 */

export interface VoiceLike {
  lang: string;
  localService: boolean;
  name: string;
}

const norm = (tag: string) => tag.replace(/_/g, "-").toLowerCase();
const primary = (tag: string) => norm(tag).split("-")[0] ?? "";

/** Exact tag match first, then same primary language; local voices only. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: string): V | undefined {
  const local = voices.filter((v) => v.localService);
  return (
    local.find((v) => norm(v.lang) === norm(lang)) ??
    local.find((v) => primary(v.lang) === primary(lang))
  );
}

/** Split into short utterances (long ones get cut off on some engines). */
export function chunkText(text: string, max = 180): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const piece of text.trim().split(/(?<=[.!?;:,\n\u3002\uFF01\uFF1F])|(?=\s)/u)) {
    if (current.length + piece.length > max && current.trim()) {
      chunks.push(current.trim());
      current = "";
    }
    current += piece;
    while (current.length > max) {
      chunks.push(current.slice(0, max));
      current = current.slice(max);
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

const synth = () => (typeof speechSynthesis === "undefined" ? undefined : speechSynthesis);

export function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      s.removeEventListener("voiceschanged", done);
      resolve(s.getVoices());
    };
    s.addEventListener("voiceschanged", done);
    setTimeout(done, timeoutMs);
  });
}

export type SpeakResult = "spoken" | "no-voice" | "unsupported" | "error";

export async function speak(text: string, lang: string, rate = 1): Promise<SpeakResult> {
  const s = synth();
  if (!s) return "unsupported";
  const voice = pickVoice(await loadVoices(), lang);
  if (!voice) return "no-voice";
  s.cancel();
  const chunks = chunkText(text);
  return new Promise((resolve) => {
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = rate;
      u.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") resolve("error");
      };
      if (i === chunks.length - 1) u.onend = () => resolve("spoken");
      s.speak(u);
    });
    if (chunks.length === 0) resolve("spoken");
  });
}

export function stopSpeaking() {
  synth()?.cancel();
}
