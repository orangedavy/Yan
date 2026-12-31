import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LanguagePack } from "../src/core/schema.ts";
import { applyPlan } from "../tools/audio-build/apply.ts";
import {
  ClipQualityError,
  dropEdgeFragments,
  processClip,
  qualityProblem,
  syllableCount,
} from "../tools/audio-build/clip.ts";
import {
  type AudioBuildConfig,
  AudioBuildConfigSchema,
  voiceTier,
} from "../tools/audio-build/config.ts";
import { recordDryRun, synthesisBlockers } from "../tools/audio-build/guards.ts";
import { buildPlan, synthesisConfigFor } from "../tools/audio-build/plan.ts";
import { isAllowedLicense, type RecordingSource } from "../tools/audio-build/recordings.ts";
import type { Synthesizer } from "../tools/audio-build/synth.ts";
import { classify, validatePack } from "../tools/validator/validate.ts";
import { FIXTURE_DIR, loadFixture } from "./helpers.ts";

const TODAY = new Date(2027, 0, 5);
const config = (over: Partial<AudioBuildConfig> = {}): AudioBuildConfig =>
  AudioBuildConfigSchema.parse({
    voices: {
      default: "xx-XX-Standard-A",
      byContext: [{ dimensionKey: "formality=casual", voice: "xx-XX-Neural2-B" }],
      auditionNote: "test",
    },
    synthesis: {},
    pricing: {
      checkedOn: "2027-01-05",
      source: "https://cloud.google.com/text-to-speech/pricing",
      usdPerMillionChars: { Standard: 4, Neural2: 16 },
    },
    license: {
      provider: "Test TTS",
      termsUrls: ["https://example.com/terms"],
      checkedOn: "2027-01-05",
      permittedUse: "test",
      approvedBy: "Tester",
    },
    ...over,
  });

/** Records calls; "audio" is just the text, so encode is a passthrough. */
function fakeSynth() {
  const calls: string[] = [];
  const synth: Synthesizer = {
    listVoices: async () => [],
    synthesize: async (text, voice) => {
      calls.push(`${voice}:${text}`);
      return Buffer.from(`${voice}:${text}`);
    },
  };
  return { synth, calls };
}
const passthrough = async (b: Buffer) => b;

let dir = "";
let pack: LanguagePack;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "yan-audio-"));
  cpSync(FIXTURE_DIR, dir, { recursive: true });
  pack = loadFixture();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function run(p: LanguagePack, c = config()) {
  const { synth, calls } = fakeSynth();
  const plan = buildPlan(p, c, dir);
  const next = await applyPlan(p, plan, c, dir, synth, { process: passthrough, now: () => TODAY });
  return { plan, next, calls };
}

describe("audio plan", () => {
  it("covers every entry, variant, and combo with context-matched voices", () => {
    const plan = buildPlan(pack, config(), dir);
    const entries = Object.values(pack.entries);
    const variants = entries.flatMap((e) => e.variants ?? []);
    expect(plan.items).toHaveLength(entries.length + variants.length + 1);
    const casual = plan.items.find((i) => i.audioId === "a.x.hello.formality-casual");
    expect(casual?.voiceId).toBe("xx-XX-Neural2-B");
    expect(plan.items.find((i) => i.audioId === "a.hello")?.voiceId).toBe("xx-XX-Standard-A");
    expect(plan.items.find((i) => i.kind === "combo")?.native).toBe("قهوا ورید");
    expect(plan.estimatedUsd).toBeGreaterThan(0);
    expect(plan.charsByTier.Neural2).toBe([..."سلو"].length);
  });

  it("uses a per-entry voice override for that entry's base clip only", () => {
    const c = config();
    c.voices.byEntry = [{ entryIds: ["x.hello"], voice: "xx-XX-Neural2-C" }];
    const plan = buildPlan(pack, c, dir);
    expect(plan.items.find((i) => i.audioId === "a.hello")?.voiceId).toBe("xx-XX-Neural2-C");
    expect(plan.items.find((i) => i.audioId === "a.x.hello.formality-casual")?.voiceId).toBe(
      "xx-XX-Neural2-B",
    );
    c.voices.byEntry = [{ entryIds: ["typo"], voice: "xx-XX-Neural2-C" }];
    expect(() => buildPlan(pack, c, dir)).toThrow(/unknown entries: typo/);
  });

  it("prices Azure neural and HD voice names", () => {
    expect(voiceTier("th-TH-NiwatNeural")).toBe("Azure-Neural");
    expect(voiceTier("th-TH-Pattara:DragonLatestNeural")).toBe("Azure-HD");
    expect(voiceTier("th-TH-Krit:MAI-Voice-2.1")).toBeNull();
    expect(voiceTier("th-TH-Chirp3-HD-Zephyr")).toBe("Chirp3-HD");
  });

  it("refuses voices it cannot price", () => {
    const c = config();
    c.voices.default = "xx-XX-Mystery-A";
    expect(() => buildPlan(pack, c, dir)).toThrow(/Unknown voice tier/);
  });
});

