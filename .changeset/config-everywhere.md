---
'@abide/abide': minor
---

`Config` and its defaults reach where the layout never runs. `abide check` writes the fields each `onConfig`'s defaults declare into `.abide/types/config.d.ts`, so plain `tsc` and an editor's TypeScript server on a `.ts` file read `config.get().RETRIES` as the `number` it is rather than `unknown` — include `.abide/types` in your tsconfig, as the scaffold now does (27.14, 27.15). And `abide run` scripts and tests under `@abide/abide/test` import every module of the app's that calls `onConfig` first, so they read the defaults the app runs with (38.222, 38.223).
