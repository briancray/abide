---
'@abide/abide': minor
---

`APP_URL` turns on in the Mac build only what its web build offers. The health account carries `releases`, whether the web build keeps a release of the native app (25.8), beside `login` (25.7). The Mac build reads it as it launches and each time it would check `APP_URL` for updates (38.330): the Log In item stands only where the account answers `login` true (38.294), and the update check, with its Check for Updates… item, runs against `/__abide/releases` only where it answers `releases` true (38.292). An account that cannot be read keeps the last answer, so the menu does not flap offline; before any is read, both count as offered. The launcher's Connect form still offers `APP_URL`. An app with its own sign-in and its own update feed can now set `APP_URL` for its relay without getting a Log In item that does nothing or an update check against a feed it does not use.
