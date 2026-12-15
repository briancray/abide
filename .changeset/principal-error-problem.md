---
'@abide/abide': minor
---

`principal.error` and `principal.at().error` now hold the refusal as Problem Details (`{ type, title, status, detail, data? }`, the form a refusal crosses a wire as, 15.21) and read as a value. They held a `Failed`, which a reactive treats as its own refusal (15.5), so reading either member threw the error it was meant to show. `Problem` is exported from `@abide/abide` (26.3, 26.23).
