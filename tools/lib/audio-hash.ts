import { createHash } from "node:crypto";
import type { SynthesisConfig } from "../../src/core/schema.ts";

const sha256 = (input: string) => createHash("sha256").update(input, "utf8").digest("hex");

/** PRD §6.4 (locked): sha256(native + "|" + speechLang + "|" + voiceId). */
export function textHash(native: string, speechLang: string, voiceId: string): string {
  return sha256(`${native}|${speechLang}|${voiceId}`);
}

/** Amendment A1: hash of the processing settings, over canonical (key-sorted) JSON. */
export function synthesisHash(config: SynthesisConfig): string {
  const sorted = Object.fromEntries(
    Object.entries(config).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return sha256(JSON.stringify(sorted));
}
