/**
 * Audio playback (PRD §6.4): bundled practice clips first, device TTS as labelled
 * fallback. Clips are read whole into blob URLs so playback works from the
 * service-worker cache without byte-range support.
 */
import type { AudioManifestEntry } from "../core/schema.ts";
import { type SpeakResult, speak, stopSpeaking } from "./speech.ts";

export type AudioSource = "bundled" | "device";
export type PlayResult = SpeakResult | "error";

const blobUrls = new Map<string, Promise<string>>();
let current: HTMLAudioElement | null = null;

function blobUrl(url: string): Promise<string> {
  let p = blobUrls.get(url);
  if (!p) {
    p = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`audio ${res.status}`);
      return URL.createObjectURL(await res.blob());
    });
    p.catch(() => blobUrls.delete(url));
    blobUrls.set(url, p);
  }
  return p;
}

export function clipUrl(packPath: string, clip: AudioManifestEntry): string {
  return `${import.meta.env.BASE_URL}${packPath}audio/${clip.filePath}`;
}

export function stopAll() {
  current?.pause();
  current = null;
  stopSpeaking();
}

export async function playClip(url: string, rate: number): Promise<PlayResult> {
  stopAll();
  try {
    const audio = new Audio(await blobUrl(url));
    audio.playbackRate = rate;
    current = audio;
    await audio.play();
    return "spoken";
  } catch {
    return "error";
  }
}

export async function playDevice(text: string, lang: string, rate: number): Promise<PlayResult> {
  stopAll();
  return speak(text, lang, rate);
}
