# Yán (言)

An offline-first Progressive Web App that teaches the _skeleton_ of a language — sounds, script, core patterns, high-frequency chunks, routine transactions, and likely replies — from strict JSON language packs. Switching language means swapping a pack, with no shell-code changes.

Coverage goal: **80% of routine transactions** (not 80% comprehension).

## Status

Early V1. The offline PWA shell, schema, tiered validator, audio pipeline, and draft Thai and Malay packs exist; bundled audio and verification are next. Live at https://orangedavy.github.io/Yan/. See [docs/plan.md](docs/plan.md).

## Development

Requires Node ≥ 26 (tools run TypeScript directly).

```sh
npm install
npm run check            # typecheck + lint + tests + draft-tier validator
npm run validate:draft   # or validate:verified; add --verbose for details
npm run dev              # local app
npm run e2e              # Playwright, including an offline reload test
```

- Spec: [docs/PRD.md](docs/PRD.md)
- Contributor and agent rules: [AGENTS.md](AGENTS.md)
