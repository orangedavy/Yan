import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { LanguagePack } from "../src/core/schema.ts";
import { classify, type Tier, validateBundle, validatePack } from "../tools/validator/validate.ts";
import { FIXTURE_DIR, loadFixture } from "./helpers.ts";

function blockers(pack: unknown, tier: Tier = "draft", packDir = FIXTURE_DIR) {
  return classify(validatePack(pack, { packDir }).issues, tier).filter(
    (i) => i.severity === "blocker",
  );
}
const codes = (pack: unknown, tier: Tier = "draft") => blockers(pack, tier).map((i) => i.code);

describe("draft tier", () => {
  it("accepts the RTL stub fixture with zero blockers", () => {
    expect(blockers(loadFixture())).toEqual([]);
  });

  it("blocks broken references", () => {
    const pack = loadFixture();
    pack.lessons[0]?.entryIds.push("nope");
    pack.scripts[0]?.steps[0]?.repairIds.push("nope");
    expect(codes(pack)).toEqual(["reference", "reference"]);
  });

  it("blocks frequencyRank without frequencySource", () => {
    const pack = loadFixture();
    delete (pack.entries["c.want"] as { frequencySource?: string }).frequencySource;
    expect(codes(pack)).toEqual(["frequency-source"]);
  });

  it("blocks missing required entry fields via the schema", () => {
    const pack = loadFixture() as unknown as { entries: Record<string, Record<string, unknown>> };
    delete pack.entries["c.want"]?.ipa;
    expect(codes(pack)).toEqual(["schema"]);
  });

  it("blocks a declared clip whose text changed (stale textHash)", () => {
    const pack = loadFixture();
    const hello = pack.entries["x.hello"];
    if (hello) hello.native = "سلام";
    expect(codes(pack)).toEqual(["audio-stale"]);
  });

  it("blocks a clip whose synthesis settings changed (amendment A1)", () => {
    const pack = loadFixture();
    const clip = pack.audioManifest["a.hello"];
    if (clip?.synthesisConfig) clip.synthesisConfig.bitrateKbps = 32;
    expect(codes(pack)).toEqual(["audio-stale"]);
  });

  it("blocks a builder combo clip when the frame text changes", () => {
    const pack = loadFixture();
    const frame = pack.builderGroups[0]?.frames[0];
    if (frame) frame.nativeTemplate = "{item} وریدا";
    expect(codes(pack)).toEqual(["audio-stale"]);
  });

  it("checks every declaration of a reused audioId, regardless of key order", () => {
    const pack = loadFixture();
    const slow = pack.entries["x.slow"];
    if (slow) slow.audioId = "a.hello";
    expect(codes(pack)).toEqual(["audio-stale", "audio-owner"]);
  });

  it("rejects context option ids that cannot appear in a dimensionKey", () => {
    const pack = loadFixture();
    const option = pack.contextDimensions[0]?.options[1];
    if (option) option.id = "casual.very";
    expect(codes(pack)).toContain("schema");
  });

  describe("with a copied pack directory", () => {
    let dir = "";
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("blocks a declared clip whose file is missing", () => {
      dir = mkdtempSync(join(tmpdir(), "yan-"));
      cpSync(FIXTURE_DIR, dir, { recursive: true });
      rmSync(join(dir, "audio/hello.mp3"));
      expect(blockers(loadFixture(), "draft", dir).map((i) => i.code)).toEqual([
        "audio-missing-file",
      ]);
    });
  });

  it("blocks a missing layer, missing culture domain, and invalid dimension keys", () => {
    const pack = loadFixture();
    pack.lessons = pack.lessons.filter((l) => l.layer !== "culture");
    pack.cultureCoverage = pack.cultureCoverage.filter((c) => c.domain !== "body_gesture");
    const variant = pack.entries["x.hello"]?.variants?.[1];
    if (variant) variant.dimensionKey = "formality=formal,addresseeNumber=many";
    expect(new Set(codes(pack))).toEqual(
      new Set(["missing-layer", "reference", "culture-coverage", "dimension-key"]),
    );
  });

  it("only warns on missing variant combinations", () => {
    const issues = validatePack(loadFixture(), { packDir: FIXTURE_DIR }).issues;
    expect(issues.filter((i) => i.code === "missing-variant").map((i) => i.blocksAt)).toEqual([
      "never",
      "never",
    ]);
  });
});

describe("verified tier", () => {
  it("blocks draft entries and missing audio that draft tier only warns about", () => {
    const pack: LanguagePack = loadFixture();
    expect(new Set(codes(pack, "verified"))).toEqual(new Set(["draft-status", "missing-audio"]));
  });
});

describe("trip bundles", () => {
  const bundle = {
    id: "trip",
    title: "Trip",
    packs: [
      { packId: "fixture-rtl-stub", allocationPercent: 80 },
      { packId: "other", allocationPercent: 10 },
    ],
    allocationNote: "note",
  };

  it("blocks unknown packs and allocations that do not sum to 100", () => {
    expect(validateBundle(bundle, new Set(["fixture-rtl-stub"])).map((i) => i.code)).toEqual([
      "reference",
      "allocation",
    ]);
  });
});
