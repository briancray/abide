---
"@abide/abide": patch
---

abide check types every build with one checker; a snapshot reads its files at once and writes them at once, and leaves out a file gone between listing and reading instead of ending there (38.300); a test process hashes an app's sources once for both builds ([`1d3dc8a`](https://github.com/briancray/abide/commit/1d3dc8a3f0bbddd662c0464fb82a44d1d5b8c26b))
