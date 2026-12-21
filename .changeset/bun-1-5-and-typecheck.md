---
"@abide/abide": minor
---

abide needs Bun 1.5 (`engines.bun` is `>=1.5.0`), and refuses to start on an older bun (38.123) — run `bun upgrade` before upgrading abide.

Stock TypeScript types `.abide` files: `@abide/abide` is TypeScript's content mapper for `.abide` (38.346), named in an app's `tsconfig.json` as `"contentMappers": [{ "package": "@abide/abide" }]`. With it, `bun check --no-script --runExternalCode` (a scaffolded app's `bun run typecheck`, 38.348), `tsc --runExternalCode`, and an editor's TypeScript 7 language server type every `.abide` and the `.ts` that imports one. A checker run without `--runExternalCode` refuses that tsconfig (TS18068), and `abide check` runs no mapper (38.347). An existing app adds the tsconfig entry and the script itself.
