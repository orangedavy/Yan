# Yán (言) — agent guide

Offline-first PWA that teaches the skeleton of a language from strict JSON packs.
Spec: `docs/PRD.md` (locked v1.2 + Appendix B amendments). Plan and slice status: `docs/plan.md`.

## Commands

- `npm run check` — typecheck + lint + tests + draft validator (also the pre-commit hook and CI)
- `npm run dev` · `npm run build` (`YAN_BASE=/Yan/` for a sub-path) · `npm run e2e` (Playwright: builds, previews, runs offline tests)
- `npm run typecheck` · `npm run lint` · `npm run format` · `npm test`
- `npm run validate:draft` / `npm run validate:verified` (`--verbose`, `--pack <dir>`, `--json`)
- `npm run audio -- voices|audition|build|qa` — build-time TTS (see docs/plan.md); always `build --dry-run` first; `qa` re-checks shipped clips
- `npm run schema:json` — regenerate `schema/*.schema.json` after editing `src/core/schema.ts`
- Tools run as TypeScript directly on Node ≥26 (`node file.ts`); use `.ts` import extensions and erasable syntax only (no enums/namespaces).

## Hard rules

- Shell code (`src/`) contains no target-language strings, script characters, pack ids, or language tags, and never branches on pack/language identity. Language behavior comes from pack data. The universality scan enforces this.
- Schema changes (`src/core/schema.ts`) need Davy's explicit approval and an entry in PRD Appendix B.
- No runtime network requests except same-origin service-worker updates. No CDN, analytics, or third-party fonts.
- No credentials in the repo or bundle. TTS runs only at build time: Azure AI Speech (Appendix B A5) reads `AZURE_SPEECH_KEY`/`AZURE_SPEECH_REGION` from the environment or `~/.config/yan/azure-speech.env`; Google (legacy) uses ADC.
- Audio synthesis: run `--dry-run` first; stop and ask Davy if the estimate exceeds US$5.
- Never invent frequency ranks, IPA sources, licensing terms, or cultural rules. Unverified content stays `status: "draft"`; another model's review is not verification.
- Never claim "80% comprehension"; coverage is "80% of routine transactions".
- Edits to existing tests or fixtures must be called out in the handoff report for Davy's review.

## Conventions

- Declare the slice first (schema + validator, audio build script, PWA shell, pack data, QA review) and end with a handoff report: files changed, validator tier + output, tests actually run, open flags, next smallest step.
- Packs, bundles, and native fonts shipped in a build are listed in `packs/build.json` (`YAN_PACKS_CONFIG=packs/build.fixtures.json` for the stub-pack build used by e2e); the shell gets them only via `virtual:yan-packs`.
- Shared logic used by both app and tools lives in `src/core/` (e.g. §5 variant fallback in `context.ts`).
- CSS uses logical properties (`margin-inline-start`, not `margin-left`); set `lang`/`dir` on pack text from pack data.
- Tap targets ≥ 44×44 px, WCAG 2.2 AA; status and meaning never conveyed by color alone.