describe("apply", () => {
  it("writes clips and a manifest the validator accepts, then is idempotent", async () => {
    const { next } = await run(pack);
    const issues = classify(validatePack(next, { packDir: dir }).issues, "verified");
    expect(issues.filter((i) => i.code.startsWith("audio") || i.code === "missing-audio")).toEqual(
      [],
    );
    expect(
      readdirSync(join(dir, "audio")).every((f) => /^[a-f0-9]{16}-[a-f0-9]{8}\.mp3$/.test(f)),
    ).toBe(true);

    const again = await run(next);
    expect(again.plan.toSynthesize).toEqual([]);
    expect(again.calls).toEqual([]);
  });

  it("regenerates only changed text and removes the stale clip", async () => {
    const { next } = await run(pack);
    const oldFile = next.audioManifest["a.c.where"]?.filePath ?? "";
    const where = next.entries["c.where"];
    if (where) where.native = "کجا";
    const second = await run(next);
    expect(second.calls).toEqual(["xx-XX-Standard-A:کجا"]);
    expect(existsSync(join(dir, "audio", oldFile))).toBe(false);
  });

  it("drops records and clips for deleted entries on a full run", async () => {
    const { next } = await run(pack);
    const file = next.audioManifest["a.cu.bow"]?.filePath ?? "";
    delete next.entries["cu.bow"];
    for (const l of next.lessons) l.entryIds = l.entryIds.filter((id) => id !== "cu.bow");
    const second = await run(next);
    expect(second.next.audioManifest["a.cu.bow"]).toBeUndefined();
    expect(existsSync(join(dir, "audio", file))).toBe(false);
    const blockers = classify(validatePack(second.next, { packDir: dir }).issues, "draft");
    expect(blockers.filter((i) => i.severity === "blocker")).toEqual([]);
  });

  it("does not re-bill clips finished before an interrupted run", async () => {
    let n = 0;
    const failing: Synthesizer = {
      listVoices: async () => [],
      synthesize: async (text, voice) => {
        if (++n === 4) throw new Error("network down");
        return Buffer.from(`${voice}:${text}`);
      },
    };
    const plan = buildPlan(pack, config(), dir);
    await expect(
      applyPlan(pack, plan, config(), dir, failing, { process: passthrough, concurrency: 1 }),
    ).rejects.toThrow("network down");
    const retry = await run(pack);
    expect(retry.calls).toHaveLength(plan.toSynthesize.length - 3);
  });

  it("an --only run reuses clips shared with out-of-scope items and keeps their records", async () => {
    const p = loadFixture();
    const tea = p.entries["v.tea"];
    if (tea) tea.native = "قهوا";
    const { next } = await run(p);
    const coffee = next.audioManifest["a.v.coffee"];
    delete next.audioManifest["a.v.tea"]; // tea is now "new", but its clip file already exists
    const { synth, calls } = fakeSynth();
    const c = config();
    const plan = buildPlan(next, c, dir, new Set(["v.tea"]));
    const after = await applyPlan(next, plan, c, dir, synth, { process: passthrough });
    expect(calls).toEqual([]);
    expect(after.audioManifest["a.v.coffee"]).toEqual(coffee);
    expect(plan.items.find((i) => i.audioId === "a.v.tea")?.state).toBe("new");
    expect(after.audioManifest["a.v.tea"]?.filePath).toBe(coffee?.filePath);
    expect(Object.keys(after.audioManifest)).toHaveLength(
      Object.keys(next.audioManifest).length + 1,
    );
  });

  it("regenerates everything when synthesis settings change (amendment A1)", async () => {
    const { next } = await run(pack);
    const c = config();
    c.synthesis.bitrateKbps = 24;
    expect(buildPlan(next, c, dir).items.every((i) => i.state === "changed")).toBe(true);
  });

  it("synthesises identical text with the same voice once", async () => {
    const p = loadFixture();
    const tea = p.entries["v.tea"];
    if (tea) tea.native = "قهوا"; // same as v.coffee
    const { calls, next } = await run(p);
    expect(calls.filter((c) => c.endsWith(":قهوا"))).toHaveLength(1);
    expect(next.audioManifest["a.v.tea"]?.filePath).toBe(
      next.audioManifest["a.v.coffee"]?.filePath,
    );
  });
});

