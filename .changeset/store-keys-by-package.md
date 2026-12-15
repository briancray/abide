---
'@abide/abide': minor
---

`store.web`, `store.indexedDB`, `store.cookies`, `store.database` and `store.redis` now keep a value under the `name` in the app's `package.json`, followed by its key (`health:visitKey`), whatever `APP_NAME` says (8.29). Before this, the prefix was `APP_NAME`. That is a display name: a Mac build can set one that the web build does not, and an app can rename itself. Either change left every saved value behind under the old prefix. The package name is also what names the data folder. A served document now carries it as `<meta name="abide-package">`, so a browser's stores use the same key a server's do.

Nothing kept under the old key is lost. Before a store reads under its new key, it moves anything kept under `APP_NAME` followed by its key there, as long as the new key holds nothing yet: the value, and for `store.database`, `store.redis` and `store.indexedDB` the ledger log beside it (8.44). An app that never set `APP_NAME` is unaffected: its two keys are the same.

Migration: none. An app that read a store's keys directly, outside a `store`, reads them under the package name now.
