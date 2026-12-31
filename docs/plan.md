# Yán (言) — V1 build plan

Spec: [PRD.md](./PRD.md) (v1.2 + Appendix B). Agent rules: [AGENTS.md](../AGENTS.md).

## Slices

| #   | Slice                                 | Status  | Exit criteria                                                                                                                                                          |
| --- | ------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Scaffold                              | ✅ done | git, TS 7.1 + Biome, Vitest, pre-commit hook, CI                                                                                                                       |
| 1   | Schema + validator + stub fixture     | ✅ done | Zod schema → types + JSON Schema; draft/verified tiers (§8.1–8.8); RTL toneless fixture passes draft; tests green                                                      |
| 2   | PWA shell (against stub fixture only) | next    | Learn/Use/Search/Settings; context toggle; builders; Show-to-Local + wake lock; scratchpad; local state + export; SW precache + update banner; Playwright offline test |
| 3   | Audio build script                    | pending | live voice list, audition set, mandatory `--dry-run`, $5 stop, LINEAR16 → ffmpeg mono MP3, manifest + both hashes, licensing note                                      |
| 4   | Pack data                             | pending | Thai (80%) → Malay (20%) → trip bundle + Singapore appendix + Feb 2027 date research; `validate:draft` clean                                                           |
| 5   | Audio generation                      | pending | licensing re-check, audition, dry-run, approval, generate                                                                                                              |
| 6   | QA review                             | pending | §8 functional checklist on Android Chrome + macOS; GitHub Pages deploy; handoff report                                                                                 |

The shell is built before any real pack data, so language leakage into the shell is prevented by construction.

## Best practices (researched 2026-12-30)

**PWA / offline**

