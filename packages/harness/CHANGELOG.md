# @abide/harness

## 0.10.1

### Patch Changes

- 5b961e9: drop a flag nothing passes and machinery a single caller kept ([`dfeccd5`](https://github.com/briancray/abide/commit/dfeccd5ef60aa4cb20a374390e9ee7130ca840e5))
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
- Updated dependencies [5b961e9]
  - @abide/abide@0.172.0

## 0.10.0

### Minor Changes

- 52a0c3d: `loginAs(web, principal)` from `@abide/abide/test` (and `@abide/harness/abide`): while held, a login (`principal.at().login()`, the `login` command, the Log In item) is answered by that app as signed in with that principal, opening no browser. Under the test preload a kept seal lives in memory and the keychain is never touched, and a login with no `loginAs` held is refused (38.334).

### Patch Changes

- Updated dependencies [98b27ac]
- Updated dependencies [c6ab578]
- Updated dependencies [ad4aac6]
- Updated dependencies [169af5d]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [83cfe52]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [83cfe52]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [c82423e]
- Updated dependencies [d263971]
- Updated dependencies [c6ab578]
- Updated dependencies [ce7169e]
- Updated dependencies [79205b9]
- Updated dependencies [d4061d9]
- Updated dependencies [c254bc3]
- Updated dependencies [8010495]
- Updated dependencies [066325c]
- Updated dependencies [ec930f2]
- Updated dependencies [f032c26]
- Updated dependencies [a7f3ea6]
- Updated dependencies [eb40638]
- Updated dependencies [6fed894]
- Updated dependencies [782067f]
- Updated dependencies [38fca25]
- Updated dependencies [07fe0d8]
- Updated dependencies [bcb6113]
- Updated dependencies [453915d]
- Updated dependencies [52a0c3d]
- Updated dependencies [774dc4c]
- Updated dependencies [8bb5077]
- Updated dependencies [b209939]
- Updated dependencies [8aeebff]
- Updated dependencies [aa68ab1]
- Updated dependencies [39c4429]
- Updated dependencies [727080b]
- Updated dependencies [7d1db27]
- Updated dependencies [916af2a]
- Updated dependencies [4e5bf6e]
- Updated dependencies [e55b876]
- Updated dependencies [3124748]
- Updated dependencies [9400eee]
- Updated dependencies [e514415]
- Updated dependencies [f078bc0]
- Updated dependencies [5ac6d47]
- Updated dependencies [5228e70]
  - @abide/abide@0.170.0

## 0.9.0

### Minor Changes

- 45105cf: `stalls` from `@abide/harness/server` runs a call once and reports where the event loop stood still: the longest stretch, every stretch of a frame or more with the `performance.measure` spans it fell in, and each span's duration by name. ABIDE.md points a slow server at it.

### Patch Changes

- Updated dependencies [bfa5afa]
- Updated dependencies [45105cf]
- Updated dependencies [8cdfd49]
  - @abide/abide@0.165.1

## 0.8.6

### Patch Changes

- 8e5dab2: the preload's DOM names the platform the process runs on, so mod binds one key in both halves (43.53) ([`0e02bfa`](https://github.com/briancray/abide/commit/0e02bfa74947f8f127e23885f9bedfdf0b14c67d))
- Updated dependencies [510a0d6]
- Updated dependencies [e63d42d]
- Updated dependencies [9796f8f]
  - @abide/abide@0.165.0

## 0.8.5

### Patch Changes

- 004d3db: one tail of a child's stderr, a tool call opened where it is made, and comments that say what the code does ([`af8d3eb`](https://github.com/briancray/abide/commit/af8d3ebc30d2d82006e7cb934f4aed1dde6b273f))
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
- Updated dependencies [004d3db]
  - @abide/abide@0.163.1

## 0.8.4

### Patch Changes

- eed0cbc: an object a call takes or returns in place is spelled out under its Syntax too (40.33) ([`799c15c`](https://github.com/briancray/abide/commit/799c15ccbf2f5e4c0bafe6c7f04bfcacab33e06a))
- eed0cbc: every member of an option table has a description, and a gate that keeps it so (40.33) ([`7c3eb79`](https://github.com/briancray/abide/commit/7c3eb79e1a3c7560b4c7e8f16529432f43808455))
- eed0cbc: what a call returns is spelled out under its Syntax, as its options are (40.33) ([`9d95ae2`](https://github.com/briancray/abide/commit/9d95ae2c6c74bc68c82036993c33d12e956fff06))
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [c8359d4]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [eed0cbc]
- Updated dependencies [d10d239]
- Updated dependencies [63444e6]
- Updated dependencies [a192710]
- Updated dependencies [2487b9d]
- Updated dependencies [6ef823f]
- Updated dependencies [777f226]
- Updated dependencies [60a61d6]
- Updated dependencies [818edda]
- Updated dependencies [d64cc80]
- Updated dependencies [fdd6aa7]
  - @abide/abide@0.163.0

## 0.8.3

### Patch Changes

- 9c1bcdc: a published record that cannot be zeroed leaves no case armed (43.51) ([`16cdc4e`](https://github.com/briancray/abide/commit/16cdc4eb184fe75e89060a0089d74656c0da8d61))
- 9c1bcdc: a refused case, a rejected ticks body and a fragment's own members are counted as they are (43.3, 43.50, 43.51) ([`2c9167e`](https://github.com/briancray/abide/commit/2c9167eb5f5f486e09732cf9c5530a4fdd4f64ba))
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
- Updated dependencies [9c1bcdc]
  - @abide/abide@0.157.0

## 0.8.2

### Patch Changes

- c7047f8: setInterval stays bun's, so an interval is ended by its clear alone (43.52) ([`47dbfef`](https://github.com/briancray/abide/commit/47dbfef6e1e1919f770c75439803fc1b036cbb70))
- Updated dependencies [c7047f8]
  - @abide/abide@0.156.1

## 0.8.1

### Patch Changes

- 7d3b907: `@abide/harness/preload` leaves bun's own `setTimeout` and `clearTimeout` the globals, so a 0 ms timeout runs in the async context it was set in, rather than in that of whichever pending one was set first (RULEBOOK 43.52)
- Updated dependencies [c169a9d]
- Updated dependencies [8574afa]
- Updated dependencies [069742e]
  - @abide/abide@0.154.0

## 0.8.0

### Minor Changes

- c6eea87: `measure` from `@abide/harness/measure` and `@abide/harness/abide` counts an async body until it settles: a body answering a thenable keeps the case armed across its awaits and `measure` answers a promise of the record, while a synchronous body still answers the record itself. Every counted call in that window lands in the record, and a second `measure` or a `time` before it settles throws (RULEBOOK 43.50, 43.51).
  
  Under `bun test` with `@abide/abide/test` preloaded, `media` holds its query per test: the preload drops every held query and its `change` listener between tests, so a `matchMedia` fake a later test installs is asked (RULEBOOK 38.238).

### Patch Changes

- d629afe: one symbolNamed, so a Blob's bytes symbol gone missing throws ([`4384e79`](https://github.com/briancray/abide/commit/4384e7953320001e7bbe7e03a5905e66feb39f3a))
- 3e5ef50: `@abide/harness/preload` throws, naming the symbol, where happy-dom no longer keeps a `Blob`'s bytes where the preload reads them, rather than bridging every DOM file to the wire as no bytes (RULEBOOK 43.37).
- Updated dependencies [04520ad]
- Updated dependencies [c6eea87]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [d629afe]
- Updated dependencies [88afd89]
- Updated dependencies [79516ac]
- Updated dependencies [f040cbf]
- Updated dependencies [7ec4e42]
- Updated dependencies [ef12ba6]
- Updated dependencies [70b645c]
- Updated dependencies [fd401b0]
- Updated dependencies [19d7e65]
- Updated dependencies [eb8e80c]
- Updated dependencies [5a85883]
- Updated dependencies [ca2e855]
- Updated dependencies [16b3dd1]
- Updated dependencies [9b52210]
- Updated dependencies [daeaaaa]
- Updated dependencies [5be23a2]
- Updated dependencies [90a4dd5]
- Updated dependencies [7671301]
- Updated dependencies [0eb8860]
  - @abide/abide@0.152.0

## 0.7.2

### Patch Changes

- installLeadingNewline as bun fmt writes it ([`1490721`](https://github.com/briancray/abide/commit/14907211184910f5a1575474ee5acb9b192a1de5))
- the harness's parser node type takes undefined (59.2), and the settling sheet's handle wraps inside the column ([`460d3f5`](https://github.com/briancray/abide/commit/460d3f5c7b177ae595f382bafcbff8ba9ea6f444))
- c59e5c7: The DOM preload empties a file input on its form's `reset()`, as a browser does — happy-dom kept the files picked, so a form starting over after its call left the file standing under `bun test` (43.48).
- 2be27f3: the DOM preload drops the newline after a `<textarea>`, `<pre>` or `<listing>` start tag as the HTML parser does, so a textarea abide wrote empty reads `''` — 43.49
- 4f1bd4d: The DOM preload gives `<option>` its `defaultSelected`, and a `<select>` built from markup — parsed, or cloned out of a `<template>` — lands on the option its `selected` attribute marks, so a `form` over a select reads its baseline as a browser does (43.47).
- Updated dependencies [bfb0b4f]
- Updated dependencies [90bbeec]
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies [fb32791]
- Updated dependencies [240c0ed]
- Updated dependencies [425d699]
- Updated dependencies [1a00262]
- Updated dependencies [fb92896]
- Updated dependencies [34330c7]
- Updated dependencies [78331e2]
- Updated dependencies [82c0967]
- Updated dependencies [fbc98e7]
- Updated dependencies [e0d56ec]
- Updated dependencies [999dbd4]
- Updated dependencies [90bb2bc]
- Updated dependencies [e279505]
- Updated dependencies [01454d8]
- Updated dependencies [5353112]
- Updated dependencies [5753219]
- Updated dependencies [242abb0]
- Updated dependencies [77bfdc1]
- Updated dependencies [8c68122]
- Updated dependencies [40db88d]
- Updated dependencies [9fba0e6]
- Updated dependencies [abfdd44]
- Updated dependencies [1e552bf]
- Updated dependencies [ee4a643]
- Updated dependencies [8f52d76]
- Updated dependencies [c9a246e]
- Updated dependencies [5e76ab6]
- Updated dependencies [143db68]
- Updated dependencies [0333bdd]
- Updated dependencies [300fae3]
- Updated dependencies [0f042bc]
- Updated dependencies [2cbd1ba]
- Updated dependencies [bb6e8e7]
- Updated dependencies [7889dff]
- Updated dependencies [6a43885]
- Updated dependencies [8fe38de]
- Updated dependencies [40db88d]
- Updated dependencies [c07e4ac]
- Updated dependencies [b597b29]
- Updated dependencies [b8cf643]
- Updated dependencies [13dfada]
- Updated dependencies [9292992]
- Updated dependencies [5728128]
- Updated dependencies [25577ff]
- Updated dependencies [877fb20]
- Updated dependencies [9f63bae]
- Updated dependencies [2ea2c43]
- Updated dependencies [ceb3b83]
- Updated dependencies [8482505]
- Updated dependencies [9675b3a]
- Updated dependencies [62bae53]
- Updated dependencies [86881c2]
- Updated dependencies [530ed34]
- Updated dependencies [f3cde2c]
- Updated dependencies [bcae040]
- Updated dependencies [90e0023]
- Updated dependencies [ebf31be]
- Updated dependencies [e4d5fb0]
- Updated dependencies [2c9faf1]
- Updated dependencies [56ac207]
- Updated dependencies [3cc0e47]
  - @abide/abide@0.145.0

## 0.7.1

### Patch Changes

- 1d6e63c: Every option's type accepts `undefined`, so an app under `exactOptionalPropertyTypes` can hand on an option it may not have, and an option given `undefined` is read as one not given (59.1, 59.2). A `POST` given `ttl: undefined` keeps its `ttl` of 0, and a number formatter given an option as `undefined` keeps abide's default for it.
- Updated dependencies [ceaf52c]
- Updated dependencies [8562d19]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [a8ce49b]
- Updated dependencies [b974cca]
- Updated dependencies [bddd9bb]
- Updated dependencies [f44a22f]
- Updated dependencies [85b42d7]
- Updated dependencies [d91ce72]
- Updated dependencies [2abdc93]
- Updated dependencies [b16d30d]
- Updated dependencies [befe4aa]
- Updated dependencies [26d1c75]
- Updated dependencies [4215c74]
- Updated dependencies [da45ebb]
- Updated dependencies [fd8daf0]
- Updated dependencies [87ce7b4]
- Updated dependencies [d8a680e]
- Updated dependencies [da97428]
- Updated dependencies [d8a680e]
- Updated dependencies [fc13560]
- Updated dependencies [d8a680e]
- Updated dependencies [d8a680e]
- Updated dependencies [d8a680e]
- Updated dependencies [51b4e03]
- Updated dependencies [858f20f]
- Updated dependencies [5f6b3bc]
- Updated dependencies [7f5f2be]
- Updated dependencies [93e09db]
- Updated dependencies [bc20303]
- Updated dependencies [fae41a3]
- Updated dependencies [0c1a8cb]
- Updated dependencies [2235481]
- Updated dependencies [99836fe]
- Updated dependencies [f4b5051]
- Updated dependencies [e18bb81]
- Updated dependencies [1d50d33]
- Updated dependencies [ea4380f]
- Updated dependencies [187cb13]
- Updated dependencies [61de63c]
- Updated dependencies [7e2455c]
- Updated dependencies [62f1d9e]
- Updated dependencies [fe8d862]
- Updated dependencies [ae681d2]
- Updated dependencies [30d2a5a]
- Updated dependencies [dd8a03d]
- Updated dependencies [fc7c966]
- Updated dependencies [985075e]
- Updated dependencies [43a3efb]
- Updated dependencies [8b7d097]
- Updated dependencies [99a38ba]
- Updated dependencies [a170a93]
- Updated dependencies [8b296a8]
- Updated dependencies [19a7b91]
- Updated dependencies [1c951c1]
- Updated dependencies [19deb43]
- Updated dependencies [ac7c1e7]
- Updated dependencies [9e31c01]
- Updated dependencies [23d26ca]
- Updated dependencies [1b96f1c]
- Updated dependencies [3cfb0a4]
- Updated dependencies [ba66bc6]
- Updated dependencies [01ae884]
- Updated dependencies [d1472ab]
- Updated dependencies [cb043b6]
- Updated dependencies [1d6e63c]
- Updated dependencies [04e8e43]
- Updated dependencies [e28cbe7]
- Updated dependencies [6d4d1e4]
- Updated dependencies [62f1d9e]
- Updated dependencies [8b52631]
- Updated dependencies [45cce58]
- Updated dependencies [888742f]
- Updated dependencies [283ed85]
- Updated dependencies [7a38a28]
- Updated dependencies [85c7a6c]
- Updated dependencies [7ec6576]
- Updated dependencies [e7e0b14]
- Updated dependencies [f987fc7]
- Updated dependencies [5004b95]
- Updated dependencies [14815db]
- Updated dependencies [514bb7c]
- Updated dependencies [62ce831]
- Updated dependencies [c0859ff]
- Updated dependencies [cf0121b]
- Updated dependencies [c90af52]
- Updated dependencies [ce54ca6]
- Updated dependencies [bfcf7ac]
- Updated dependencies [4da4c91]
- Updated dependencies [a5e67c6]
- Updated dependencies [924ef16]
- Updated dependencies [b365c78]
- Updated dependencies [0a4cfc9]
- Updated dependencies [74dd3fb]
- Updated dependencies [eb964b4]
- Updated dependencies [af5eb07]
- Updated dependencies [56a5367]
- Updated dependencies [7b96aba]
- Updated dependencies [aa07055]
- Updated dependencies [72e6c84]
- Updated dependencies [5c08bf8]
- Updated dependencies [b67e310]
- Updated dependencies [e50b9e5]
- Updated dependencies [a3d9ca4]
  - @abide/abide@0.144.0

## 0.7.0

### Minor Changes

- d7d25fb: `Bench`, from `@abide/harness/runner`, names one row `runBenches` answers — its file, case, `n`, floor, each arm's time per operation, the claim and what went over a ceiling — so a reader of the results writes `Bench` rather than `Awaited<ReturnType<typeof runBenches>>[number]`.

### Patch Changes

- edb7aae: buildInjectable says why it is a script and not an entry ([`0246e17`](https://github.com/briancray/abide/commit/0246e17c53876ed6a989d1c5596fc731e10e79ca))
- edb7aae: grantFor hands back the args a caller uses, one APP_NAME, the icon in a scratch directory ([`acfe9c2`](https://github.com/briancray/abide/commit/acfe9c2ad9845cef125d57eb0cdb9010e1c0e68e))
- Updated dependencies [310f3f8]
- Updated dependencies [ede8e57]
- Updated dependencies [5cbf4f7]
- Updated dependencies [9206ce8]
- Updated dependencies [87ba0f4]
- Updated dependencies [4072564]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [edb7aae]
- Updated dependencies [6557691]
- Updated dependencies [cc02f55]
- Updated dependencies [6e882c5]
- Updated dependencies [1f6eb03]
- Updated dependencies [4cb90fb]
- Updated dependencies [8a7ba86]
- Updated dependencies [8ca9c80]
- Updated dependencies [567b515]
- Updated dependencies [b957991]
- Updated dependencies [e511639]
- Updated dependencies [3613676]
- Updated dependencies [25a1bed]
- Updated dependencies [5fef691]
- Updated dependencies [ab3f197]
- Updated dependencies [98ce987]
- Updated dependencies [cebd12a]
- Updated dependencies [910a6d3]
- Updated dependencies [c0dd8b3]
- Updated dependencies [cb1eaf1]
- Updated dependencies [11610e3]
- Updated dependencies [3db2c75]
- Updated dependencies [d0cb7e5]
- Updated dependencies [e39248f]
- Updated dependencies [412de91]
- Updated dependencies [8eb5b83]
- Updated dependencies [813ce06]
- Updated dependencies [5f1b95d]
- Updated dependencies [d0cb7e5]
- Updated dependencies [e37c765]
- Updated dependencies [a37eef7]
- Updated dependencies [e45a6db]
- Updated dependencies [e008a7b]
- Updated dependencies [cc5fc47]
- Updated dependencies [22d5c6d]
- Updated dependencies [77468e9]
- Updated dependencies [c95cfef]
- Updated dependencies [8f58694]
- Updated dependencies [da5222f]
- Updated dependencies [741061a]
- Updated dependencies [6cdc73c]
- Updated dependencies [925833b]
- Updated dependencies [ac319b8]
- Updated dependencies [76844d0]
- Updated dependencies [803910d]
- Updated dependencies [4fbd0a9]
- Updated dependencies [595114d]
- Updated dependencies [2fa9297]
- Updated dependencies [5ea6ff3]
- Updated dependencies [8bb8464]
- Updated dependencies [84869f9]
- Updated dependencies [8d66604]
- Updated dependencies [76fce80]
- Updated dependencies [ebaf8d6]
- Updated dependencies [b131e49]
- Updated dependencies [35046a5]
- Updated dependencies [b7be9fd]
- Updated dependencies [121dfed]
- Updated dependencies [496a571]
- Updated dependencies [d53ad3c]
- Updated dependencies [584b528]
- Updated dependencies [a88603d]
- Updated dependencies [f84d2f4]
- Updated dependencies [bacf8b7]
- Updated dependencies [415b2a7]
- Updated dependencies [fe9eded]
- Updated dependencies [b53c025]
- Updated dependencies [f3720d7]
- Updated dependencies [e7a1ee2]
- Updated dependencies [703fe4e]
- Updated dependencies [a0383c9]
- Updated dependencies [94d34eb]
- Updated dependencies [2e0fcd3]
- Updated dependencies [b0044b9]
- Updated dependencies [a883c04]
- Updated dependencies [d99c0e9]
- Updated dependencies [7708beb]
- Updated dependencies [eb242df]
- Updated dependencies [6d79558]
- Updated dependencies [3e044d8]
- Updated dependencies [5b8ee39]
- Updated dependencies [872e4a8]
- Updated dependencies [ae73e4b]
- Updated dependencies [9ff91ed]
- Updated dependencies [429fb5e]
- Updated dependencies [3dc4edd]
- Updated dependencies [04224da]
- Updated dependencies [e2e46bc]
- Updated dependencies [d5fba62]
- Updated dependencies [89f0290]
- Updated dependencies [94f2583]
- Updated dependencies [31ed02e]
- Updated dependencies [ffe1ce2]
- Updated dependencies [f5b32f9]
- Updated dependencies [0d9fafd]
- Updated dependencies [0cb5d0c]
- Updated dependencies [11431a8]
- Updated dependencies [7ec3cf8]
- Updated dependencies [4fab77c]
- Updated dependencies [8899e79]
- Updated dependencies [805c330]
- Updated dependencies [d4c7362]
- Updated dependencies [3e8330c]
- Updated dependencies [54bc3f4]
- Updated dependencies [07d5f7d]
- Updated dependencies [1168778]
- Updated dependencies [d1a23d1]
- Updated dependencies [c20ceba]
- Updated dependencies [b8d8639]
- Updated dependencies [cd6a611]
- Updated dependencies [ed81459]
- Updated dependencies [1667ac8]
- Updated dependencies [182b478]
- Updated dependencies [c0bb153]
- Updated dependencies [63de031]
- Updated dependencies [b7ac4e5]
- Updated dependencies [9f9ff82]
- Updated dependencies [a6a6f9a]
- Updated dependencies [344450c]
- Updated dependencies [8b80ba6]
- Updated dependencies [db68e42]
- Updated dependencies [adee697]
- Updated dependencies [2e3ac78]
- Updated dependencies [1d51834]
- Updated dependencies [0d05778]
- Updated dependencies [2329862]
- Updated dependencies [dfb693e]
- Updated dependencies [6a0ea03]
- Updated dependencies [50bdc85]
- Updated dependencies [add8fbf]
- Updated dependencies [53c74f0]
- Updated dependencies [94d34eb]
- Updated dependencies [c1042cd]
- Updated dependencies [84f7c41]
- Updated dependencies [d45ea96]
- Updated dependencies [0e990d2]
- Updated dependencies [c9ec762]
- Updated dependencies [b74b746]
- Updated dependencies [bf5d145]
- Updated dependencies [8aefa32]
- Updated dependencies [516d872]
- Updated dependencies [e1fc27e]
- Updated dependencies [869ad6b]
- Updated dependencies [9a09353]
- Updated dependencies [43bd209]
- Updated dependencies [84115cd]
- Updated dependencies [c70418a]
  - @abide/abide@0.143.0

## 0.6.0

### Minor Changes

- 8094722: `allocated` is renamed `retainedPerRun`, for what it measures: the objects each run leaves reachable after a full collection, as a batch mean. `bun:jsc` counts survivors only, so it never saw what a run allocated and dropped (RULEBOOK 43.17)

### Patch Changes

- f858700: server() and THRESHOLDS get the clauses and gates they lacked ([`f2f381e`](https://github.com/briancray/abide/commit/f2f381ef945e1a0939746a7e2493fb8d6a26848b))
- 43d5e4e: `retainedPerRun` runs exactly `reps` times, the second half taking an odd one; 401 ran 400
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [f858700]
- Updated dependencies [e3b6c23]
- Updated dependencies [8267683]
- Updated dependencies [6997b4d]
- Updated dependencies [6337033]
- Updated dependencies [cc1c697]
- Updated dependencies [89fb91f]
- Updated dependencies [9ead0c8]
- Updated dependencies [a42b597]
- Updated dependencies [699a533]
  - @abide/abide@0.142.0

## 0.5.0

### Minor Changes

- 5622f70: A test waits on `await settled()` from `@abide/harness/abide` (or `@abide/abide/test`) in place of `Bun.sleep` and a `flushSync()` loop: it resolves once no value is loading and no effect is pending, and past its `timeout` (2000 ms by default) it throws naming each value still loading, a handler's call by its method and address. Loads are kept for it only in a process that loaded `@abide/abide/test`. RULEBOOK 38.204, 38.205, 38.206.
  
  `atMost(work, { wakes: 9, nodesCreated: 0 })` from `@abide/harness/gate` asserts ceilings on a work record, failing at the caller's line with every field over its ceiling and what it reported, and on a ceiling over a field the record carries as absent — an app's test holds the most it allows rather than an exact count of abide's internals. RULEBOOK 43.40, 43.41, 43.42.
  
  The `@abide/harness/preload` DOM takes the `File` and `Blob` a test builds — `DataTransfer`, `<input type="file">`, `FileReader` and `URL.createObjectURL` accept them, and they still go over the wire as bun's — `new FormData(form)` carries the form's fields and files, and an `iframe` loads no page. RULEBOOK 43.28, 43.37, 43.38, 43.39.

### Patch Changes

- Updated dependencies [a1b5f34]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies [86c7508]
- Updated dependencies
- Updated dependencies [86c7508]
- Updated dependencies
- Updated dependencies
- Updated dependencies [86c7508]
- Updated dependencies [7648980]
- Updated dependencies [82b2282]
- Updated dependencies [5622f70]
- Updated dependencies [62850ba]
- Updated dependencies [0feb662]
  - @abide/abide@0.140.0

## 0.4.3

### Patch Changes

- d8fef91: one withoutScheme; SITE_OPTIONS keyed by ClaudeCodeConfig; bridge() drops options nothing passes ([`4725199`](https://github.com/briancray/abide/commit/4725199666442d61d52758aec21615491d6a37c1))
- d8fef91: buildBench is harness's buildInjectable over its entry; one openInjected; grid and depth scripts emit scope.querySelector ([`b627cbc`](https://github.com/briancray/abide/commit/b627cbc76eb1762b8501288236f532a64f26e057))
- d8fef91: openInjected lives beside buildInjectable in harness, where its third copy was; firstChunkShare writes its fixture through writeFixture ([`dfc223a`](https://github.com/briancray/abide/commit/dfc223a1977f5675bb04fbe4167e54bc475989f9))
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [d8fef91]
- Updated dependencies [b78c6c7]
- Updated dependencies [68c4298]
- Updated dependencies [647585f]
  - @abide/abide@0.136.1

## 0.4.2

### Patch Changes

- d7a96bd: The test DOM opens and closes a popover: `showPopover`, `hidePopover` and `togglePopover` stand in for the methods happy-dom lacks, fire `toggle`, and `matches(':popover-open')` reads the open state — 43.36.
- Updated dependencies [eca6610]
- Updated dependencies [986bbcc]
- Updated dependencies [c1b702e]
- Updated dependencies [89d1e1c]
- Updated dependencies [f124040]
- Updated dependencies [e115489]
- Updated dependencies [7c23504]
- Updated dependencies [f145429]
- Updated dependencies [052d479]
- Updated dependencies [9d2dbe0]
- Updated dependencies [d58e7e7]
- Updated dependencies [8ec6774]
- Updated dependencies [084b78a]
- Updated dependencies [75c673f]
- Updated dependencies [9b3807a]
- Updated dependencies [09cd591]
- Updated dependencies [3f5fb1b]
- Updated dependencies [777a074]
- Updated dependencies [6b08f1a]
- Updated dependencies [761f7fe]
- Updated dependencies [56b1ce6]
- Updated dependencies [344ba20]
  - @abide/abide@0.130.0

## 0.4.1

### Patch Changes

- 068afc4: injectables built in memory, one reactive run, packDocs serves through serveDocsApp ([`289bfa2`](https://github.com/briancray/abide/commit/289bfa263bd2e979c637b36e97ff3937404768eb))
- 068afc4: one report build, one reactive format, shared row types ([`7d9b23a`](https://github.com/briancray/abide/commit/7d9b23ab3c2d6403c8ce8352439afce77a5e7987))
- 068afc4: drop the withdrawn `within`, one DOM setup for the bun-side counts, comments that state mechanism only ([`cb36d99`](https://github.com/briancray/abide/commit/cb36d99026346fbc5660bc33344f085b08e4bca5))
- 068afc4: drop the preload's happy-dom settings v21 makes inert — 43.35 ([`d668293`](https://github.com/briancray/abide/commit/d668293527d035181af802af701eecd98ebc5464))
- bf7c772: `abide scaffold` writes `tailwindcss` `^4.3.5`, and the harness's DOM preload registers happy-dom 21 — which fetches no stylesheet a parsed document names by default, so the preload no longer sets the deprecated `disableCSSFileLoading`.
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [068afc4]
- Updated dependencies [bf7c772]
- Updated dependencies [e32d563]
- Updated dependencies [c4ab17e]
- Updated dependencies [43ece1a]
- Updated dependencies [7e33ff2]
- Updated dependencies [b591e8b]
- Updated dependencies [444dedc]
- Updated dependencies [afad9a9]
  - @abide/abide@0.127.0

## 0.4.0

### Minor Changes

- d821e1e: `@abide/harness/rows` no longer exports `BenchRow`, `RunnerFailure` or `isRunnerFailure`: no runner has written either row since the docs app's bench and test pages left, so the types described a contract nothing kept. `TestRow`, `TestCase`, `RowItem`, `RowState`, `inScope` and `matchesFilter` are unchanged.

### Patch Changes

- 4920103: measure arms around its body without a case record; one data-write tally, one delta, one formatter, one substrate type ([`5ef1db9`](https://github.com/briancray/abide/commit/5ef1db9c643a956bfa371552c6f21ad6bdeec9b9))
- 4920103: round-2 leftovers — one eachArg role, one CLAUSE match, abide/bin scanned ([`806f9ab`](https://github.com/briancray/abide/commit/806f9ab6e7309b26183b0c745b073cb5580674ca))
- 7029630: `testRows` stops a test file still running ten minutes after it started and reports it as `broken`, rather than leaving its row at `running` for as long as the reader watches (43.27).
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [4920103]
- Updated dependencies [e957231]
- Updated dependencies [ba23c6f]
- Updated dependencies [a1d0354]
- Updated dependencies [3dad985]
- Updated dependencies [3cc3acb]
- Updated dependencies [e957231]
- Updated dependencies [f2cd7b7]
- Updated dependencies [e957231]
- Updated dependencies [3cc3acb]
- Updated dependencies [b93aad7]
- Updated dependencies [e957231]
- Updated dependencies [424f31b]
- Updated dependencies [2743db3]
  - @abide/abide@0.126.2

## 0.3.2

### Patch Changes

- 90356fb: a document parsed under the preload fetches no stylesheet or script it names — 43.35
- 90356fb: the preload leaves bun its own `WebSocket`, `TransformStream` and `WritableStream` — 43.28
- Updated dependencies [e948e8e]
- Updated dependencies [6f2742a]
- Updated dependencies [74eacfc]
- Updated dependencies [1eaf716]
- Updated dependencies [eb201fb]
- Updated dependencies [eb201fb]
- Updated dependencies [eb201fb]
- Updated dependencies [eb201fb]
- Updated dependencies [fd731a2]
- Updated dependencies [5d05e0e]
- Updated dependencies [c5ea214]
- Updated dependencies [17fdafe]
- Updated dependencies [693c7f3]
- Updated dependencies [20bb20a]
- Updated dependencies [b436c3e]
- Updated dependencies [c49316f]
- Updated dependencies [d3b0202]
- Updated dependencies [02f34f7]
- Updated dependencies [ce73c75]
- Updated dependencies [e93eaf6]
- Updated dependencies [92f7c58]
- Updated dependencies [801345f]
- Updated dependencies [26ebcb7]
- Updated dependencies [3ffb8c0]
- Updated dependencies [380be01]
- Updated dependencies [226e6a7]
- Updated dependencies [cbcd422]
- Updated dependencies [f215b78]
  - @abide/abide@0.125.0

## 0.3.1

### Patch Changes

- a9f8ad1: format the repo with abide format and bun fmt ([`d7cd46d`](https://github.com/briancray/abide/commit/d7cd46da1e0cd523631d38d923f8bb08d1f0716f))
- Updated dependencies [a9f8ad1]
- Updated dependencies [a9f8ad1]
- Updated dependencies [a9f8ad1]
  - @abide/abide@0.119.0

## 0.3.0

### Minor Changes

- 9e24653: `runBenches` (`@abide/harness/runner`) and the `harness-bench` command run every `*.bench.ts` under an app's `src`, print each arm's time and the claim between them, and fail the run where an arm goes over its `CEILINGS` entry or a ceiling names no arm (RULEBOOK 43.29-43.33); `abide scaffold` writes a `bench` script that runs it, and the starter's agent notes say to measure with the harness (RULEBOOK 38.124)

### Patch Changes

- 05ba855: a ceiling naming no bench fails the run, and a bench file sits beside any code it times (RULEBOOK 23.22, 43.32-43.34) ([`d5f3d3c`](https://github.com/briancray/abide/commit/d5f3d3cc6368057f8437559aafc7113abd2b3269))
- Updated dependencies [05ba855]
- Updated dependencies [05ba855]
- Updated dependencies [9e24653]
  - @abide/abide@0.117.1

## 0.2.2

### Patch Changes

- 3c32bf6: an element the client builds takes the namespace the parser gives it there — a component inside an svg draws — and an xlink:href it writes is XLink's; the harness counts createElementNS and setAttributeNS ([`0dd560a`](https://github.com/briancray/abide/commit/0dd560a35d54a86d8ff5d3bc7762ed6c6968c71f))
- Updated dependencies [3c32bf6]
- Updated dependencies [3c32bf6]
- Updated dependencies [3c32bf6]
- Updated dependencies [3c32bf6]
- Updated dependencies [3c32bf6]
- Updated dependencies [3c32bf6]
  - @abide/abide@0.113.0

## 0.2.1

### Patch Changes

- fda92c3: a nested JUnit testsuite joins its file's suite, and signals are passed on only once a suite runs ([`35585df`](https://github.com/briancray/abide/commit/35585df23e3ec3f61fab714a953d8f3ff3244781))
- Updated dependencies [fda92c3]
- Updated dependencies [fda92c3]
- Updated dependencies [fda92c3]
- Updated dependencies [fda92c3]
- Updated dependencies [fda92c3]
  - @abide/abide@0.108.0

## 0.2.0

### Minor Changes

- 9aa03a5: publish @abide/harness, with abide's bench and e2e moved to abide and the arms to the docs app (43.1, 43.21, 43.23, 38.119) ([`8521bd7`](https://github.com/briancray/abide/commit/8521bd7b364d998a1a59f764b51b34cf273f7a84))

### Patch Changes

- 9aa03a5: the DOM preload keeps bun's fetch family (43.28) ([`f162931`](https://github.com/briancray/abide/commit/f162931f99aefff7caf2a651a0797cbcb2a83517))
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
- Updated dependencies [d42dfad]
- Updated dependencies [9aa03a5]
- Updated dependencies [9aa03a5]
  - @abide/abide@0.106.0
