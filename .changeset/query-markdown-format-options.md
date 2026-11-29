---
"@abide/abide": minor
---

`route.query` takes an options record: `separator` writes a list as one member joined by it (`tags=a,b`) and splits it on the read, and `replace: false` makes a write push a history entry (RULEBOOK 30.44, 30.50). A flag now reads `1` and `0` as well as `true` and `false` (30.41). `markdown.incremental`'s `blocks` takes the renderers `markdown` does, a name with no renderer still coming back as a `block` section, and a changed renderer renders the closed sections again (52.17, 52.43); `markdown.split` cuts a text into its sections' sources (52.124), and backslash escapes are now a clause (52.125). `ATTACHABLE`, the `accept` list `chat`'s composer takes by default, is exported (53.39). `format.date` leaves out a part given `false` — `{ style: 'month', year: false }` is `Nov` — and gains a `'weekday'` style (52.126); `format.relative` with `numeric: 'always'` writes a past gap under a minute as `0 seconds ago` (52.127).
