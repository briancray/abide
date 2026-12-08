---
"@abide/abide": minor
---

`abide native` notarizes and staples the `.app` before zipping its update where `ABIDE_NOTARY_PROFILE` names a `notarytool` keychain profile, signs with a secure timestamp wherever it signs with an identity, and `abide native --unsigned` writes the `.app` and its entitlements for a signer of your own, without an update
