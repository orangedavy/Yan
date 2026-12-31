# PRD: Universal Language Skeleton App (V1)

- **Status:** Locked by Davy on Dec 30, 2026
- **Owner:** Davy
- **Version:** 1.2 (locked V1 handoff spec)
- **Contract scope:** Sections 1–9 are the universal, language-agnostic core. Appendix A is one test case. If core and appendix conflict, the core wins.

## 1. Goals

Build a lightweight, offline-first Progressive Web App (PWA) that teaches the skeleton of any language in roughly 20% of full-course time. All language content lives in strict JSON data packs; switching language means swapping a pack, with zero shell-code changes.

1. **Fast structural acquisition:** sounds, script decoding, core patterns, high-frequency chunks, routine interactions, and likely replies, in a fixed 8-layer order.
2. **Dual utility:** linguistic curiosity (phonology, IPA, writing systems) and practical transactions (ordering, paying, directions, transport, lodging, health, mobility, emergencies). Phonology/script depth is a feature, not scope creep.
3. **Bidirectional training:** production and comprehension — natural-speed replies, numbers at speed, and repair phrases.
4. **Phone-first, truly offline:** installable on Android, one-handed and legible outdoors; the same app scales to a wider reading view on desktop/macOS. macOS is fine — bundled audio (§6.4) removes the voice-quality hurdle there.
5. **Honest claims:** coverage is **80% of routine transactions**. Never claim "80% comprehension" or "80% of a language."

## 2. User and operating model

- **Primary operator:** Davy, fluent in English and Mandarin. Phonology explanations may contrast with English or Mandarin ("no equivalent in English; closest is…"), but **all V1 entry and builder glosses are English only**.
- **Layered depth:** tag phonology/script items `core`, `script`, or `linguist` so depth stays available without blocking a first usable phrase.
- **Single-operator V1:** one person operates the phone. Multi-user study profiles are V2.
- **Family travel:** a global toggle switches context dimensions (e.g. speaker gender, formality) when handing the phone to another speaker. Needs Davy speaks _about_ family (mobility, allergies) are authored as third-person phrases in his own register, plus Show-to-Local cards — they do not flip with the toggle.

## 3. Scope and V1 decisions

Decisions below were confirmed and locked by Davy on Dec 30, 2026. Changing any of them requires his explicit approval.

| Dimension           | V1 decision                                                                            |
| ------------------- | -------------------------------------------------------------------------------------- |
| IPA display         | On by default, manual toggle                                                           |
| Romanization        | On by default, manual toggle; no auto-fading                                           |
| Lesson length       | 5–8 minute bursts                                                                      |
| Progress            | Completion checkmarks; spaced repetition (SRS) is V2                                   |
| Gloss language      | English only in V1; no Mandarin gloss authoring or UI setting                          |
| Primary audio       | Bundled pre-generated Google Cloud Text-to-Speech clips (MP3 or M4A/AAC)               |
| Fallback audio      | OS device TTS via `speechLang`; no custom voice-picker UI                              |
| Pack delivery       | Bundled in the V1 build                                                                |
| Search / read-aloud | Offline pack search + paste-and-read-aloud scratchpad (§6.3); API/interpretation is V2 |

