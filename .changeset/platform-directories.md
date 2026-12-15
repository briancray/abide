---
'@abide/abide': minor
---

Platform directories. The root's `src/macos/` and `src/web/` each hold what one platform's build alone carries: a file under one answers at its path below it, in that build alone, and everything outside both is in every build (RULEBOOK 23.34–23.36). Each platform can have its own page at an address, but a page outside both and one inside cannot share one (19.1). `src/visionos/` holds the visionOS app's packaging under its `lib` and nothing else, and `src/windows/` and `src/linux/` are reserved (23.41).

- An import of a file under a platform directory from a file outside it is a build error and an `abide check` finding, naming both files (23.38), save that `src/macos/` may import an rpc file of `src/web/` (23.39).
- A `.swift` file is imported only from a module under `src/macos/` (23.40).
- A `layout.abide` or `error.abide` under a platform directory stands inside the one at the same route outside both (35.25), and its hooks run after the shared file's (37.7). Only the outermost layout at `/` writes `<html>`.
- Each build is written to a directory of its own in the output (38.269): `.abide/web/` and `.abide/macos/`, each with its compilation, manifest, client bundle and public files. A tool that read `.abide/client` or `.abide/compilation.json` reads them under `.abide/web/`.
- `createApp({ build })` boots either build, and with none the Mac build where `src/macos/` holds a file (42.23).

Migration: `src/native/` becomes `src/macos/`. `launcher.abide` and `menubar.abide` move to `src/macos/`; the bundle files — `Info.plist`, `entitlements.plist`, `Contents/`, `Package.swift` and `Sources/` — move to `src/macos/lib/` (38.264). A `native` directory left in the root, or a bundle file directly in `src/macos/`, is a build error naming where it goes (38.265). A `.swift` import changes path with it (`./native/Sources/…` becomes `./macos/lib/Sources/…`), and the module importing it moves under `src/macos/`.
