---
'@abide/abide': patch
---

A `GET` or `DELETE` whose args schema is a union (a zod `z.union` of objects, a JSON Schema `anyOf`) now has its query text coerced by its arms: numbers read as numbers and a nested record from its JSON text, where before every member arrived as text and the call was refused 422.