| Verification | Entry-level \`status: "draft" \\ | "verified"\`, tiered validator (§8) |

| Universality proof | Strict data/shell boundary in V1; second-language pack in V2 |

**V1 in scope:** universal PWA shell (Learn, Use, Search, Settings; offline service worker; zero CDN dependencies); strict schema + validator; build-time audio pipeline with hash manifest and cost dry-run; lesson progression from pack data; `contextDimensions` toggle from pack metadata; fixed-frame builders with pre-inflected slot values; one test-case trip bundle (Appendix A) with zero language-specific shell code.

**V2 (deferred):** second-language proof pack (Korean for addressee honorifics/agglutination, or Arabic for RTL/diglossia); Mandarin glosses; optional API for arbitrary-text translation/breakdown/IPA (opt-in, with privacy and cost guardrails); SRS; downloadable packs; multi-user profiles; sync; native human recordings; speech recognition.

**Out of scope:** fluency course, dictionary, general translator, social/gamification/streaks, accounts, push notifications, handwriting/OCR, booking/payment, per-language custom screens.

## 4. Universal 8-layer architecture

Every pack follows the same eight layers in learning order. A layer may be small (e.g. script for a Latin-alphabet language) but must exist, so format never changes.

| Order | Layer key  | Required contents                                                                                                                                                         |
| ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `sounds`   | Inventory, contrasts vs. English/Mandarin, syllable structure, tone/stress, reductions, minimal pairs                                                                     |
| 2     | `script`   | Script type/direction, grapheme-to-sound rules, sight words, numbers, signage                                                                                             |
| 3     | `patterns` | Word order, pronouns, negation, questions, tense/aspect, classifiers/honorifics/affixes                                                                                   |
| 4     | `chunks`   | High-frequency function words and frames (want, can, where, how much, more/less, without, already/not yet, wait, help)                                                    |
| 5     | `scripts`  | Transaction dialogues: greeting, ordering, paying + payment failures, directions/transport, lodging + problems, shopping, health/allergies, mobility, emergencies, repair |
| 6     | `replies`  | Natural-speed likely answers: numbers/prices, yes/no, wait, sold out, cash/card, preference prompts, directions, party size                                               |
| 7     | `culture`  | Everyday interaction mechanics across 12 domains (§6.5)                                                                                                                   |
| 8     | `drills`   | Active recall generated from entries: minimal pairs, tone/stress ID, numbers at speed, reply comprehension, dictation, production                                         |

**Representation rules**

- **Depth:** `depth: "core" | "script" | "linguist"`. Linguist items (neutralization, sandhi, spelling traps) are visually distinct and never block first usable phrases.
- **One romanization system** per pack, named in pack metadata. Informal/menu spellings are entry variants, never mixed into the main line.
- **Display cap, max 3 lines:** native script; romanization; IPA + plain prosody label (tone as contour icon + name, not superscript numerals). Mark stress/reduction only where it helps; never state a tendency as absolute.
- **No duplication:** each item stored once in `entries`, referenced by `id` from lessons, scripts, builders, and drills. Topic vocabulary is capped and fills slots inside chunks; frequency and function words come first.
- **Gloss language:** `glossEn` is required and is the only gloss authored or displayed in V1. Do not add Mandarin gloss fields, content, or a gloss-language setting until Davy approves that scope for V2.

## 5. Data schema contract

The shell loads any valid `LanguagePack` without inspecting `pack.id` or branching on language names. Schema changes need Davy's explicit confirmation. A **pack is one language**. A trip using several languages is a `TripBundle` referencing multiple packs with an allocation; culture-only appendices (e.g. a city's ordering etiquette) attach to a bundle as notes, not as packs.

```typescript
export type LayerKey =
  "sounds" | "script" | "patterns" | "chunks" | "scripts" | "replies" | "culture" | "drills";
export type DepthLevel = "core" | "script" | "linguist";
export type VerificationStatus = "draft" | "verified";
export type CultureSeverity = "law" | "strong_norm" | "preference";

export interface SourceCitation {
  title: string;
  url?: string;
  dateChecked: string; // ISO YYYY-MM-DD
}

export interface ContextDimension {
  id: string; // e.g. "speakerGender", "formality", "addresseeStatus"
  label: string;
  defaultOptionId: string;
  options: Array<{ id: string; label: string; description?: string }>;
}

export interface EntryVariant {
  /** Sorted dimension=option pairs, e.g. "speakerGender=female" */
  dimensionKey: string;
  native: string;
  romanization: string;
  ipa: string;
  prosodyLabel?: string;
  status: VerificationStatus;
  audioId?: string; // optional until audio is generated (§8 tiers)
}

