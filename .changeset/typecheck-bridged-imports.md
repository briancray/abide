---
'@abide/abide': patch
---

`bun run typecheck`, and any TypeScript 7 run with `--runExternalCode`, types an import of a `.swift` or `.rs` file by what the last native build wrote, as `abide check` does. It reported each as a module not found before. It builds nothing itself, so run `abide check` first on a fresh checkout (RULEBOOK 38.350, 38.351).
