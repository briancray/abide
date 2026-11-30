---
"@abide/abide": minor
---

**BREAKING:** a headless component that takes a list takes it as `items`, and hands its items back as `items` (49.22). Taken: `options` of `listbox`, `select` and `combobox`, `roots` of `tree`, `steps` of `wizard`, `rows` of `sortableTable`, `commands` of `commandPalette` and `trail` of `breadcrumbs` are each `items`. Handed back: `sorted` of `sortableList`, `rows` of `sortableTable`, `results` of `commandPalette` and `all` of `scrollSpy` are each `items`, and `items` of `breadcrumbs`, which can hold an `'overflow'`, is `shown`
