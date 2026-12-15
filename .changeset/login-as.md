---
'@abide/abide': minor
'@abide/harness': minor
---

`loginAs(web, principal)` from `@abide/abide/test` (and `@abide/harness/abide`): while held, a login (`principal.at().login()`, the `login` command, the Log In item) is answered by that app as signed in with that principal, opening no browser. Under the test preload a kept seal lives in memory and the keychain is never touched, and a login with no `loginAs` held is refused (38.334).
