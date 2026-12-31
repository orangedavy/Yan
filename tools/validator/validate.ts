/**
 * PRD §8 tiered pack validator. Each check records the tier at which it blocks;
 * below that tier it is reported as a warning.
 */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  allContexts,
  composeBuilder,
  defaultContext,
  makeDimensionKey,
  parseDimensionKey,
} from "../../src/core/context.ts";
import {
  CULTURE_DOMAINS,
  LAYER_KEYS,
  type LanguagePack,
  LanguagePackSchema,
  type TripBundle,
  TripBundleSchema,
} from "../../src/core/schema.ts";
import { synthesisHash, textHash } from "../lib/audio-hash.ts";

export type Tier = "draft" | "verified";
/** Tier from which the issue blocks; "never" = always a warning. */
export type BlocksAt = Tier | "never";

export interface Issue {
  code: string;
  path: string;
  message: string;
  blocksAt: BlocksAt;
}

export interface ReportedIssue extends Issue {
  severity: "blocker" | "warning";
}

export const AUDIO_SOFT_BUDGET_BYTES = 10 * 1024 * 1024;
const MULTIPLE_CHOICE_DRILLS = new Set(["minimal_pair", "tone_stress_id", "reply_comprehension"]);

export function classify(issues: readonly Issue[], tier: Tier): ReportedIssue[] {
  return issues.map((issue) => ({
    ...issue,
    severity:
      issue.blocksAt === "draft" || (issue.blocksAt === "verified" && tier === "verified")
        ? "blocker"
        : "warning",
  }));
}

export interface PackValidationOptions {
  /** Directory containing pack.json; manifest filePaths resolve against `<packDir>/audio`. */
  packDir: string;
  /** Recorded reason for exceeding the 10 MB soft audio budget (§8.7). */
  audioBudgetOverride?: string | undefined;
}

export interface PackValidationResult {
  pack: LanguagePack | null;
  issues: Issue[];
}

export function validatePack(raw: unknown, options: PackValidationOptions): PackValidationResult {
  const parsed = LanguagePackSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      pack: null,
      issues: parsed.error.issues.map((i) => ({
        code: "schema",
        path: i.path.join("."),
        message: i.message,
        blocksAt: "draft",
      })),
    };
  }
  const pack = parsed.data;
  const issues: Issue[] = [];
  const add = (blocksAt: BlocksAt, code: string, path: string, message: string) =>
    issues.push({ code, path, message, blocksAt });

  checkContextDimensions(pack, add);
  checkEntries(pack, add);
  checkReferences(pack, add);
  checkLessons(pack, add);
  checkBuilders(pack, add);
  checkDrills(pack, add);
  checkCulture(pack, add);
  checkAudio(pack, options, add);
  return { pack, issues };
}

type Add = (blocksAt: BlocksAt, code: string, path: string, message: string) => void;

function checkDimensionKey(pack: LanguagePack, key: string, path: string, add: Add) {
  const pairs = parseDimensionKey(key);
  const dims = pairs.map(([d]) => d);
  if (dims.join(",") !== [...new Set(dims)].sort().join(",")) {
    add("draft", "dimension-key", path, `"${key}" must list unique dimensions sorted by id`);
  }
  for (const [dimId, optId] of pairs) {
    const dim = pack.contextDimensions.find((d) => d.id === dimId);
    if (!dim) add("draft", "dimension-key", path, `unknown context dimension "${dimId}"`);
    else if (!dim.options.some((o) => o.id === optId))
      add("draft", "dimension-key", path, `unknown option "${optId}" for dimension "${dimId}"`);
  }
}

function checkContextDimensions(pack: LanguagePack, add: Add) {
  duplicates(pack.contextDimensions.map((d) => d.id)).forEach((dup) => {
    add("draft", "duplicate-id", "contextDimensions", `duplicate dimension id "${dup}"`);
  });
  pack.contextDimensions.forEach((dim, i) => {
    const path = `contextDimensions.${i}`;
    duplicates(dim.options.map((o) => o.id)).forEach((dup) => {
      add("draft", "duplicate-id", path, `duplicate option id "${dup}"`);
    });
    if (!dim.options.some((o) => o.id === dim.defaultOptionId))
      add("draft", "reference", path, `defaultOptionId "${dim.defaultOptionId}" is not an option`);
  });
}

