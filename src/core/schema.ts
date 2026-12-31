/**
 * PRD §5 data contract (v1.2 + amendment A1, approved by Davy 2026-12-30).
 * Single source of truth: TS types are inferred from these schemas and the
 * editor JSON Schema is generated from them (`npm run schema:json`).
 * Structural rules live here; cross-reference and tier rules live in the validator.
 */
import { z } from "zod";

export const LAYER_KEYS = [
  "sounds",
  "script",
  "patterns",
  "chunks",
  "scripts",
  "replies",
  "culture",
  "drills",
] as const;

export const CULTURE_DOMAINS = [
  "values_norms",
  "social_roles",
  "greetings_small_talk",
  "daily_routines",
  "food_drink",
  "money_markets",
  "public_space",
  "institutions_services",
  "calendar_observances",
  "sacred_sensitive",
  "body_gesture",
  "safety_friction",
] as const;

export const SCRIPT_CATEGORIES = [
  "greeting",
  "ordering",
  "paying",
  "directions_transport",
  "lodging",
  "shopping",
  "health_allergy",
  "mobility",
  "emergency",
  "repair",
] as const;

export const DRILL_TYPES = [
  "minimal_pair",
  "tone_stress_id",
  "numbers_at_speed",
  "reply_comprehension",
  "dictation",
  "production",
] as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/, "ids are lowercase [a-z0-9._-]");
const text = z.string().trim().min(1);
const isoDate = z.iso.date();
/** Context option ids must be usable inside a dimensionKey (no "."). */
const optionId = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, "option ids are lowercase [a-z0-9_-]");
/** "" (base) or sorted `dimension=option` pairs joined by "," — e.g. "formality=polite,speakerGender=male". */
const dimensionKey = z
  .string()
  .regex(/^$|^[A-Za-z][A-Za-z0-9]*=[a-z0-9_-]+(,[A-Za-z][A-Za-z0-9]*=[a-z0-9_-]+)*$/);

export const LayerKeySchema = z.enum(LAYER_KEYS);
export const DepthLevelSchema = z.enum(["core", "script", "linguist"]);
export const VerificationStatusSchema = z.enum(["draft", "verified"]);
export const CultureSeveritySchema = z.enum(["law", "strong_norm", "preference"]);
export const CultureDomainSchema = z.enum(CULTURE_DOMAINS);

export const SourceCitationSchema = z.strictObject({
  title: text,
  url: z.url().optional(),
  dateChecked: isoDate,
});

export const ContextDimensionSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/),
  label: text,
  defaultOptionId: optionId,
  options: z
    .array(z.strictObject({ id: optionId, label: text, description: text.optional() }))
    .min(2),
});

export const EntryVariantSchema = z.strictObject({
  dimensionKey: dimensionKey.refine((k) => k !== "", "variants need a non-empty dimensionKey"),
  native: text,
  romanization: text,
  ipa: text,
  prosodyLabel: text.optional(),
  status: VerificationStatusSchema,
  audioId: id.optional(),
});

export const EntrySchema = z.strictObject({
  id,
  native: text,
  romanization: text,
  ipa: text,
  prosodyLabel: text.optional(),
  glossEn: text,
  layer: LayerKeySchema,
  depth: DepthLevelSchema,
  status: VerificationStatusSchema,
  frequencyRank: z.int().positive().optional(),
  frequencySource: text.optional(),
  registerNote: text.optional(),
  informalSpellings: z.array(text).optional(),
  notes: text.optional(),
  audioId: id.optional(),
  variants: z.array(EntryVariantSchema).optional(),
});

export const LessonSchema = z.strictObject({
  id,
  unitId: id,
  unitTitle: text,
  order: z.int().nonnegative(),
  title: text,
  layer: LayerKeySchema,
  estimatedMinutes: z.number().positive(),
  prerequisiteLessonIds: z.array(id),
  entryIds: z.array(id),
  drillIds: z.array(id),
});

export const SoundRuleSchema = z.strictObject({
  id,
  title: text,
  depth: DepthLevelSchema,
  contrastWith: z.array(z.enum(["english", "mandarin"])),
  explanation: text,
  minimalPairEntryIds: z.array(z.tuple([id, id])),
  status: VerificationStatusSchema,
});

export const ScriptRuleSchema = z.strictObject({
  id,
  title: text,
  depth: DepthLevelSchema,
  explanation: text,
  exampleEntryIds: z.array(id),
  status: VerificationStatusSchema,
});

export const PatternSchema = z.strictObject({
  id,
  title: text,
  formula: text,
  explanation: text,
  exampleEntryIds: z.array(id),
  negationEntryIds: z.array(id).optional(),
  questionEntryIds: z.array(id).optional(),
  status: VerificationStatusSchema,
});

export const ScriptStepSchema = z.strictObject({
  stepOrder: z.int().nonnegative(),
  label: text,
  sayEntryId: id,
  likelyReplyIds: z.array(id),
  repairIds: z.array(id),
});

export const InteractionScriptSchema = z.strictObject({
  id,
  category: z.enum(SCRIPT_CATEGORIES),
  title: text,
  steps: z.array(ScriptStepSchema).min(1),
});

export const BuilderFrameSchema = z.strictObject({
  dimensionKey,
  nativeTemplate: text,
  romanizationTemplate: text,
  ipaTemplate: text,
  glossEnTemplate: text,
});

export const BuilderGroupSchema = z.strictObject({
  id,
  title: text,
  frames: z.array(BuilderFrameSchema).min(1),
  slots: z
    .array(z.strictObject({ slotId: id, label: text, optionEntryIds: z.array(id).min(1) }))
    .min(1),
  pregeneratedCombos: z
    .array(
      z.strictObject({
        slotChoices: z.record(id, id),
        dimensionKey,
        audioId: id,
      }),
    )
    .optional(),
});

