---
"@abide/abide": patch
---

abide's own /__abide handlers share one gate and one options record — allowedBy for onSnapshot/onRelease, one UNLISTED, one bearer parse, login redirects through response.redirect, loopback from its leaf; release keeps run one at a time so the feed never names a removed zip (38.293) ([`89c1f0c`](https://github.com/briancray/abide/commit/89c1f0ce9e35a28f9297af15fe3191ee6b53eaff))
