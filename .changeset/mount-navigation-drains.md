---
"@abide/abide": minor
---

BREAKING (test harness): a navigation under `mount` (`@abide/harness/abide`, `@abide/abide/test`) leaves its effects to the end of the turn, as the client router does, rather than flushing as it arrives — so a read the browser makes before the drain fails under `mount` too. A test that reads the page right after a click that navigates now calls `flushSync()` first, as it already does after any other click (38.235)
