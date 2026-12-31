import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanUniversality } from "../tools/validator/universality.ts";
import { loadFixture } from "./helpers.ts";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function scan(source: string) {
  dir = mkdtempSync(join(tmpdir(), "yan-scan-"));
  writeFileSync(join(dir, "shell.tsx"), source);
  return scanUniversality(dir, [loadFixture()]).map((i) => i.message);
}

describe("§8.8 universality scan", () => {
  it.each([
    ['if (pack.speechLang === "x-stub") {}', "branches on pack/language identity"],
    ["switch (pack.languageName) {}", "branches on pack/language identity"],
    ['const isStub = activePack.id === "anything";', "branches on pack/language identity"],
    ['const tag = "fixture-rtl-stub";', "hard-coded pack id or language tag literal"],
    ['const label = "سلامو";', 'contains target-language script character "س"'],
    ["// Stubbish (fixture) needs a tweak", 'contains target-language string "stubbish (fixture)"'],
    ["<p>Say salamu</p>", 'contains target-language string "salamu"'],
  ])("flags %s", (source, message) => {
    expect(scan(source)).toContain(message);
  });

  it("allows data-driven code and contrast-language mentions", () => {
    const source = [
      "const voice = voices.find((v) => v.lang === pack.speechLang);",
      'const dir = pack.scriptDirection === "rtl" ? "rtl" : "ltr";',
      'if (lesson.id === "intro") {}',
      "// Explanations may contrast with English or Mandarin.",
      "<p>{entry.native}</p>",
    ].join("\n");
    expect(scan(source)).toEqual([]);
  });
});
