---
"@abide/abide": minor
---

**BREAKING:** a `job` takes its work ahead of its options, and hands it `{ signal, progress }` beside its input: `job({ every, run: (input, progress) => … })` is `job((input, { signal, progress }) => …, { every })`, and `JobOptions` takes no type argument (54.19, 54.42). `abide upgrade` rewrites both (38.243)
