---
"@abide/abide": minor
---

`abide native` merges `src/native/Info.plist` and `src/native/entitlements.plist` over its own, signs with the hardened runtime (keeping the JIT, any team's libraries and the camera, microphone and location), and embeds the provisioning profile `ABIDE_PROVISIONING_PROFILE` names, refusing one whose application identifier does not take the bundle's
