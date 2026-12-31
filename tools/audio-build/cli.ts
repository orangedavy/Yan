/**
 * Build-time audio pipeline (PRD §6.4).
 *
 *   node tools/audio-build/cli.ts voices --lang <bcp47> [--provider google|azure]
 *   node tools/audio-build/cli.ts audition [--provider google|azure] --lang <bcp47> --voice <name>[,<name>…] --text-file <file> [--yes]
 *   node tools/audio-build/cli.ts build --pack <dir> --dry-run [--only <id,…>]
 *   node tools/audio-build/cli.ts build --pack <dir> [--only <id,…>] [--redo <audioId,…>] [--approve-over-budget "<reason>"]
 *   node tools/audio-build/cli.ts qa --pack <dir>   (re-check shipped clips; prints a --redo list)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { LanguagePackSchema } from "../../src/core/schema.ts";
import { applyPlan, pitchCheckFor } from "./apply.ts";
import { azureSynthesizer } from "./azure.ts";
import { ClipQualityError, checkTake, decodeToWav, processClip } from "./clip.ts";
import { AudioBuildConfigSchema, loadAudioConfig, voiceTier } from "./config.ts";
import { BUDGET_USD, formatPlan, recordDryRun, synthesisBlockers } from "./guards.ts";
import { billableChars, buildPlan, synthesisConfigFor } from "./plan.ts";
import { googleSynthesizer } from "./synth.ts";

const CACHE_DIR = resolve(import.meta.dirname, ".cache");

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    provider: { type: "string", default: "google" },
    lang: { type: "string" },
    voice: { type: "string" },
    "text-file": { type: "string" },
    pack: { type: "string" },
    only: { type: "string" },
    redo: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
    "approve-over-budget": { type: "string" },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** `voices` and `audition` take --provider; `build` uses the pack's audio.config.json provider. */
async function providerSynth() {
  if (values.provider === "google") return googleSynthesizer();
  if (values.provider === "azure") return azureSynthesizer();
  return fail(`Unknown --provider "${values.provider}" (google or azure)`);
}

async function voices() {
  const lang = values.lang ?? fail("--lang is required");
  const list = await (await providerSynth()).listVoices(lang);
  const rows = list
    .filter((v) => v.languageCodes.includes(lang))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const v of rows)
    console.log(
      `${v.name.padEnd(34)} ${String(voiceTier(v.name) ?? "?").padEnd(10)} ${v.ssmlGender.padEnd(8)} ${v.naturalSampleRateHertz} Hz`,
    );
  console.log(
    `${rows.length} voice(s) for ${lang} (live list, ${new Date().toISOString().slice(0, 10)})`,
  );
}

async function audition() {
  const lang = values.lang ?? fail("--lang is required");
  const names = (values.voice ?? fail("--voice is required")).split(",").map((s) => s.trim());
  const lines = readFileSync(values["text-file"] ?? fail("--text-file is required"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const chars = lines.reduce((n, l) => n + billableChars(l), 0) * names.length;
  // Most expensive listed tier, no free tier: a deliberately high ceiling for a small set.
  const usd = (chars * 160) / 1_000_000;
  console.log(
    `Audition: ${lines.length} line(s) × ${names.length} voice(s) = ${chars} characters, ≤ US$${usd.toFixed(4)}`,
  );
  if (usd > BUDGET_USD) fail(`Audition estimate exceeds US$${BUDGET_USD}; shorten the set.`);
  if (!values.yes)
    fail("Re-run with --yes to synthesise (audition clips are local only, never shipped).");

  const synth = await providerSynth();
  const cfg = synthesisConfigFor(AudioBuildConfigSchema.shape.synthesis.parse({}));
  for (const name of names) {
    const dir = join(CACHE_DIR, "audition", name);
    mkdirSync(dir, { recursive: true });
    for (const [i, line] of lines.entries()) {
      const mp3 = await processClip(await synth.synthesize(line, name, lang, cfg), cfg);
      writeFileSync(join(dir, `${String(i + 1).padStart(2, "0")}.mp3`), mp3);
    }
    console.log(`  ${name}: ${lines.length} clip(s) in ${dir}`);
  }
}

async function build() {
  const packDir = resolve(values.pack ?? fail("--pack is required"));
  const packFile = join(packDir, "pack.json");
  const pack = LanguagePackSchema.parse(JSON.parse(readFileSync(packFile, "utf8")));
  const config = loadAudioConfig(packDir);
  const only = values.only ? new Set(values.only.split(",").map((s) => s.trim())) : undefined;
  const redo = values.redo ? new Set(values.redo.split(",").map((s) => s.trim())) : undefined;
  const plan = buildPlan(pack, config, packDir, only, redo);
  console.log(formatPlan(plan, config));

  const synth = config.provider === "azure" ? azureSynthesizer() : await googleSynthesizer();
  const usedVoices = [...new Set(plan.items.filter((i) => !i.recording).map((i) => i.voiceId))];
  const live = new Set((await synth.listVoices(pack.speechLang)).map((v) => v.name));
  const missing = usedVoices.filter((v) => !live.has(v));
  if (missing.length)
    fail(`Voice(s) not in the live list for ${pack.speechLang}: ${missing.join(", ")}`);

  if (values["dry-run"]) {
    recordDryRun(CACHE_DIR, plan);
    const blockers = synthesisBlockers(plan, config, CACHE_DIR, {
      budgetOverride: values["approve-over-budget"],
    });
    console.log(
      blockers.length
        ? `\nBefore a real run:\n- ${blockers.join("\n- ")}`
        : "\nDry run recorded. A real run may proceed.",
    );
    return;
  }
  const blockers = synthesisBlockers(plan, config, CACHE_DIR, {
    budgetOverride: values["approve-over-budget"],
  });
  if (blockers.length) fail(`Refusing to synthesise:\n- ${blockers.join("\n- ")}`);

  const next = await applyPlan(pack, plan, config, packDir, synth, { log: console.log });
  writeFileSync(packFile, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Wrote ${packFile}. Run: npm run validate:draft -- --pack ${values.pack}`);
}

async function qa() {
  const packDir = resolve(values.pack ?? fail("--pack is required"));
  const pack = LanguagePackSchema.parse(
    JSON.parse(readFileSync(join(packDir, "pack.json"), "utf8")),
  );
  const config = loadAudioConfig(packDir);
  const plan = buildPlan(pack, config, packDir);
  const failed: string[] = [];
  for (const item of plan.items) {
    const clip = pack.audioManifest[item.audioId];
    if (!clip) continue;
    const wav = await decodeToWav(
      join(packDir, "audio", clip.filePath),
      plan.synthesisConfig.sampleRateHertz,
    );
    try {
      // Human recordings are the reference; only TTS gets the tone check.
      await checkTake(
        wav,
        true,
        item.ipa,
        clip.source === "recording" ? undefined : pitchCheckFor(config, clip.voiceId),
      );
    } catch (e) {
      if (!(e instanceof ClipQualityError)) throw e;
      failed.push(item.audioId);
      console.log(`  ${item.audioId} "${item.native}": ${e.message}`);
    }
  }
  console.log(`${failed.length} of ${plan.items.length} clip(s) failed QA.`);
  if (failed.length)
    console.log(
      `Re-synthesise with:\n  npm run audio -- build --pack ${values.pack} --dry-run --redo ${failed.join(",")}`,
    );
}

const commands: Record<string, () => Promise<void>> = { voices, audition, build, qa };
const command = commands[positionals[0] ?? ""];
if (!command) fail("Usage: cli.ts voices | audition | build (see header comment)");
await command().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
