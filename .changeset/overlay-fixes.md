---
"@abide/abide": minor
---

Overlay and scroller fixes, and the options they were missing:

- `prompts.host`: while a confirm's `run` is in flight, Escape, the backdrop and Cancel close nothing, so a caller is never told "declined" of an action that then lands; the host's new `busy` says the call is running (RULEBOOK 50.45).
- `tooltip.tip`: a hint whose plain text is empty opens nothing and writes no `aria-description` (50.23, 50.24).
- `popover`: Escape, or a press outside that moved focus nowhere else, hands focus from inside the popover back to its trigger or anchor — the same path `menu`'s Escape and pick take (50.60).
- `select` and `combobox`: `side`, `align`, `offset`, `margin` and `arrowInset` place the popup, `bottom` / `start` / `4` by default (51.57, 51.202).
- `dialog` (and `drawer`): `escape` and `outside` govern Escape and the backdrop apart, each falling back to `dismissible` (50.3).
- A request made while a host stands no longer warns "no host" because that host left in the same turn (50.36).
- `autoscroll` follows an attribute written (a `<details>` opening) and a `load` inside the scroller, as `scrollEdges` reads them (53.50).