export const CultureRuleSchema = z.strictObject({
  id,
  domain: CultureDomainSchema,
  rule: text,
  why: text,
  whenItApplies: text,
  severity: CultureSeveritySchema,
  source: SourceCitationSchema,
  validPeriod: text.optional(),
  status: VerificationStatusSchema,
});

export const CultureCoverageSchema = z.strictObject({
  domain: CultureDomainSchema,
  coverage: z.enum(["covered", "brief", "not_applicable"]),
  note: text.optional(),
});

export const NumberSystemSchema = z.strictObject({
  range: z.strictObject({ min: z.int(), max: z.int() }),
  formationRule: text,
  baseEntryIds: z.array(id).min(1),
  status: VerificationStatusSchema,
});

export const DrillSchema = z.strictObject({
  id,
  type: z.enum(DRILL_TYPES),
  promptEntryId: id.optional(),
  generatedNumber: z.int().optional(),
  choiceEntryIds: z.array(id).optional(),
  expectedAnswer: text.optional(),
  playbackRate: z.number().min(0.25).max(2).optional(),
});

/** Amendment A1: audio processing settings, hashed separately from the locked textHash. */
export const SynthesisConfigSchema = z.strictObject({
  pipelineVersion: text,
  requestEncoding: text, // e.g. "LINEAR16"
  sampleRateHertz: z.int().positive(),
  speakingRate: z.number().min(0.25).max(2),
  outputCodec: z.enum(["mp3", "aac"]),
  bitrateKbps: z.int().min(16).max(64),
  channels: z.literal(1),
  loudnessLufs: z.number().optional(),
  trimSilence: z.boolean(),
});

export const AudioManifestEntrySchema = z.strictObject({
  audioId: id,
  entryId: id,
  textHash: z.string().regex(/^[a-f0-9]{64}$/),
  voiceId: text,
  provider: text,
  licenseNote: text,
  format: z.enum(["mp3", "m4a"]),
  filePath: text,
  bytes: z.int().positive(),
  generatedAt: z.iso.datetime(),
  /** Amendment A4: "recording" = openly licensed human recording; absent = TTS. */
  source: z.enum(["tts", "recording"]).optional(),
  /** Amendment A4: required for recordings (credit, license, links). */
  attribution: z
    .strictObject({
      author: text,
      license: text,
      licenseUrl: z.url(),
      sourceUrl: z.url(),
    })
    .optional(),
  synthesisConfig: SynthesisConfigSchema.optional(),
  synthesisHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});

export const LanguagePackSchema = z.strictObject({
  $schema: z.string().optional(),
  id,
  languageName: text,
  nativeName: text,
  speechLang: z
    .string()
    .regex(/^(?:[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*|x(?:-[A-Za-z0-9]{1,8})+)$/, "BCP-47 tag"),
  scriptDirection: z.enum(["ltr", "rtl"]),
  romanizationSystem: text,
  version: text,
  lastReviewed: isoDate,
  sources: z.array(SourceCitationSchema),
  contextDimensions: z.array(ContextDimensionSchema),
  numberSystem: NumberSystemSchema,
  lessons: z.array(LessonSchema).min(1),
  entries: z.record(id, EntrySchema),
  sounds: z.array(SoundRuleSchema),
  scriptRules: z.array(ScriptRuleSchema),
  patterns: z.array(PatternSchema),
  scripts: z.array(InteractionScriptSchema),
  builderGroups: z.array(BuilderGroupSchema),
  cultureRules: z.array(CultureRuleSchema),
  cultureCoverage: z.array(CultureCoverageSchema),
  drills: z.array(DrillSchema),
  audioManifest: z.record(id, AudioManifestEntrySchema),
});

export const TripBundleSchema = z.strictObject({
  $schema: z.string().optional(),
  id,
  title: text,
  packs: z
    .array(z.strictObject({ packId: id, allocationPercent: z.number().min(0).max(100) }))
    .min(1),
  allocationNote: text,
  cultureAppendices: z
    .array(
      z.strictObject({ title: text, notes: z.array(text).min(1), source: SourceCitationSchema }),
    )
    .optional(),
});

export type LayerKey = z.infer<typeof LayerKeySchema>;
export type DepthLevel = z.infer<typeof DepthLevelSchema>;
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;
export type CultureDomain = z.infer<typeof CultureDomainSchema>;
export type SourceCitation = z.infer<typeof SourceCitationSchema>;
export type ContextDimension = z.infer<typeof ContextDimensionSchema>;
export type EntryVariant = z.infer<typeof EntryVariantSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export type Lesson = z.infer<typeof LessonSchema>;
export type SoundRule = z.infer<typeof SoundRuleSchema>;
export type ScriptRule = z.infer<typeof ScriptRuleSchema>;
export type Pattern = z.infer<typeof PatternSchema>;
export type ScriptStep = z.infer<typeof ScriptStepSchema>;
export type InteractionScript = z.infer<typeof InteractionScriptSchema>;
export type BuilderFrame = z.infer<typeof BuilderFrameSchema>;
export type BuilderGroup = z.infer<typeof BuilderGroupSchema>;
export type CultureRule = z.infer<typeof CultureRuleSchema>;
export type CultureCoverage = z.infer<typeof CultureCoverageSchema>;
export type NumberSystem = z.infer<typeof NumberSystemSchema>;
export type Drill = z.infer<typeof DrillSchema>;
export type SynthesisConfig = z.infer<typeof SynthesisConfigSchema>;
export type AudioManifestEntry = z.infer<typeof AudioManifestEntrySchema>;
export type LanguagePack = z.infer<typeof LanguagePackSchema>;
export type TripBundle = z.infer<typeof TripBundleSchema>;
