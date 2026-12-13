---
'@abide/abide': patch
---

A `Data` parameter now crosses into Swift as its bytes rather than as base64 inside the JSON arguments: 1 MB takes 0.18 ms where it took 1.47. A large `Codable` answer is read without a reviver where it holds no `null`: 10,000 rows take 10.2 ms where they took 13.5.
