---
"@abide/abide": minor
---

abide runs on TypeScript 7.1 (`^7.1.2`), whose stable entry points replace `typescript/unstable/*` — a fresh install resolving 7.1 no longer fails to load the compiler. `abide check` is about a quarter faster on it, `abide lsp` completes the names in scope at an identifier (38.345), the shadows reach the checker as one filesystem layer per snapshot, and a deleted `.abide` stops answering for the imports of it in a kept checker (38.4).
