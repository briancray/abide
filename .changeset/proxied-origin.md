---
'@abide/abide': patch
---

An app behind a proxy that takes https off names its own origin as https. List the address the browser uses, `APP_ORIGINS=https://nas.local`, and a request the proxy hands over as `http://nas.local` is read as that one, so a Linux build's bridge pairing link names a site the bridge opens (RULEBOOK 36.27). No forwarded header is read.
