---
'@abide/abide': patch
---

Fixes found migrating health and restoration:

- Both builds of an app boot in one process. Under `bun test` the preload boots the Mac build, and a test's `createApp({ build: 'web' })` answered with the Mac build's tables: a page, handler or middleware under `src/web/` was missing. Each build's tables are now served from their own directory, so the web build answers its own (42.24).
- A hook filed by a file under `src/macos/` or `src/web/` is read only by that build (37.32). Before this, the Mac build's middleware also ran over the web build's requests in the same process.
- The stand-in the Mac build holds for an rpc file under `src/web/` (23.39) is now a separate module from the file itself. Before this, the web build booted after it answered the file with the Mac build's relay.
