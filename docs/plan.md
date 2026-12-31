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

## Open flags

- `gcloud` CLI installed (Homebrew `gcloud-cli`). Before Slice 3: `gcloud auth application-default login`, pick/create a project with billing, enable the Cloud Text-to-Speech API.
- `npm audit`: 4 moderate advisories in build-time `glob`/`minimatch` via `vite-plugin-pwa` → `workbox-build`; not shipped to the app. Fix requires a plugin release; re-check before release.
- Hosting: GitHub Pages at https://orangedavy.github.io/Yan/ (repo public, deploys on push to main). A public site counts as distribution beyond Davy's devices, so the TTS licensing check (§6.4) must pass before real audio is deployed.
- Audio: single-pass `loudnorm` on very short clips lands within ~2.5 LU of target; switch to two-pass if levels vary audibly. Pronunciation quality needs Davy's ears in the audition step.
- Validator interpretations (confirmed by Davy 2026-12-31): date-sensitive culture rules = `calendar_observances` domain; `likelyReplyIds` empty on a step is a warning, but a script with no replies at all blocks at verified; fixtures always validate at draft tier.
