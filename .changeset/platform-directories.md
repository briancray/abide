---
'@abide/abide': minor
---

Platform directories: `src/macos/` replaces `src/native/` as the Mac app's own tree, beside `src/web/`; `src/visionos/` holds a visionOS app's packaging, and `src/windows/` and `src/linux/` are reserved. The Mac build is named `macos` everywhere: `--macos` replaces `--native`, `build()` answers `'macos'`, `.env.macos` replaces `.env.native`, and the output is `dist/macos/` and `.abide/macos/`. Swift is imported only from a module under `src/macos/`.

Migration: move `src/native/` to `src/macos/` (its bundle files to `src/macos/lib/`), rename `.env.native` to `.env.macos`, `--native` to `--macos`, and compare `build()` against `'macos'`.
