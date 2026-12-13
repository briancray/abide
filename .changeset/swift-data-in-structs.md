---
'@abide/abide': minor
---

A `Data` field in a `Codable` struct, and `Data` in an array, a dictionary or an optional anywhere, now crosses a `.swift` import as a `Uint8Array` (base64 in the JSON). A function the bridge still refuses over a struct names the field that does not cross (38.246, 38.249).
