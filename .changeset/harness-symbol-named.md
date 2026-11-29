---
"@abide/harness": patch
---

`@abide/harness/preload` throws, naming the symbol, where happy-dom no longer keeps a `Blob`'s bytes where the preload reads them, rather than bridging every DOM file to the wire as no bytes (RULEBOOK 43.37).
