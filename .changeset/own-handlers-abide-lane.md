---
'@abide/abide': minor
---

A handler abide mounts under `/__abide` — the health check, the Mac app's login, the install script, releases, the snapshot, the principal, pairing and reports — is now in the `abide` lane rather than `handler` (RULEBOOK 37.19), so a `middleware` gate refusing signed-out callers but letting `lane === 'abide'` through no longer refuses them. Each decides itself who it answers (`onSnapshot`, `onRelease`). A gate that meant to close one of them reads its path in the `abide` lane.
