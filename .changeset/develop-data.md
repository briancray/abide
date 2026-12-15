---
'@abide/abide': minor
---

`abide dev`'s native window gains a **Develop** menu, last before Window: **Clear Data**, **Pull from Installed App**, **Pull from Production** (where `APP_URL` is set and the app's builds answer alike) and **Show Data Folder** (38.301). Each works on the data folder the ` Dev` app keeps (38.276), stopping the app, replacing the folder and starting the app again, and keeps what the folder held as its one backup at `<folder>.backup` (38.296). The same work from a terminal is `abide data clear` and `abide data pull [--from [<origin>]]` (38.295, 38.299). Neither ever touches a folder the installed app keeps too.

`GET /__abide/snapshot` answers the app's data folder as a form — every file by its path, each SQLite database copied whole with `VACUUM INTO` while the app serves — with an `abide-build` header, and answers 404 until an `onSnapshot((caller) => boolean)` the app files lets the caller have it (38.297). A pull refuses another build's snapshot (38.300), and sends the login `login` kept for the server (38.287).

Migration: an app whose production data a developer should pull files `onSnapshot` naming who may, e.g. `onSnapshot((caller) => caller.role === 'admin')`.
