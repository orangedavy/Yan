/**
 * Azure AI Speech backend (REST). Credentials come from the environment or from
 * `~/.config/yan/azure-speech.env`, never from the repo, and are never logged.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Synthesizer, withRetry } from "./synth.ts";

export const AZURE_ENV_FILE = join(homedir(), ".config/yan/azure-speech.env");

export interface AzureCredentials {
  key: string;
  region: string;
}

export function loadAzureCredentials(
  env: Record<string, string | undefined> = process.env,
  file = AZURE_ENV_FILE,
): AzureCredentials {
  const fromFile: Record<string, string> = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = /^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m?.[1]) fromFile[m[1]] = (m[2] ?? "").replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  const key = env.AZURE_SPEECH_KEY || fromFile.AZURE_SPEECH_KEY;
  const region = env.AZURE_SPEECH_REGION || fromFile.AZURE_SPEECH_REGION;
  if (!key || !region)
    throw new Error(`Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (e.g. in ${file}).`);
  // The region becomes part of the hostname the key is sent to.
  if (!/^[a-z0-9]+$/.test(region)) throw new Error("AZURE_SPEECH_REGION must look like westus2.");
  return { key, region };
}

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);

export function buildSsml(text: string, voice: string, lang: string, rate = 1): string {
  const body =
    rate === 1 ? escapeXml(text) : `<prosody rate="${rate}">${escapeXml(text)}</prosody>`;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}">${body}</voice></speak>`;
}

/** Throws with the retry codes `withRetry` understands: 8 = throttled, 14 = unavailable. */
async function request(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.ok) return res;
  const code = res.status === 429 ? 8 : res.status >= 500 ? 14 : undefined;
  throw Object.assign(new Error(`Azure Speech ${res.status} ${res.statusText}`), { code });
}

export function azureSynthesizer(credentials = loadAzureCredentials()): Synthesizer {
  const base = `https://${credentials.region}.tts.speech.microsoft.com/cognitiveservices`;
  const auth = { "Ocp-Apim-Subscription-Key": credentials.key };
  return {
    async listVoices(languageCode) {
      const res = await withRetry(() => request(`${base}/voices/list`, { headers: auth }));
      const voices = (await res.json()) as Array<{
        ShortName: string;
        Locale: string;
        Gender: string;
        SampleRateHertz: string;
      }>;
      return voices
        .filter((v) => v.Locale === languageCode)
        .map((v) => ({
          name: v.ShortName,
          languageCodes: [v.Locale],
          ssmlGender: v.Gender.toUpperCase(),
          naturalSampleRateHertz: Number(v.SampleRateHertz),
        }));
    },
    async synthesize(text, voice, languageCode, cfg) {
      return withRetry(async () => {
        const res = await request(`${base}/v1`, {
          method: "POST",
          headers: {
            ...auth,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
            "User-Agent": "yan-audio-build",
          },
          body: buildSsml(text, voice, languageCode, cfg.speakingRate),
        });
        return Buffer.from(await res.arrayBuffer());
      });
    },
  };
}