export interface Entry {
  id: string;
  native: string;
  romanization: string;
  ipa: string;
  prosodyLabel?: string;
  glossEn: string; // English only in V1
  layer: LayerKey;
  depth: DepthLevel;
  status: VerificationStatus;
  /** Only with a named source/method; never invent a rank. */
  frequencyRank?: number;
  frequencySource?: string; // required if frequencyRank is present
  registerNote?: string;
  informalSpellings?: string[];
  notes?: string;
  audioId?: string; // optional for draft; required for verified release
  variants?: EntryVariant[];
}
```

```typescript
export interface Lesson {
  id: string;
  unitId: string;
  unitTitle: string;
  order: number;
  title: string;
  layer: LayerKey;
  estimatedMinutes: number; // target 5–8
  prerequisiteLessonIds: string[];
  entryIds: string[];
  drillIds: string[];
}

export interface SoundRule {
  id: string;
  title: string;
  depth: DepthLevel;
  contrastWith: Array<"english" | "mandarin">;
  explanation: string;
  minimalPairEntryIds: Array<[string, string]>;
  status: VerificationStatus;
}

export interface ScriptRule {
  id: string;
  title: string;
  depth: DepthLevel;
  explanation: string;
  exampleEntryIds: string[];
  status: VerificationStatus;
}

export interface Pattern {
  id: string;
  title: string;
  formula: string;
  explanation: string;
  exampleEntryIds: string[];
  negationEntryIds?: string[];
  questionEntryIds?: string[];
  status: VerificationStatus;
}

export interface ScriptStep {
  stepOrder: number;
  label: string; // e.g. "Ask", "Likely reply", "Follow-up", "Exit"
  sayEntryId: string;
  likelyReplyIds: string[]; // non-empty for interactive steps
  repairIds: string[]; // non-empty
}

export interface InteractionScript {
  id: string;
  category:
    | "greeting"
    | "ordering"
    | "paying"
    | "directions_transport"
    | "lodging"
    | "shopping"
    | "health_allergy"
    | "mobility"
    | "emergency"
    | "repair";
  title: string;
  steps: ScriptStep[];
}

/** One builder frame, fully specified per context variant. */
export interface BuilderFrame {
  dimensionKey: string; // "" for the base frame
  nativeTemplate: string; // {slotId} placeholders
  romanizationTemplate: string;
  ipaTemplate: string;
  glossEnTemplate: string; // English only in V1
}

/**
 * Fixed-frame substitution only; slot options are pre-inflected entries
 * valid in this frame. No dynamic morphology generation.
 */
export interface BuilderGroup {
  id: string;
  title: string;
  frames: BuilderFrame[]; // base frame + any context variants
  slots: Array<{
    slotId: string;
    label: string;
    optionEntryIds: string[];
  }>;
  /**
   * Audio for a composed phrase: pre-generate the common combinations
   * listed here as bundled clips; any other combination falls back to
   * device TTS and is labelled as fallback audio in the UI.
   */
  pregeneratedCombos?: Array<{
    slotChoices: Record<string, string>; // slotId -> entryId
    dimensionKey: string;
    audioId: string;
  }>;
}
```

```typescript
export type CultureDomain =
  | "values_norms"
  | "social_roles"
  | "greetings_small_talk"
  | "daily_routines"
  | "food_drink"
  | "money_markets"
  | "public_space"
  | "institutions_services"
  | "calendar_observances"
  | "sacred_sensitive"
  | "body_gesture"
  | "safety_friction";

export interface CultureRule {
  id: string;
  domain: CultureDomain;
  rule: string;
  why: string;
  whenItApplies: string; // regional/contextual scope
  severity: CultureSeverity;
  source: SourceCitation;
  validPeriod?: string; // required for date-sensitive items
  status: VerificationStatus;
}

/** Per-domain coverage; brief or not-applicable with a note beats filler. */
export interface CultureCoverage {
  domain: CultureDomain;
  coverage: "covered" | "brief" | "not_applicable";
  note?: string; // required unless "covered"
}

/** How numbers are formed and drilled; drills generate from this, not ad hoc. */
export interface NumberSystem {
  range: { min: number; max: number }; // drill range, e.g. prices/quantities
  formationRule: string; // plain-language rule + irregulars
  baseEntryIds: string[]; // digits, tens, hundreds, currency/quantity units
  status: VerificationStatus;
}