/** Missing combinations over the dimensions a set of keyed items uses (§5 validator warning). */
function missingCombinations(pack: LanguagePack, keys: readonly string[]): string[] {
  const dimIds = [...new Set(keys.flatMap((k) => parseDimensionKey(k).map(([d]) => d)))].sort();
  if (dimIds.length === 0) return [];
  const defaults = defaultContext(pack.contextDimensions);
  const defaultKey = makeDimensionKey(
    Object.fromEntries(dimIds.map((d) => [d, defaults[d] ?? ""])),
  );
  const present = new Set(keys);
  return allContexts(pack.contextDimensions, dimIds)
    .map(makeDimensionKey)
    .filter((key) => key !== defaultKey && !present.has(key));
}

function checkEntries(pack: LanguagePack, add: Add) {
  for (const [key, entry] of Object.entries(pack.entries)) {
    const path = `entries.${key}`;
    if (entry.id !== key)
      add("draft", "entry-key", path, `record key differs from id "${entry.id}"`);
    if (entry.frequencyRank !== undefined && !entry.frequencySource)
      add("draft", "frequency-source", path, "frequencyRank requires frequencySource");
    if (entry.status === "draft") add("verified", "draft-status", path, "entry is draft");
    if (!entry.audioId) add("verified", "missing-audio", path, "entry has no audioId");

    const variants = entry.variants ?? [];
    duplicates(variants.map((v) => v.dimensionKey)).forEach((dup) => {
      add("draft", "duplicate-variant", path, `duplicate variant "${dup}"`);
    });
    variants.forEach((variant, i) => {
      const vPath = `${path}.variants.${i}`;
      checkDimensionKey(pack, variant.dimensionKey, vPath, add);
      if (variant.status === "draft") add("verified", "draft-status", vPath, "variant is draft");
      if (!variant.audioId) add("verified", "missing-audio", vPath, "variant has no audioId");
    });
    for (const missing of missingCombinations(
      pack,
      variants.map((v) => v.dimensionKey),
    )) {
      add("never", "missing-variant", path, `no variant for "${missing}" (falls back per §5)`);
    }
  }
}

function checkReferences(pack: LanguagePack, add: Add) {
  const entryIds = new Set(Object.keys(pack.entries));
  const ref = (id: string, path: string) => {
    if (!entryIds.has(id)) add("draft", "reference", path, `unknown entry "${id}"`);
  };

  for (const [name, items] of [
    ["lessons", pack.lessons],
    ["sounds", pack.sounds],
    ["scriptRules", pack.scriptRules],
    ["patterns", pack.patterns],
    ["scripts", pack.scripts],
    ["builderGroups", pack.builderGroups],
    ["cultureRules", pack.cultureRules],
    ["drills", pack.drills],
  ] as const) {
    duplicates(items.map((item) => item.id)).forEach((dup) => {
      add("draft", "duplicate-id", name, `duplicate id "${dup}"`);
    });
  }

  pack.sounds.forEach((rule, i) => {
    rule.minimalPairEntryIds.forEach((pair, j) => {
      pair.forEach((id) => {
        ref(id, `sounds.${i}.minimalPairEntryIds.${j}`);
      });
    });
    if (rule.status === "draft") add("never", "draft-status", `sounds.${i}`, "sound rule is draft");
  });
  pack.scriptRules.forEach((rule, i) => {
    rule.exampleEntryIds.forEach((id) => {
      ref(id, `scriptRules.${i}.exampleEntryIds`);
    });
  });
  pack.patterns.forEach((p, i) => {
    for (const field of ["exampleEntryIds", "negationEntryIds", "questionEntryIds"] as const) {
      (p[field] ?? []).forEach((id) => {
        ref(id, `patterns.${i}.${field}`);
      });
    }
  });
  pack.numberSystem.baseEntryIds.forEach((id) => {
    ref(id, "numberSystem.baseEntryIds");
  });
  if (pack.numberSystem.range.min > pack.numberSystem.range.max)
    add("draft", "number-range", "numberSystem.range", "min exceeds max");

  pack.scripts.forEach((script, i) => {
    const path = `scripts.${i}`;
    const orders = script.steps.map((s) => s.stepOrder);
    if (duplicates(orders).length > 0)
      add("draft", "step-order", path, "stepOrder values must be unique");
    script.steps.forEach((step, j) => {
      const sPath = `${path}.steps.${j}`;
      ref(step.sayEntryId, `${sPath}.sayEntryId`);
      step.likelyReplyIds.forEach((id) => {
        ref(id, `${sPath}.likelyReplyIds`);
      });
      step.repairIds.forEach((id) => {
        ref(id, `${sPath}.repairIds`);
      });
      if (step.repairIds.length === 0)
        add("verified", "empty-repairs", sPath, "step has no repairIds");
      if (step.likelyReplyIds.length === 0)
        add(
          "never",
          "empty-replies",
          sPath,
          "step has no likelyReplyIds (ok only if not interactive)",
        );
    });
    if (script.steps.every((s) => s.likelyReplyIds.length === 0))
      add("verified", "empty-replies", path, "script has no likely replies at all");
  });
}

