---
"@abide/abide": patch
---

a request's entries are released as it ends, and one a ttl evicts lets go of the value it adopted, so a refresh runs nothing for a request already answered (11.32, 12.14, 12.17, 12.21) ([`751fc3c`](https://github.com/briancray/abide/commit/751fc3cce87d74516a57a1aef04591f5f52cde0a))