export interface Drill {
  id: string;
  type:
    | "minimal_pair"
    | "tone_stress_id"
    | "numbers_at_speed"
    | "reply_comprehension"
    | "dictation"
    | "production";
  promptEntryId?: string; // absent for generated number drills
  generatedNumber?: number; // within NumberSystem.range
  choiceEntryIds?: string[]; // required for multiple-choice drills
  expectedAnswer?: string; // required for number/dictation drills
  playbackRate?: number; // default 1.0; natural speed for reply/number drills
}

export interface AudioManifestEntry {
  audioId: string;
  entryId: string; // or builder combo id
  textHash: string; // sha256(native + "|" + speechLang + "|" + voiceId)
  voiceId: string;
  provider: string;
  licenseNote: string; // terms checked, date, permitted use (§6.4)
  format: "mp3" | "m4a";
  filePath: string; // relative to pack audio directory
  bytes: number;
  generatedAt: string; // ISO timestamp
}

export interface LanguagePack {
  id: string;
  languageName: string;
  nativeName: string;
  speechLang: string; // BCP-47 tag for device-TTS fallback
  scriptDirection: "ltr" | "rtl";
  romanizationSystem: string;
  version: string;
  lastReviewed: string; // ISO YYYY-MM-DD
  sources: SourceCitation[];
  contextDimensions: ContextDimension[];
  numberSystem: NumberSystem;
  lessons: Lesson[];
  entries: Record<string, Entry>;
  sounds: SoundRule[];
  scriptRules: ScriptRule[];
  patterns: Pattern[];
  scripts: InteractionScript[];
  builderGroups: BuilderGroup[];
  cultureRules: CultureRule[];
  cultureCoverage: CultureCoverage[]; // all 12 domains accounted for
  drills: Drill[];
  audioManifest: Record<string, AudioManifestEntry>;
}

