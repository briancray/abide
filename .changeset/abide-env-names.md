---
'@abide/abide': minor
---

Breaking: every setting abide reads begins `ABIDE_` (27.18), save `PORT`, `NODE_ENV`, `DEBUG`, the color settings and `OTEL_…`, which are others' names.

Migration: rename `APP_URL` to `ABIDE_URL`, `APP_ORIGINS` to `ABIDE_ORIGINS`, `APP_LOGIN_URL` to `ABIDE_LOGIN_URL`, `APP_TLS_CERT` and `APP_TLS_KEY` to `ABIDE_TLS_CERT` and `ABIDE_TLS_KEY`, `APP_DATA_DIR` to `ABIDE_DATA_DIR`, `APP_LIBRARY_DIR` to `ABIDE_LIBRARY_DIR`, `APP_NAME` to `ABIDE_APP_NAME`, `APP_VERSION` to `ABIDE_APP_VERSION`, `APP_RELEASE_KEY` to `ABIDE_UPDATE_PUBLIC_KEY`, and `ABIDE_WEB_SEAL` to `ABIDE_TOKEN`, in the environment, in `onConfig`'s defaults and wherever `config` is read. An app that sets a former name alone does not start, and says the new one; one that sets both reads the new one, so a deployment can be given it first.
