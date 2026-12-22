---
'@abide/abide': minor
---

A shared file may import an rpc file under `src/web/`: the web build holds the file, and the Mac build a stand-in calling the website at `APP_URL` (23.39). The web build importing an rpc file under `src/macos/` is now a build error (23.38) rather than a stand-in refusing each call with 501; that clause is gone and 16.140-16.142 are now 16.139-16.141.
