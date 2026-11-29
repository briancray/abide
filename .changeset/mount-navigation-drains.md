---
"@abide/abide": patch
---

a navigation under `mount` leaves its effects to the end of the turn, as the client router does, so a read the browser makes before the drain fails under `mount` too — a test reading the page right after a navigating click calls `flushSync()`, as after any other click (38.235)