function checkLessons(pack: LanguagePack, add: Add) {
  const lessonIds = new Set(pack.lessons.map((l) => l.id));
  const drillIds = new Set(pack.drills.map((d) => d.id));
  const byId = new Map(pack.lessons.map((l) => [l.id, l]));

  for (const layer of LAYER_KEYS) {
    if (!pack.lessons.some((l) => l.layer === layer))
      add("draft", "missing-layer", "lessons", `no lesson for layer "${layer}" (all 8 must exist)`);
  }
  duplicates(pack.lessons.map((l) => l.order)).forEach((dup) => {
    add("draft", "lesson-order", "lessons", `duplicate lesson order ${dup}`);
  });

  pack.lessons.forEach((lesson, i) => {
    const path = `lessons.${i}`;
    lesson.entryIds.forEach((id) => {
      if (!pack.entries[id]) add("draft", "reference", `${path}.entryIds`, `unknown entry "${id}"`);
    });
    lesson.drillIds.forEach((id) => {
      if (!drillIds.has(id)) add("draft", "reference", `${path}.drillIds`, `unknown drill "${id}"`);
    });
    lesson.prerequisiteLessonIds.forEach((id) => {
      const prereq = byId.get(id);
      if (!lessonIds.has(id) || !prereq)
        add("draft", "reference", `${path}.prerequisiteLessonIds`, `unknown lesson "${id}"`);
      else if (prereq.order >= lesson.order)
        add(
          "draft",
          "lesson-order",
          path,
          `prerequisite "${id}" is not ordered before this lesson`,
        );
    });
    if (lesson.estimatedMinutes < 5 || lesson.estimatedMinutes > 8)
      add(
        "never",
        "lesson-length",
        path,
        `estimatedMinutes ${lesson.estimatedMinutes} outside 5–8`,
      );
  });
}

function checkBuilders(pack: LanguagePack, add: Add) {
  pack.builderGroups.forEach((group, i) => {
    const path = `builderGroups.${i}`;
    const slotIds = new Set(group.slots.map((s) => s.slotId));
    duplicates(group.slots.map((s) => s.slotId)).forEach((dup) => {
      add("draft", "duplicate-id", path, `duplicate slot "${dup}"`);
    });
    const frameKeys = group.frames.map((f) => f.dimensionKey);
    duplicates(frameKeys).forEach((dup) => {
      add("draft", "duplicate-variant", path, `duplicate frame "${dup}"`);
    });
    if (!frameKeys.includes(""))
      add("draft", "base-frame", path, 'needs a base frame (dimensionKey "")');

    group.frames.forEach((frame, j) => {
      const fPath = `${path}.frames.${j}`;
      checkDimensionKey(pack, frame.dimensionKey, fPath, add);
      for (const field of [
        "nativeTemplate",
        "romanizationTemplate",
        "ipaTemplate",
        "glossEnTemplate",
      ] as const) {
        const used = [...frame[field].matchAll(/\{([^}]+)\}/g)].map((m) => m[1] ?? "");
        used
          .filter((s) => !slotIds.has(s))
          .forEach((s) => {
            add("draft", "reference", `${fPath}.${field}`, `unknown slot "{${s}}"`);
          });
        [...slotIds]
          .filter((s) => !used.includes(s))
          .forEach((s) => {
            add("never", "unused-slot", `${fPath}.${field}`, `slot "{${s}}" not used`);
          });
      }
    });
    for (const missing of missingCombinations(pack, frameKeys.filter(Boolean))) {
      add("never", "missing-variant", path, `no frame for "${missing}" (falls back per §5)`);
    }

    group.slots.forEach((slot, j) => {
      slot.optionEntryIds.forEach((id) => {
        if (!pack.entries[id])
          add("draft", "reference", `${path}.slots.${j}`, `unknown entry "${id}"`);
      });
    });
    (group.pregeneratedCombos ?? []).forEach((combo, j) => {
      const cPath = `${path}.pregeneratedCombos.${j}`;
      checkDimensionKey(pack, combo.dimensionKey, cPath, add);
      for (const slot of group.slots) {
        const choice = combo.slotChoices[slot.slotId];
        if (!choice) add("draft", "reference", cPath, `missing choice for slot "${slot.slotId}"`);
        else if (!slot.optionEntryIds.includes(choice))
          add("draft", "reference", cPath, `"${choice}" is not an option of slot "${slot.slotId}"`);
      }
      Object.keys(combo.slotChoices)
        .filter((s) => !slotIds.has(s))
        .forEach((s) => {
          add("draft", "reference", cPath, `unknown slot "${s}"`);
        });
    });
  });
}