describe("human recordings (amendment A4)", () => {
  const attribution = {
    author: "Test Speaker",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Test.wav",
  };
  const fakeRecordings = (): RecordingSource & { fetched: string[] } => {
    const fetched: string[] = [];
    return {
      fetched,
      fetch: async (file) => {
        fetched.push(file);
        return { wav: Buffer.from(`rec:${file}`), attribution };
      },
    };
  };
  const withRecording = () => ({
    ...config(),
    recordings: [{ entryId: "c.where", commonsFile: "File:Test.wav" }],
  });

  it("credits every entry that shares one recording", async () => {
    const c = {
      ...config(),
      recordings: [
        { entryId: "c.where", commonsFile: "File:Test.wav" },
        { entryId: "x.slow", commonsFile: "File:Test.wav" },
      ],
    };
    const p = loadFixture();
    const slow = p.entries["x.slow"];
    if (slow) slow.native = "کو"; // same text as c.where, so both share one clip file
    const { synth } = fakeSynth();
    const next = await applyPlan(p, buildPlan(p, c, dir), c, dir, synth, {
      process: passthrough,
      recordings: fakeRecordings(),
    });
    expect(next.audioManifest["a.c.where"]?.attribution).toEqual(attribution);
    expect(next.audioManifest["a.x.slow"]?.attribution).toEqual(attribution);
  });

  it("accepts only open licenses", () => {
    expect(["CC0", "CC BY 4.0", "CC BY-SA 3.0", "Public domain"].every(isAllowedLicense)).toBe(
      true,
    );
    expect(["CC BY-NC 4.0", "CC BY-ND 4.0", "All rights reserved"].some(isAllowedLicense)).toBe(
      false,
    );
  });

  it("uses the recording instead of TTS, at no cost, and records attribution", async () => {
    const c = withRecording();
    const plan = buildPlan(pack, c, dir);
    const item = plan.items.find((i) => i.audioId === "a.c.where");
    expect(item).toMatchObject({ recording: "File:Test.wav", voiceId: "commons:File:Test.wav" });
    expect(plan.charsByTier.Standard).toBe(
      buildPlan(pack, config(), dir).charsByTier.Standard! - [..."کو"].length,
    );
    const { synth, calls } = fakeSynth();
    const rec = fakeRecordings();
    const next = await applyPlan(pack, plan, c, dir, synth, {
      process: passthrough,
      recordings: rec,
    });
    expect(rec.fetched).toEqual(["File:Test.wav"]);
    expect(calls.some((x) => x.endsWith(":کو"))).toBe(false);
    expect(next.audioManifest["a.c.where"]).toMatchObject({ source: "recording", attribution });
    const blockers = classify(validatePack(next, { packDir: dir }).issues, "draft");
    expect(blockers.filter((i) => i.severity === "blocker")).toEqual([]);
  });

  it("blocks a recording without attribution", async () => {
    const c = withRecording();
    const { synth } = fakeSynth();
    const next = await applyPlan(pack, buildPlan(pack, c, dir), c, dir, synth, {
      process: passthrough,
      recordings: fakeRecordings(),
    });
    delete next.audioManifest["a.c.where"]?.attribution;
    const codes = classify(validatePack(next, { packDir: dir }).issues, "draft")
      .filter((i) => i.severity === "blocker")
      .map((i) => i.code);
    expect(codes).toEqual(["audio-attribution"]);
  });
});

describe("guards", () => {
  const cache = () => join(dir, "cache");

  it("requires a matching dry-run, today's pricing, and an approved license", () => {
    const plan = buildPlan(pack, config(), dir);
    expect(synthesisBlockers(plan, config(), cache(), { today: TODAY })).toEqual([
      expect.stringMatching(/--dry-run first/),
    ]);
    recordDryRun(cache(), plan);
    expect(synthesisBlockers(plan, config(), cache(), { today: TODAY })).toEqual([]);

    const unapproved = config();
    delete unapproved.license.approvedBy;
    expect(synthesisBlockers(plan, unapproved, cache(), { today: new Date(2027, 0, 6) })).toEqual([
      expect.stringMatching(/Pricing was last checked/),
      expect.stringMatching(/approvedBy/),
    ]);
  });

  it("invalidates the dry-run when the voice changes and stops above US$5", () => {
    const plan = buildPlan(pack, config(), dir);
    recordDryRun(cache(), plan);
    const c = config();
    c.voices.default = "xx-XX-Neural2-A";
    c.pricing.usdPerMillionChars.Neural2 = 100_000_000;
    const changed = buildPlan(pack, c, dir);
    const blockers = synthesisBlockers(changed, c, cache(), { today: TODAY });
    expect(blockers).toEqual([
      expect.stringMatching(/--dry-run first/),
      expect.stringMatching(/exceeds US\$5/),
    ]);
    recordDryRun(cache(), changed);
    expect(
      synthesisBlockers(changed, c, cache(), { today: TODAY, budgetOverride: "approved" }),
    ).toEqual([]);
  });
});

