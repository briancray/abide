---
"@abide/abide": patch
---

A blank query or form field for a `Date` in a union of more than `Date | null` — `'now' | Date | null`, `Date | number`, a nested union — now reads as `null` or absent, the way it already did for `Date | null`, rather than staying `''` and being refused. Text coercion and the `Date` pass read a union's arms by the same rule (RULEBOOK 19.30, 19.32).
