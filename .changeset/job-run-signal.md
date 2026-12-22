---
'@abide/abide': minor
---

`Job.run(input, { signal })` — cancel one run without stopping the job. The run is aborted once every call joined to it has aborted its signal (a call given no signal, and a look, keep it going), and records nothing (54.17); the call whose signal aborted rejects with its reason (54.44, 54.45).
