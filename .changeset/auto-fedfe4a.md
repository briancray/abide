---
"@abide/abide": patch
---

the source hash walks with placement's skipped — it never enters node_modules, a dot directory or what a toolchain wrote, rather than globbing them and filtering after ([`fedfe4a`](https://github.com/briancray/abide/commit/fedfe4a8d30699dc84e9daaa2eadb97c74d3cbcf))
