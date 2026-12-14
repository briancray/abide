---
'@abide/abide': minor
---

The root's `src/native/` and `src/web/` are build directories (RULEBOOK 23.34–23.37): a file under one answers at its path below it, in that build alone, and everything outside both is in every build. `abide native`, `abide build --native` and `abide dev --native` make the native build; `abide build`, `abide compile`, `abide start` and `abide dev` the web one (38.268, 38.269); `abide check` checks both where both have files (38.267); `createApp({ build })` boots either (42.23).

Migration: the native app's bundle files move into `src/native/lib/` — `Info.plist`, `entitlements.plist`, `Contents/`, `Package.swift` and `Sources/` (38.265). One left directly in `src/native/` is a build error naming where it goes (38.266). An import of a `.swift` file changes path with it: `./native/Sources/…` becomes `./native/lib/Sources/…`. `src/native/launcher.abide` and `src/native/menubar.abide` stay where they are.

Each build is written to a directory of its own in the output (38.270): `.abide/web/` and `.abide/native/`, each with its compilation, manifest, client bundle and public files. A tool that read `.abide/client` or `.abide/compilation.json` reads them under `.abide/web/`.
