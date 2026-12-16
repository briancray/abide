---
'@abide/abide': patch
---

Under `bun test`, a test that times out waiting on a cold build no longer fails every test after it (RULEBOOK 42.25). The preload starts every build the app has before the first test, so no test's timeout kills one, and a build that failed is built again for the next test that asks rather than kept.