- Precache everything (shell, fonts, pack JSON, audio) with `vite-plugin-pwa` (Workbox); raise `maximumFileSizeToCacheInBytes` only if a single file exceeds 2 MiB. [vite-pwa FAQ](https://vite-pwa-org.netlify.app/guide/faq)
- Serve cached audio with range-request support for `<audio>` seeking; test offline seeking. [Workbox media](https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video)
- Prompt-to-update, never auto-reload mid-session. [Prompt for update](https://vite-pwa-org.netlify.app/guide/prompt-for-update)
- Call `navigator.storage.persist()`; keep progress in versioned IndexedDB (`idb-keyval`) with export/import. [MDN storage](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- Installability: HTTPS (GitHub Pages), manifest name/start_url/standalone, 192/512 + maskable icons. Lighthouse's PWA category is deprecated; check in DevTools and on device. [Install criteria](https://developer.chrome.com/blog/update-install-criteria)
- CSP: `default-src 'self'`, `connect-src 'self'`; no third-party origins.

**Speech and device APIs**

- `speechSynthesis`: read voices now and on `voiceschanged`; match `speechLang` exactly, then by primary subtag; only `localService` voices (offline); plain notice if none. Keep utterances short (long-utterance cutoffs are version/voice dependent). [MDN getVoices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices)
- Wake Lock: request only while Show-to-Local is visible, catch rejection silently, re-acquire on `visibilitychange`. [MDN Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)

**Fonts and accessibility**

- Self-host WOFF2: Noto Sans Thai, Noto Sans Arabic (fixture), Charis SIL (IPA); subset per pack while keeping shaping/mark features; `font-display: swap`; ship OFL notices.
- WCAG 2.2 AA; 44×44 px targets; rem units; reflow at 320 px; `prefers-reduced-motion`; `lang`/`dir` per pack text with `<bdi>` for mixed direction; logical CSS properties. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

**Audio pipeline**

- `@google-cloud/text-to-speech` (Node ≥22) with ADC; Service Usage Consumer role if a quota project is needed. [Auth](https://cloud.google.com/text-to-speech/docs/authentication)
- Docs list Thai: Standard, Neural2, Chirp 3: HD; Malay: Standard, WaveNet. Always query `listVoices` live. [Voices](https://cloud.google.com/text-to-speech/docs/list-voices-and-types)
- Billing counts characters including spaces and SSML tags (except `<mark>`); dry-run assumes no free tier remaining. [Pricing](https://cloud.google.com/text-to-speech/pricing)
- Request LINEAR16, transcode once with ffmpeg to mono MP3 24–32 kbps, loudnorm ≈ −16 LUFS starting point, careful silence trim. MP3 is the safest format for Android Chrome + macOS Safari.
- 5,000 bytes/request; bounded exponential backoff with jitter; low concurrency. [Quotas](https://cloud.google.com/text-to-speech/quotas)
- Licensing: Google says created audio may be used "in your applications or media"; redistribution beyond Davy's devices must be re-checked against the Service Specific Terms. [Terms](https://cloud.google.com/terms/service-terms)

**Process**

- Deterministic gates over advice: `npm run check` in pre-commit and CI.
- Fresh context per slice; reviewer pass diffing against PRD + this plan.
- A second model can flag IPA/culture issues, but only a named source or competent speaker makes content `verified`.

## Shell conventions (Slice 2)

- `packs/build.json` lists the packs, trip bundles, and native-script fonts a build ships; the Vite plugin (`tools/vite-packs.ts`) validates them at draft tier and fails the build on blockers. The shell reads only `virtual:yan-packs`, never a language name.
- Quick Repair bar and the Show-to-Local footer use the say-lines of the pack's `repair`-category scripts (fallback: all `repairIds`). No schema change.
- Bundled clips are fetched whole into blob URLs, so cached audio needs no range-request handling.
- Number drills without a `promptEntryId` read the digits with the device voice (labelled fallback).
- Lesson completion unlocks once every drill in the lesson has an explicit answer (right or wrong).

## Audio pipeline (Slice 3)

`npm run audio -- <command>` (`tools/audio-build/`):

- `voices --lang <tag>` — live Google voice list (free).
- `audition --lang <tag> --voice <a,b> --text-file <f> --yes` — local-only clips in `tools/audio-build/.cache/audition/` (git-ignored).
- `build --pack <dir> --dry-run` then `build --pack <dir>` — synthesises every entry, variant, and pregenerated combo; assigns `audioId`s; writes content-addressed MP3s (`<textHash16>-<synthHash8>.mp3`), manifest entries with both hashes, and removes stale clips. `--only <ids>` limits scope.

Per-pack settings live in `packs/<pack>/audio.config.json` (tooling config, not pack schema): voices (default + per-context rules), synthesis settings, pricing (rates + `checkedOn`), license (terms URLs, permitted use, `approvedBy`).

A real build refuses unless: a dry-run exists for exactly this text/voice/pricing; `pricing.checkedOn` is today; `license.approvedBy` is set; the estimate is ≤ US$5 (or `--approve-over-budget "<reason>"` after asking Davy). Estimates assume no free tier remains.

Licensing decision (2026-12-31): Davy approved bundling synthesized clips in the public PWA for personal study, based on the Cloud TTS docs statement that created audio may be used "in your applications or media" under the GCP Terms of Service; the Service Specific Terms have no TTS-specific section. Re-check before any wider distribution.

Live voices (2026-12-31): th-TH — 30 Chirp 3: HD (male and female), Neural2-C (female), Standard-A (female); ms-MY — Standard A–D, WaveNet A–D (A/C female, B/D male). A male Thai default needs a Chirp 3: HD voice. Smoke test passed for th-TH-Chirp3-HD-Achird, th-TH-Neural2-C, ms-MY-Wavenet-B (mono, 32 kbps, −16 to −18.5 LUFS, 60–105 ms lead-in).

## Pack data (Slice 4, draft)

- `packs/th` (Thai, RTGS, `speakerGender` male default / female): 181 entries, 23 lessons, 26 drills, 6 builders, 20 sourced culture rules. Every ครับ phrase has a female variant (ค่ะ statements/requests, คะ questions, ผม→ฉัน). Family phrases use คุณยาย in Davy's male register and do not flip.
- `packs/ms` (Malay, Rumi spelling, no context dimensions): 126 entries, 11 lessons, 13 drills, 3 builders, 19 sourced culture rules. IPA follows the Johor-Riau convention (final -a as ə, final -k as ʔ).
- `packs/bundles/sea-2027-02.json`: 80% Thai / 20% Malay with rationale, plus the Singapore hawker/kopitiam appendix (NEA tray return, kopi terms, chope, CNY dates).
- Everything is `status: "draft"`: AI-authored, then reviewed by a second model (20 corrections applied). Verification means Davy checking against the pack `sources` (RTGS, Tingsabadh & Abramson 1993, Royal Society dictionary, PRPM, Clynes & Deterding 2011).
- `pack.json` is the source of truth; the one-off authoring scripts are not in the repo.
- Builder pregenerated combos (72 Thai) are added in Slice 5 together with their clips, because a declared `audioId` without a clip is a draft blocker.
- `YAN_PACKS_CONFIG=packs/build.fixtures.json` builds the stub-pack app used by e2e tests; the default `packs/build.json` ships Thai + Malay.

## Audio generation (Slice 5)

- Voices: Thai th-TH-Chirp3-HD-Zephyr for every clip; Malay ms-MY-Standard-B. Thai was first Charon (male) + Aoede (female forms), replaced after Davy heard tone errors (see below).
- Generated: Thai 281 unique clips (295 declared incl. 72 builder combos), 2.3 MB; Malay 132 clips (140 declared incl. 14 combos), 0.8 MB. Estimated cost US$0.10 total (3,062 Chirp 3: HD + 1,397 Standard characters), likely inside the free tier; auditions about US$0.02.
- The first Thai run hit the Chirp 3 quota (200 requests/min) after 201 clips; atomic writes let the resumed run bill only the remaining 80. Quota errors now back off for up to about a minute.
- Clip quality gate (pipeline `yan-audio-2`, after Davy heard artifacts on 2026-12-31): Chirp 3: HD is generative and, on isolated short words, sometimes adds breaths, clicks, or extra syllables, or returns near-silence; the old single-pass loudnorm then amplified noise. Each take is now analysed (speech segments at −45 dB, WAV-header duration), edge fragments < 100 ms are dropped, takes with no speech, extra sounds around a one-syllable word, or an overlong span for the IPA syllable count are re-synthesised (≤ 4 calls per clip), and loudness uses one fixed gain measured on the speech (target −16 LUFS, peak cap −1.5 dBTP). Regeneration: Thai 289 calls for 281 clips (คะ needed 4 takes); Malay 132 calls for 132 clips. Thai median −17.8 LUFS, Malay −16.8.
- Tone screening (2026-12-31): Davy heard ห้า/ไม่ with wrong falling tones and เจ็ด as 'det'. A pitch-contour check (`acoustics.ts`: autocorrelation F0, octave-error folding, smoothing; falling must drop ≥ 3 st below its early peak, rising rise ≥ 3 st above its early trough, low must not rise) showed Charon realised one-syllable tones correctly in only ~33% of takes; a carrier phrase and trailing punctuation did not help. Screening all 30 Thai Chirp 3: HD voices: no male voice was reliable (best 5/9); Zephyr passed 21/28 takes and Davy confirmed it on every problem word, so Thai now uses Zephyr only. Thai Neural2-C/Standard-A are deterministic but female-only, effectively identical, and Davy flagged Neural2-C's คะ.
- `audio.config.json` `qa.checkTones` turns on the tone check for one-syllable words (from IPA tone marks); the build re-checks each finished MP3 with the same check, and `npm run audio -- qa --pack <dir>` re-checks shipped clips and prints a `--redo` list. A last take failing only the pitch check is kept and listed for listening (the tracker can be wrong). All 295 Thai and 140 Malay clips pass QA.
- Recordings by native speakers (amendment A4, approved 2026-12-31): Davy compared Lingua Libre recordings with Zephyr and preferred the recordings; IPA-driven SSML `<phoneme>` made Zephyr worse (ใกล้ with a trilled r, uneven lengths) and is not used. `audio.config.json` `recordings` maps entries to Commons files; the tool accepts only CC0 / CC BY / CC BY-SA / public domain (from Commons metadata), trims and levels them, and writes `source: "recording"` + `attribution`. The UI labels them "Native speaker" and lists credits in Settings. Thai: 21 entries (numbers 1–10, ไก่/ไข่/ตา, ข้าว, ผม/ฉัน/คุณ, มี, น้ำตาล, น้ำแข็ง). Malay stays on TTS (Davy is happy with it; many Commons "msa" files are not Malaysia-specific).
- Audio source policy for future packs: recordings by native speakers first for citation words and minimal pairs → TTS for the rest, with the automatic gate → human listening for verification. Research (2026-12-31): Lingua Libre/Commons is the best open source of word recordings (Thai 289 + 247, Malay 2,415 + 74 files); Forvo forbids offline bundling; Common Voice is sentence-level; Azure has deterministic Thai/Malay voices with documented IPA (declined for now); speech-recognition round-trips can flag clips but cannot verify tones.
- Google Translate's read-aloud voice is not a Cloud product; its endpoint is undocumented and not licensable for bundling.
- Malay Standard voices are deterministic and stable on short words; Thai Neural2/Standard are similar but female-only, so Thai male speech must use Chirp 3: HD and rely on the gate.
- Verified tier now blocks only on `draft-status` (Thai 223, Malay 126 items).

## Azure switch (Appendix B A5, 2026-12-31)

- Davy wanted one reliable provider. Azure Speech (S0, `westus2`; Neural US$15/1M, HD US$22/1M characters) now builds both packs; credentials in `~/.config/yan/azure-speech.env`. `audio.config.json` `provider` picks the backend.
- Thai: `th-TH-Pattara:DragonLatestNeural` (male, generative HD) reads everything except female forms, which use `th-TH-Premwadee:DragonLatestNeural` (context `speakerGender=female` and the female-only words ฉัน, ค่ะ, คะ, female-staff "yes"). Davy's ranking by ear: Pattara HD > Premwadee HD > Premwadee > Niwat > Nattapong MAI > Grant MAI > Krit MAI > Achara; Pattara HD stayed acceptable across 4 takes of 22 problem words. The automatic tone check disagreed with his ears (Pattara 20/35), so `qa.checkTones` is off; structural checks stay on.
- Malay: `ms-MY-OsmanNeural`, with `n.9` (sembilan, dropped by Osman) on `ms-MY-YasminNeural`. HD voices sounded conversational and fast; IPA-pinned Neural sounded rigid, so plain text is used. Malay stress is weak and not contrastive, so voices differ mainly in phrase intonation.
- Build: Thai 281 clips, Malay 132, no retakes needed; all pass QA. Estimated cost US$0.09. Native-speaker recordings (A4) are no longer used, to keep one consistent source.

## Open flags

- `gcloud` CLI installed (Homebrew `gcloud-cli`). Before Slice 3: `gcloud auth application-default login`, pick/create a project with billing, enable the Cloud Text-to-Speech API.
- `npm audit`: 4 moderate advisories in build-time `glob`/`minimatch` via `vite-plugin-pwa` → `workbox-build`; not shipped to the app. Fix requires a plugin release; re-check before release.
- Hosting: GitHub Pages at https://orangedavy.github.io/Yan/ (repo public, deploys on push to main). A public site counts as distribution beyond Davy's devices, so the TTS licensing check (§6.4) must pass before real audio is deployed.
- Audio: Zephyr still fails on some single words by ear (ไกล lost its l; ไม่/ไหม were breathy, so retaken). Davy has no native speaker to record the missing words. The gate catches extra sounds and silence but not mispronunciations (e.g. Davy heard เจ็ด as 'det'); those need listening. If a word stays wrong after retakes, use `--redo` or a per-entry voice override (`voices.byEntry`).
- Culture dates (2026-12-31): Makha Bucha 21 Feb 2027 + bank substitute 22 Feb (The Nation, reporting the Bank of Thailand list; BOT page itself not retrievable) and the holy-day alcohol ban with hotel/airport/licensed-venue exemptions (Bangkok Post); Malaysia CNY 6–7 Feb and provisional Ramadan start 8 Feb from the Prime Minister's Department 2027 list. Re-check the Thai items against an official notice if possible.
- Validator interpretations (confirmed by Davy 2026-12-31): date-sensitive culture rules = `calendar_observances` domain; `likelyReplyIds` empty on a step is a warning, but a script with no replies at all blocks at verified; fixtures always validate at draft tier.
