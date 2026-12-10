---
"@abide/abide": patch
---

under `mount`, a `.abide`'s `<script module>` is evaluated once: what a test imports from the file is the binding the mounted component reads, so a test calling an exported opener reaches the component (RULEBOOK 34.33)
