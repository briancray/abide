---
'@abide/abide': minor
---

`APP_URL` is the app's public URL in both builds. In the native build it no longer sets the origin or the mount the app is served at, which stay its loopback address (36.25), so a native app can carry the address of its web build in `APP_URL`. A bare `--url` reads `APP_URL` as the app configures it, its `onConfig` defaults included (38.282). The launcher's connect form offers `APP_URL` where nothing was connected to before (38.288), and its start form no longer asks for an `onConfig` default named `APP_…` unless a schema declares it (38.289).

Migration: a native app that set `APP_URL` to serve itself below a path should drop it; one that kept its web build's address in a setting of its own (such as `PUBLISH_TO`) can move it to `APP_URL`.