/** A trip/test case spanning several packs. Allocation lives here, not in a pack. */
export interface TripBundle {
  id: string;
  title: string;
  packs: Array<{
    packId: string;
    allocationPercent: number; // study-time share; rationale in allocationNote
  }>;
  allocationNote: string; // nights per language, how far existing languages carry
  cultureAppendices?: Array<{
    title: string; // e.g. a city's ordering etiquette — notes, not a pack
    notes: string[];
    source: SourceCitation;
  }>;
}
```

**Variant fallback (deterministic):** resolve an entry for the active context by (1) exact `dimensionKey` match, else (2) the variant matching the most active dimensions (ties: first declared), else (3) the base entry. Fallback is silent in Use mode — the phrase must work — but the authoring validator warns on every missing combination so gaps are fixed in data, not discovered in the field.

## 6. Functional requirements

### 6.1 Learn mode

- Linear path grouped by units, ordered by `Lesson.order`; clear Start/Continue CTA, duration, completion checkmarks (persisted locally), and next action.
- `core`/`script`/`linguist` tiers visually distinct; `linguist` behind an explicit expandable, optional on first pass.
- Unverified badge on `status: "draft"` entries.
- Every drill requires an explicit answer (tap, enter number, type/select). No blur-to-reveal.

### 6.2 Use mode

- One tap from bottom navigation. Contains interaction scripts by category (Say → Likely Replies → Repair → Exit), fixed-frame builders (full phrase in native/romanization/IPA/gloss, audio, Show-to-Local), and a persistent Quick Repair bar ("speak slowly", "repeat", "write it down", "please point").
- **Context toggle:** rendered from `pack.contextDimensions`, persistent in Use and accessible in Learn. Changing it updates text, IPA, builders, drills, search results, and audio everywhere, using the §5 fallback rules.
- **Show-to-Local:** full-screen native script at maximum legible size, high contrast, one-tap exit, optional footer asking the other person to point, write, or type a number. Request Wake Lock where available; if unavailable or denied, degrade gracefully (no error state) — the screen still works.

### 6.3 Search and paste-and-read-aloud

Search is a **bottom-navigation tab** (Learn, Use, Search, Settings) — one consistent entry point, not a modal in some places and a tab in others.

- **Pack search (offline):** matches `native`, `romanization`, `informalSpellings`, and `glossEn` across entries, respecting the active context toggle. Tap plays bundled audio (speed 0.75x/1.0x) with a Show-to-Local action.
- **Paste-and-read-aloud scratchpad (offline):** type or paste any target-language word, phrase, or sentence and hear it read whole via device TTS (`speechSynthesis`, `pack.speechLang`, OS default voice), with speed control and replay. This is the whole-phrase read-out Davy asked for; it needs no API.
- Show a plain notice when no OS voice for `speechLang` is installed. Never fabricate translation, romanization, or IPA for pasted text. Optional API interpretation/breakdown is V2, opt-in only (§3).

### 6.4 Audio pipeline and guardrails

- **Provider (locked):** Google Cloud Text-to-Speech, called only at build time. The shipped PWA makes no Google Cloud calls and contains no API key, service-account credential, or other secret. **Primary:** bundled pre-generated clips from `audioManifest`, identical on Android and macOS, fully offline. Label all TTS as practice audio. **Fallback:** device TTS for entries/combos without a bundled clip, labelled as fallback in the UI.
- **Voice selection:** at audio-build setup, query Google's current voice list for the pack's `speechLang`; do not hard-code a voice name from memory. Prefer the best available neural tier that passes an audition set (minimal pairs, tone/stress contrasts, numbers at speed, polite particles, and likely replies). Where a context dimension implies a speaker voice (e.g. speaker gender), prefer a matching Google voice for that variant if one passes audition; otherwise use the pack's chosen voice and record that choice. Store the exact `voiceId` per clip in `audioManifest`.
- **Cost guardrail:** `--dry-run` is mandatory before the first synthesis run for a pack and whenever the voice changes. It reports new/modified clip count, billable characters, voice tier, and estimated cost using rates rechecked that day. For scale, rates checked Dec 30, 2026 were WaveNet $4 per 1M characters after 4M free/month, Neural2 $16 after 1M free/month, and Chirp 3: HD $30 after 1M free/month; a V1 pack is expected to use only tens of thousands of characters, so cost should be negligible or covered by free usage, but the dry-run number is the authority. Stop and ask Davy before any run estimated above **US$5**.
- **Encoding/size:** 24–32 kbps MP3 or M4A/AAC; soft budget **10 MB per pack**.
- **Build script:** `textHash = sha256(native + "|" + speechLang + "|" + voiceId)` per entry, variant, and pre-generated builder combo; skip regeneration when the hash matches (idempotent); stale or missing files for declared `audioId`s fail validation (§8). Credentials come from the build environment only and are never committed with pack data.
- **Licensing:** do not assume Google Cloud terms permit every form of bundling or distribution. Before generating audio — and again before any distribution beyond Davy's own devices — check the current Google Cloud terms for static-file bundling, record provider, voice, terms date, and permitted use in `licenseNote`, and stop if terms do not allow the intended use.

### 6.5 Culture and accuracy

Culture means learning how a place works: what people expect, what counts as polite or rude, and where a newcomer missteps. Research prompts per pack: How do people greet, thank, apologise, refuse? Who is addressed how, and what changes with age/status? What is rude, embarrassing, or illegal that a visitor might do unknowingly? How do meals, money, queues, and transport actually work? What changes on holidays/observances or at certain hours? What do locals wish visitors knew?

- All 12 domains are accounted for in `cultureCoverage`. Depth follows relevance: `brief` or `not_applicable` with a note is acceptable; filler rules written to fill a domain are not.
- Each rule carries `severity`, scope (`whenItApplies`), a reputable source, and `dateChecked`. Date-sensitive items require `validPeriod` and re-verification if travel dates shift.
- Teach polite defaults; mark casual forms explicitly. Register mistakes are defects. IPA/transcriptions are `draft` until checked against a named source or competent speaker.

## 7. UI, accessibility, and technical requirements

- **PWA, true offline:** service worker precaches HTML, JS, CSS, local fonts, pack JSON, and bundled audio. Zero CDN calls in production. Must pass a full Airplane Mode test.
- **Layout:** phone-first bottom navigation (Learn, Use, Search, Settings), one-thumb reach, no fixed sidebar on mobile, centered reading container on desktop/macOS.
- **Legibility:** WCAG AA minimum (AAA preferred for Show-to-Local), tap targets ≥44×44 px, respects OS font scaling.
- **Accessibility:** `aria-label` on audio controls and toggles; meaning and verification status never conveyed by color alone.
- **Local only:** progress, active context dimensions, IPA/romanization visibility, and playback speed persist locally per pack. No tracking, analytics, or runtime network requests.

## 8. Validator and acceptance criteria

Two tiers, so Davy can study a pack while it is still being audited:

**Draft tier** (build for Davy's own study; warnings, not blockers, unless noted):

1. Schema-valid; zero broken ID references across lessons, scripts, builders, drills, entries — _blocker_.
2. Every entry has `native`, `romanization`, `ipa`, `glossEn`, `status` — _blocker_. `frequencyRank` without `frequencySource` — _blocker_.
3. Missing `audioId`, draft entries, missing variant combinations, and `brief`/`not_applicable` culture domains: warned and badged in UI, not blocked.
4. Any declared `audioId` must exist in `audioManifest` with a matching `textHash` and file — _blocker_ (a declared-but-stale clip is worse than none).

**Verified-release tier** (all draft checks, plus blockers):

5. Every entry and variant is `status: "verified"` with bundled audio; every interaction script has non-empty `likelyReplyIds` and `repairIds`.
6. Every culture rule has scope, severity, source, and `dateChecked`; date-sensitive rules have `validPeriod`; all 12 domains are `covered` or justified `brief`/`not_applicable`.
7. Pack audio under the 10 MB soft budget, or explicitly overridden with a recorded reason. Provider licensing recorded (§6.4).
8. **Universality scan:** shell source contains no target-language branching or labels — no conditionals on pack/language identity, no hard-coded target-language strings. Mentions of English/Mandarin as contrast languages, and BCP-47 examples in documentation, are allowed and expected.

**Functional acceptance checklist**

- [ ] **Stub-pack test:** a dummy fixture pack (RTL script, no tones, different `contextDimensions`) loads and renders with zero shell changes. This is a test fixture proving the boundary, not the V2 second-language proof.
- [ ] **Offline:** load, navigate, play bundled audio, run drills, search, paste-and-read-aloud (where a voice exists), and Show-to-Local with network disabled.
- [ ] **Context switching:** toggling a dimension updates scripts, builders, drills, search, and audio consistently, with §5 fallback where a variant is missing.
- [ ] **Builder audio:** pre-generated combos play bundled clips; other combos play device TTS labelled as fallback.
- [ ] **Scratchpad:** pasted text reads aloud whole via OS TTS when a voice is installed; clean plain message when absent.
- [ ] **Honesty:** no "80% comprehension" anywhere; draft entries show an unverified indicator.

## 9. Agent execution protocol

1. **Declare the slice first:** `schema + validator`, `audio build script`, `PWA shell`, `pack data`, or `QA review`.
2. **Data over code:** language-specific rules, variants, and labels go in pack JSON. If a phenomenon cannot fit §5, pause and propose a schema change to Davy.
3. **Research before authoring:** populate `sources`/`dateChecked` for culture, IPA, and date-sensitive notes; mark unverified generated content `draft`. Never invent frequency ranks, licensing terms, or cultural rules.
4. **Handoff report per slice:** files changed, validator output (which tier), offline/audio tests actually run — never claim untested behavior — open flags, next smallest step.

## Appendix A: V1 test case — Southeast Asia, Feb 2027

> Boundary rule: instantiation data only. Do not hard-code Thai, Malay, Singapore, or February 2027 dates into the shell, schema, or default UI copy.

- **Trip bundle:** two language packs — Thai and Malay — plus a Singapore culture appendix. Singapore is **not** a language pack; English and Mandarin cover routine transactions there.
- **Trip context:** 13 nights — Singapore (2), Kuala Lumpur (3), Chiang Mai (4), Bangkok (4) — with parents and an 84-year-old grandmother.
- **Allocation:** **80% Thai, 20% Malay** study time, recorded in the bundle's `allocationNote` (8 nights in Thailand; English/Mandarin carry Singapore and most of Kuala Lumpur). Singapore appendix: kopitiam ordering terms, tray return, tissue-packet etiquette.
- **Context dimensions:** Thai pack `speakerGender`: `male` (`khrap`, default) / `female` (`kha`), applied everywhere via §5 fallback. Third-person family phrases (wheelchair/lift access, stairs and pacing, allergies, medical/pharmacy help) authored in Davy's `male` register with Show-to-Local cards.
- **Audio audition:** select Google Cloud voices for `th-TH` and `ms-MY` from the live voice list at build setup (§6.4). Audition Thai voices especially on the five tones, aspiration contrasts, final consonants, numbers, and `khrap`/`kha`; audition Malay voices on schwa, final `-k`/`-h`, and numbers. Do not assume the same voice tier exists for both languages.
- **Build-priority scripts** (both packs, at allocated depth): ordering (spice level, sold out, wait, quantities/classifiers, allergies); paying (numbers at speed, cash vs. card, card declined); directions and transport (Grab/taxi pickup, landmarks, stops); lodging and problems (lift access, room issues, late check-in); health, pharmacy, mobility, emergencies.
- **Phonology checks:** Thai — 5 tones and aspiration in `core`, tone marks and sight words in `script`, final-consonant neutralization in `linguist`; romanization RTGS; example ข้าว / `khao` / `/kʰâːw/ · falling tone`. Malay — schwa and final-vowel tendencies in `core`, Latin spelling-to-sound in `script`; verify IPA before `verified` (e.g. _terima kasih_ `/tə.ri.mə ka.sih/`).
- **Date-specific verification:** research and date-stamp holiday/observance effects on dining hours, crowds, and site access in Singapore, Kuala Lumpur, Chiang Mai, and Bangkok for mid-to-late February 2027, including the Lunar New Year tail and Ramadan start window if applicable.

## Appendix B: Approved amendments

Changes to the locked V1 contract, each approved explicitly by Davy.

| ID  | Date       | Section                             | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | 2026-12-30 | §5 `AudioManifestEntry`, §6.4, §8.4 | Add optional `synthesisConfig` (pipeline version, request encoding, sample rate, speaking rate, codec, bitrate, channels, loudness target, silence trim) and `synthesisHash = sha256(canonical JSON of synthesisConfig)`. The locked `textHash` formula is unchanged. A clip is stale if either hash mismatches.                                                                                                                                                                                                                 |
| A2  | 2026-12-30 | §7 local only                       | The installed app may make **same-origin** service-worker update checks when online and shows an "Update ready / Reload" banner; it never reloads mid-session. No third-party, API, analytics, or CDN requests.                                                                                                                                                                                                                                                                                                                  |
| A3  | 2026-12-30 | Implementation                      | `dimensionKey` format: sorted `dimension=option` pairs joined by `,` (e.g. `formality=polite,speakerGender=male`); `""` is the base. Stack: React 19 + plain CSS (logical properties), TypeScript 7.1 + Biome, Zod 4 schema as single source, GitHub Pages hosting.                                                                                                                                                                                                                                                              |
| A4  | 2026-12-31 | §5 `AudioManifestEntry`, §6.4, §8.4 | Audio may also come from openly licensed human recordings (CC0, CC BY, CC BY-SA; e.g. Wikimedia Commons / Lingua Libre), preferred over TTS for single words where available. Optional `source: "tts" \| "recording"` and `attribution` (author, license, licenseUrl, sourceUrl); recordings without attribution are a draft blocker. The UI labels recordings "Native speaker" and lists credits. Google Cloud TTS remains the only TTS provider.                                                                               |
| A5  | 2026-12-31 | §6.4, Appendix A audition           | **TTS provider: Microsoft Azure AI Speech** replaces Google Cloud TTS for both packs (single provider), after Davy's side-by-side audition. Credentials stay outside the repo (`~/.config/yan/azure-speech.env` or environment variables). Voices are chosen per pack in `audio.config.json`; the dry-run, US$5 stop, hashing, and labelling rules are unchanged. Davy publishes for personal use only for now; re-check Azure terms before wider distribution. Openly licensed recordings (A4) remain allowed but are not used. |
