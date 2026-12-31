import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { LanguagePack } from "../src/core/schema.ts";

export const FIXTURE_DIR = resolve(import.meta.dirname, "../packs/fixtures/rtl-stub");

/** Fresh deep copy of the stub fixture pack, safe to mutate per test. */
export function loadFixture(): LanguagePack {
  return JSON.parse(readFileSync(resolve(FIXTURE_DIR, "pack.json"), "utf8"));
}
