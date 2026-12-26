---
'@abide/abide': minor
---

abide speaks the current standards on the wire.

- Device login is RFC 8628's, so any OAuth device client can log in: a form in, `device_code`, `access_token` and `error` out. A build from before this still logs in with the JSON it sends (26.51); a new `abide login` needs an app on this release (26.30, 26.43).
- A 401 carries `www-authenticate`, and `Bearer` is matched in any case (21.26, 26.28).
- **Breaking on the wire:** a refusal's Problem Details `type` is an absolute URI, `tag:abide.dev,2026:<name>`, rather than the bare name (15.21). `principal.error.type` and anything outside abide reading `type` compares against that. A client built before this reads such a refusal's name as the whole URI until it updates.
- A value's `PATCH` takes RFC 6902's `application/json-patch+json`, its args in the URL, and lands whole or not at all: one failing operation used to leave the ones before it applied (16.115).
- `/__abide/mcp` answers MCP 2026-07-28 with no handshake, beside 2025-11-25 and 2025-06-18 (20.25, 20.26), and a read tool called with long arguments no longer loses them.
- `/__abide/openapi.json` is OpenAPI 3.2: a stream is published by its chunk, a file upload as a form, and a read with args as a `query` operation too (20.28).
- A `QUERY` says what its body is, or is refused (16.145), is named in `allow`, and is admitted by a `crossOrigin` handler's preflight.