describe("clip quality gate", () => {
  it("counts IPA syllables and drops breath/click fragments at the edges only", () => {
    expect(syllableCount("kʰâːw")).toBe(1);
    expect(syllableCount("sà.wàt.diː kʰráp")).toBe(4);
    expect(
      dropEdgeFragments([
        [0.05, 0.08],
        [0.3, 0.9],
        [1.0, 1.05],
        [1.1, 1.5],
        [1.6, 1.63],
      ]),
    ).toEqual([
      [0.3, 0.9],
      [1.0, 1.05],
      [1.1, 1.5],
    ]);
  });

  it("rejects empty takes, extra sounds on one syllable, and overlong takes", () => {
    expect(qualityProblem([], 1)).toBe("no speech");
    expect(
      qualityProblem(
        [
          [0.4, 1.4],
          [1.5, 1.9],
        ],
        1,
      ),
    ).toMatch(/extra sound/);
    expect(qualityProblem([[0.1, 2.5]], 2)).toMatch(/more than expected/);
    expect(qualityProblem([[0.1, 0.8]], 1)).toBeNull();
  });

  it("retakes a rejected clip and bills each call", async () => {
    let n = 0;
    const { synth, calls } = fakeSynth();
    const flaky = async (wav: Buffer) => {
      if (++n === 1) throw new ClipQualityError("no speech");
      return wav;
    };
    const plan = buildPlan(pack, config(), dir);
    await applyPlan(pack, plan, config(), dir, synth, { process: flaky, concurrency: 1 });
    expect(calls).toHaveLength(plan.toSynthesize.length + 1);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

/** WAV from an ffmpeg lavfi filtergraph, e.g. silence + tone + silence + click. */
const wav = (graph: string) =>
  spawnSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    graph,
    "-c:a",
    "pcm_s16le",
    "-f",
    "wav",
    "pipe:1",
  ]).stdout;
const tone = (s: number, d: number) => `sine=f=300:r=24000:d=${d},adelay=${s * 1000}:all=1`;

describe.skipIf(!hasFfmpeg)("clip processing (ffmpeg)", () => {
  const cfg = () => synthesisConfigFor(config().synthesis);
  const probe = (mp3: Buffer) => {
    const file = join(dir, "out.mp3");
    writeFileSync(file, mp3);
    const out = spawnSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=channels,bit_rate,codec_name:format=duration",
      "-of",
      "json",
      file,
    ]);
    return JSON.parse(out.stdout.toString());
  };

  it("trims silence and an edge click, keeps mono MP3 at the configured bitrate", async () => {
    // 0.5 s silence, 0.6 s tone, then a 30 ms click at 1.4 s, padded to 2 s.
    const input = wav(
      `${tone(0.5, 0.6)}[a];${tone(1.4, 0.03)}[b];[a][b]amix=inputs=2:normalize=0,apad=whole_dur=2`
        .replace(/^/, "")
        .replace("sine", "sine"),
    );
    const info = probe(await processClip(input, cfg(), "kʰâːw"));
    expect(info.streams[0]).toMatchObject({ codec_name: "mp3", channels: 1, bit_rate: "32000" });
    expect(Number(info.format.duration)).toBeLessThan(0.95);
  });

  it("rejects silence and a second sound after a one-syllable word", async () => {
    await expect(processClip(wav("anullsrc=r=24000:cl=mono:d=1"), cfg(), "kʰâːw")).rejects.toThrow(
      ClipQualityError,
    );
    const twoSounds = wav(
      `${tone(0.2, 0.5)}[a];${tone(1.0, 0.35)}[b];[a][b]amix=inputs=2:normalize=0`,
    );
    await expect(processClip(twoSounds, cfg(), "hâː")).rejects.toThrow(/extra sound/);
  });
});
