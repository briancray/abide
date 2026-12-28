---
'@abide/abide': patch
---

`abide build --macos` writes the `.app` from nothing, as the Linux and Windows builds already do (RULEBOOK 38.78). A rebuilt app used to keep the modification date of its first build, which its update and every installed copy carried too, which is the likely reason the Dock could go on showing an older version's icon. A library, resource or provisioning profile the app no longer has is no longer left in the bundle either.
