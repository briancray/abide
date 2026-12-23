---
'@abide/abide': patch
---

A cookie's `secure` defaults on for a request served over https in any mode, and off in the native build, whose window is served over http on loopback. A web build in production still defaults it on, so an app behind a proxy that ends TLS keeps it (RULEBOOK 22.3).
