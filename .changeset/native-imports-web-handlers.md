---
'@abide/abide': minor
---

A file under `src/native/` may import an rpc file under `src/web/`, and calling it calls the web
build at `APP_URL`. From the native build's server the call goes there directly; from a page in the
native window it goes to the native app's own server, which sends it on with the login kept for that
app and hands back the answer, refusal, stream or upload as the web build answered it. The native build
carries none of the web file's code (RULEBOOK 23.39, 16.137, 16.138). The other way round, an rpc file
of `src/native/` imported into `src/web/` refuses every call (16.139). Shared files still may not
import either. A hand-written native handler that only forwarded to the web build can go: import the
web handler where it was called.
