---
'@abide/abide': patch
---

`abide check` now checks a `.ts` file under `src/web/` or `src/macos/` only in that file's own build (38.328). Before this, each build's pass checked every `.ts` file in the app. So a `url('/people/[login]')` in a `src/web/` rpc file was checked against the Mac build's routes, and a test under `src/macos/` mounting a component beside it lost the component's prop types.
