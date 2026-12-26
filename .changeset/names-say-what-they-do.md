---
'@abide/abide': minor
'@abide/bridge': patch
---

Names say what they do. BREAKING: each old name is gone, with no alias, so a typecheck finds every use.

| Old | New |
| --- | --- |
| `provider.claudeApi`, `provider.bridge` and every member of it | `agent.claudeApi`, `agent.bridge` |
| `Provider`, `ProviderEvent` | `Agent`, `AgentEvent` |
| `onInstall` | `allowInstall` |
| `onRelease` | `allowRelease` |
| `onUpdate` | `allowUpdate` |
| `onSnapshot` | `allowSnapshot` |
| `onPairing` | `onAgentArguments` |
| `isNative()` | `native()` |
| `dev()` | `isDev()` |
| `DialogParts`, `PopoverParts`, `ComboboxParts`, `CommandPaletteParts`, `SelectParts`, `SliderParts`, `SortableTableParts`, `TimeParts`, `ChatParts`, `ChartParts`, `PieParts`, `SparklineParts`, `DropzoneParts`, `DismissibleParts` | the same without `Parts` |
| `elementSize(value)`, `elementRect(value)`, `elementVisible(value)` | `const box = elementSize()`, spread as `{...box.host}` and read as `box.width`; or `elementSize((size) => { value = size })` |

Rename a variable called `agent` as you go: `const agent = provider.bridge(…)` becomes
`const bridge = agent.bridge(…)`, since `const agent = agent.bridge(…)` reads itself. `TabParts`,
`CommandParts`, `NoticeParts`, `JsonRowParts` and `ChatMessageParts` keep their names: each is the parts
of one item. A hook's behavior is unchanged: with no `allowInstall` filed, anyone may install.