function checkDrills(pack: LanguagePack, add: Add) {
  const { min, max } = pack.numberSystem.range;
  pack.drills.forEach((drill, i) => {
    const path = `drills.${i}`;
    const refs = [drill.promptEntryId, ...(drill.choiceEntryIds ?? [])].filter(
      (id): id is string => id !== undefined,
    );
    refs.forEach((id) => {
      if (!pack.entries[id]) add("draft", "reference", path, `unknown entry "${id}"`);
    });
    if (MULTIPLE_CHOICE_DRILLS.has(drill.type)) {
      if ((drill.choiceEntryIds?.length ?? 0) < 2)
        add("draft", "drill-shape", path, `${drill.type} needs ≥2 choiceEntryIds`);
      if (!drill.promptEntryId)
        add("draft", "drill-shape", path, `${drill.type} needs promptEntryId`);
      else if (!drill.choiceEntryIds?.includes(drill.promptEntryId))
        add("draft", "drill-shape", path, "promptEntryId must be one of choiceEntryIds");
    }
    if (drill.type === "numbers_at_speed") {
      if (drill.generatedNumber === undefined && !drill.promptEntryId)
        add("draft", "drill-shape", path, "needs generatedNumber or promptEntryId");
      if (
        drill.generatedNumber !== undefined &&
        (drill.generatedNumber < min || drill.generatedNumber > max)
      )
        add(
          "draft",
          "drill-shape",
          path,
          `generatedNumber outside numberSystem.range ${min}–${max}`,
        );
    }
    if ((drill.type === "numbers_at_speed" || drill.type === "dictation") && !drill.expectedAnswer)
      add("draft", "drill-shape", path, `${drill.type} needs expectedAnswer`);
    if ((drill.type === "dictation" || drill.type === "production") && !drill.promptEntryId)
      add("draft", "drill-shape", path, `${drill.type} needs promptEntryId`);
  });
}

function checkCulture(pack: LanguagePack, add: Add) {
  for (const domain of CULTURE_DOMAINS) {
    const rows = pack.cultureCoverage.filter((c) => c.domain === domain);
    if (rows.length !== 1)
      add(
        "draft",
        "culture-coverage",
        "cultureCoverage",
        `domain "${domain}" must appear exactly once`,
      );
  }
  pack.cultureCoverage.forEach((c, i) => {
    const path = `cultureCoverage.${i}`;
    if (c.coverage !== "covered") {
      if (!c.note) add("draft", "culture-coverage", path, `"${c.coverage}" requires a note`);
      add("never", "culture-brief", path, `${c.domain} is ${c.coverage}`);
    } else if (!pack.cultureRules.some((r) => r.domain === c.domain)) {
      add("verified", "culture-coverage", path, `${c.domain} marked covered but has no rules`);
    }
  });
  pack.cultureRules.forEach((rule, i) => {
    const path = `cultureRules.${i}`;
    // Observance rules are the date-sensitive class the schema can identify structurally.
    if (rule.domain === "calendar_observances" && !rule.validPeriod)
      add("verified", "valid-period", path, "date-sensitive rule needs validPeriod");
    if (rule.status === "draft") add("never", "draft-status", path, "culture rule is draft");
  });
}

export interface AudioDeclaration {
  audioId: string;
  native: string;
  /** Entry id, or builder group id for pregenerated combos (manifest `entryId`). */
  ownerId: string;
  path: string;
}

/** Every audioId declaration with the text it must have been synthesized from. */
export function declaredAudio(pack: LanguagePack): AudioDeclaration[] {
  const declared: AudioDeclaration[] = [];
  for (const entry of Object.values(pack.entries)) {
    const path = `entries.${entry.id}`;
    if (entry.audioId)
      declared.push({ audioId: entry.audioId, native: entry.native, ownerId: entry.id, path });
    (entry.variants ?? []).forEach((v, i) => {
      if (v.audioId)
        declared.push({
          audioId: v.audioId,
          native: v.native,
          ownerId: entry.id,
          path: `${path}.variants.${i}`,
        });
    });
  }
  pack.builderGroups.forEach((group, i) => {
    (group.pregeneratedCombos ?? []).forEach((combo, j) => {
      const context = Object.fromEntries(parseDimensionKey(combo.dimensionKey));
      const phrase = composeBuilder(group, combo.slotChoices, pack.entries, context);
      declared.push({
        audioId: combo.audioId,
        native: phrase.native,
        ownerId: group.id,
        path: `builderGroups.${i}.pregeneratedCombos.${j}`,
      });
    });
  });
  return declared;
}

