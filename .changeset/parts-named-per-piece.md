---
"@abide/abide": minor
---

Every part a headless component or an element behavior hands back is now named by an empty attribute of its own, the component's name and the piece's, rather than by one attribute per component holding the piece (RULEBOOK 49.3): `data-tree="item"` is now `data-tree-item`, `data-sortable-table="row"` is `data-sortable-table-row`, and `prompts.host`'s dialog is `data-prompts-dialog`. The piece named for the component drops the repeat: `tree`'s `tree` is `data-tree`, `dialog`'s `dialog` is `data-dialog`. Two parts spread on one element now keep both their names instead of the later one overwriting the earlier.

To migrate, rewrite each selector `[data-x=piece]` or `[data-x="piece"]` as `[data-x-piece]`, and `[data-x=x]` as `[data-x]`. A read of `getAttribute('data-x')` compared to a piece becomes `hasAttribute('data-x-piece')`. The report dialog's pieces are `data-report-dialog`, `data-report-preview`, `data-report-status` and `data-report-actions` (48.14). `toolbar`'s bar is `data-toolbar` whatever its role; select a menubar by `[role=menubar]`.
