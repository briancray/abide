---
'@abide/abide': minor
---

An `onHealth` report that returns a refusal (`refuse(503, …)`) is now what `/__abide/health` answers, at its status, so a load balancer's check can read the app as down. Before, the refusal was merged into the account as a record and a later report's own `status` field turned it back into a 200.