function checkAudio(pack: LanguagePack, options: PackValidationOptions, add: Add) {
  const audioDir = join(options.packDir, "audio");
  const declarations = declaredAudio(pack);
  const declaredIds = new Set(declarations.map((d) => d.audioId));
  const sourceIds = new Set([...Object.keys(pack.entries), ...pack.builderGroups.map((g) => g.id)]);
  let totalBytes = 0;

  const sizedFiles = new Set<string>();
  for (const { audioId, native, ownerId, path } of declarations) {
    const m = pack.audioManifest[audioId];
    if (!m) {
      add("draft", "audio-missing-manifest", path, `audioId "${audioId}" is not in audioManifest`);
      continue;
    }
    if (m.textHash !== textHash(native, pack.speechLang, m.voiceId))
      add("draft", "audio-stale", path, `audio "${audioId}" textHash does not match current text`);
    if (m.entryId !== ownerId)
      add(
        "draft",
        "audio-owner",
        path,
        `audio "${audioId}" belongs to "${m.entryId}", not "${ownerId}"`,
      );
    if (m.synthesisConfig && m.synthesisHash !== synthesisHash(m.synthesisConfig))
      add(
        "draft",
        "audio-stale",
        path,
        `audio "${audioId}" synthesisHash does not match its config`,
      );
    const file = join(audioDir, m.filePath);
    if (!existsSync(file)) {
      add("draft", "audio-missing-file", path, `file not found: ${m.filePath}`);
      continue;
    }
    const size = statSync(file).size;
    if (!sizedFiles.has(file)) totalBytes += size;
    sizedFiles.add(file);
    if (size !== m.bytes)
      add("never", "audio-bytes", path, `manifest bytes ${m.bytes} ≠ file size ${size}`);
  }

  for (const [key, m] of Object.entries(pack.audioManifest)) {
    const path = `audioManifest.${key}`;
    if (m.audioId !== key)
      add("draft", "manifest-key", path, `record key differs from "${m.audioId}"`);
    if (!sourceIds.has(m.entryId))
      add("draft", "reference", path, `entryId "${m.entryId}" is not an entry or builder group`);
    if (!declaredIds.has(key))
      add("never", "audio-orphan", path, "clip is not referenced by any item");
    if (m.source === "recording" && !m.attribution)
      add(
        "draft",
        "audio-attribution",
        path,
        "recordings need attribution (author, license, links)",
      );
    if (m.synthesisConfig && !m.synthesisHash)
      add("draft", "audio-stale", path, "synthesisConfig present without synthesisHash");
  }

  if (totalBytes > AUDIO_SOFT_BUDGET_BYTES && !options.audioBudgetOverride) {
    const mb = (totalBytes / 1024 / 1024).toFixed(1);
    add("verified", "audio-budget", "audioManifest", `${mb} MB exceeds the 10 MB soft budget`);
  }
}

export function validateBundle(raw: unknown, packIds: ReadonlySet<string>): Issue[] {
  const parsed = TripBundleSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => ({
      code: "schema",
      path: i.path.join("."),
      message: i.message,
      blocksAt: "draft",
    }));
  const bundle: TripBundle = parsed.data;
  const issues: Issue[] = [];
  bundle.packs.forEach((p, i) => {
    if (!packIds.has(p.packId))
      issues.push({
        code: "reference",
        path: `packs.${i}`,
        message: `unknown pack "${p.packId}"`,
        blocksAt: "draft",
      });
  });
  const total = bundle.packs.reduce((sum, p) => sum + p.allocationPercent, 0);
  if (Math.abs(total - 100) > 1e-9)
    issues.push({
      code: "allocation",
      path: "packs",
      message: `allocationPercent sums to ${total}, expected 100`,
      blocksAt: "draft",
    });
  return issues;
}

function duplicates<T>(values: readonly T[]): T[] {
  const seen = new Set<T>();
  const dups = new Set<T>();
  for (const v of values) (seen.has(v) ? dups : seen).add(v);
  return [...dups];
}
