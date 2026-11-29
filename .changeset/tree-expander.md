---
"@abide/abide": minor
---

`tree`'s node parts and `jsonInspector`'s row parts gain `expander`: a click that expands a collapsed node or collapses an expanded one, so the mouse opens a tree as ArrowRight and ArrowLeft do (RULEBOOK 51.205). Spread it on a chevron inside the item, and a click there opens the node without selecting it; spread it on the item beside `item`, and a click on the row selects it and opens it. It does nothing on a node with no children, so it can go on every row.
