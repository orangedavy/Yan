# Yán (言)

An offline-first Progressive Web App that teaches the _skeleton_ of a language — sounds, script, core patterns, high-frequency chunks, routine transactions, and likely replies — from strict JSON language packs. Switching language means swapping a pack, with no shell-code changes.

Coverage goal: **80% of routine transactions** (not 80% comprehension).

## Status

Early V1. Schema, tiered validator, and an RTL stub fixture pack exist; the app shell, audio pipeline, and real packs are next. See [docs/plan.md](docs/plan.md).

## Development

Requires Node ≥ 26 (tools run TypeScript directly).

```sh
npm install
npm run check            # typecheck + lint + tests + draft-tier validator
npm run validate:draft   # or validate:verified; add --verbose for details
```

- Spec: [docs/PRD.md](docs/PRD.md)
- Contributor and agent rules: [AGENTS.md](AGENTS.md)
