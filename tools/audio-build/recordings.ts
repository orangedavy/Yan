/**
 * Openly licensed human recordings (amendment A4), fetched from Wikimedia Commons
 * at build time. Only CC0 / CC BY / CC BY-SA / public-domain files are accepted, and
 * each clip carries its attribution into the audio manifest.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeToWav } from "./clip.ts";

export interface Attribution {
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

export interface RecordingSource {
  /** WAV (mono, at `sampleRate`) plus attribution for a Commons file title ("File:…"). */
  fetch(file: string, sampleRate: number): Promise<{ wav: Buffer; attribution: Attribution }>;
}

const ALLOWED = /^(cc0|cc[ -]by(-sa)?[ -]\d(\.\d)?|public domain)/i;
const API = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT =
  "Yan-audio-build/1.0 (offline language-study app; https://github.com/orangedavy/Yan)";

export function isAllowedLicense(shortName: string): boolean {
  return ALLOWED.test(shortName.trim());
}

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

async function getWithRetry(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.status !== 429 || attempt >= 6) {
      if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
      return res;
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
}

export function commonsSource(cacheDir: string): RecordingSource {
  const dir = join(cacheDir, "recordings");
  mkdirSync(dir, { recursive: true });
  return {
    async fetch(file, sampleRate) {
      const key = encodeURIComponent(file);
      const metaFile = join(dir, `${key}.json`);
      let meta: { url: string; attribution: Attribution };
      if (existsSync(metaFile)) {
        meta = JSON.parse(readFileSync(metaFile, "utf8"));
      } else {
        const q = new URLSearchParams({
          action: "query",
          titles: file,
          prop: "imageinfo",
          iiprop: "url|extmetadata",
          format: "json",
        });
        const data = (await (await getWithRetry(`${API}?${q}`)).json()) as {
          query: { pages: Record<string, { imageinfo?: Array<Record<string, unknown>> }> };
        };
        const info = Object.values(data.query.pages)[0]?.imageinfo?.[0];
        if (!info) throw new Error(`Commons file not found: ${file}`);
        const md = info.extmetadata as Record<string, { value: string } | undefined>;
        const license = stripHtml(md.LicenseShortName?.value ?? "");
        if (!isAllowedLicense(license))
          throw new Error(
            `${file}: license "${license}" is not CC0, CC BY, CC BY-SA, or public domain`,
          );
        const licenseUrl =
          md.LicenseUrl?.value ??
          (/cc0/i.test(license) ? "https://creativecommons.org/publicdomain/zero/1.0/" : "");
        if (!licenseUrl) throw new Error(`${file}: no license URL in Commons metadata`);
        meta = {
          url: String(info.url),
          attribution: {
            author: stripHtml(md.Artist?.value ?? "") || "Unknown (see source)",
            license,
            licenseUrl,
            sourceUrl: String(info.descriptionurl),
          },
        };
        writeFileSync(metaFile, JSON.stringify(meta, null, 2));
      }
      const audioFile = join(dir, key);
      if (!existsSync(audioFile))
        writeFileSync(audioFile, Buffer.from(await (await getWithRetry(meta.url)).arrayBuffer()));
      return { wav: await decodeToWav(audioFile, sampleRate), attribution: meta.attribution };
    },
  };
}
