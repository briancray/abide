# @abide/bridge

## 0.14.1

### Patch Changes

- 06956e3: Ending an agent's run ends every process it started, a command it left in the background included, and kills what has not ended 2 seconds later (44.30, 44.152, 44.153)

## 0.14.0

### Minor Changes

- ee9fec0: notifications from a pairing link come from the bridge, by its own name and icon, titled with the site's name over its address, on Windows too, with the site's own icon on Linux and Windows; a connection lost for under 5 seconds shows none (RULEBOOK 44.150, 44.151). Run `abide-bridge install` again to get them

## 0.13.0

### Minor Changes

- 2e7c3a7: `agent.onDevice`: a native Mac app answers with Apple's on-device model, working the app through the tools it picks, and every call that is not a `GET` waits for a click

## 0.12.0

### Minor Changes

- 1b19a66: A site can pair one agent alone: `agent.bridge.pairing({ agent: 'codex' })`, or `ABIDE_BRIDGE_AGENT` for `/__abide/pairing`, names it in the pairing command (`--agent codex`) and link, a bridge opening that link runs it without asking which, and `/__abide/bridge` refuses a bridge running another with the `--agent` that pairs, its code left unspent (RULEBOOK 44.139, 44.140). The native app's own bridge now runs the agent `ABIDE_BRIDGE_AGENT` names or none, never the first one installed in its place (44.135).

## 0.11.3

### Patch Changes

- da92102: Names say what they do. BREAKING: each old name is gone, with no alias, so a typecheck finds every use.
  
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

## 0.11.2

### Patch Changes

- 91be099: one spelling each for the window's page scripts, menu shortcuts, update feeds and the agents' prompts, and the Linux and Windows windows cite their own clauses ([`5cc35f5`](https://github.com/briancray/abide/commit/5cc35f5a556c139e42647bd8dccdd2de66ca52d2))
- 1601e9b: Codex ending before it answers a turn fails that turn with its exit code and what it wrote, rather than the bridge, and a kept Codex or Antigravity is started again when the visitor's tools change (44.120)

## 0.11.1

### Patch Changes

- b170c0d: A Mac app starts Claude Code, Codex and Antigravity again: since 0.173 its executable carries none of bun's command line, which the bridge was starting them through

## 0.11.0

### Minor Changes

- cff7dd5: `provider.bridge.permit` takes `answers`, and `chat`'s `permission(prompt)` a `reply`, so a question Claude Code asks with `AskUserQuestion` is answered from the page. Any other tool given answers is refused 400 (RULEBOOK 44.129, 53.116).
- cff7dd5: The bridge finds the MCP servers of the plugins enabled in the visitor's Claude Code, so a tool of one is called directly and given to a turn that names it (RULEBOOK 44.58).
- 08cc4ee: Breaking: a visitor pairs Claude Code, Codex or Antigravity, whichever they have, and picks one on their own machine where they have several (RULEBOOK 44.130). `provider.bridge` replaces `provider.claudeCode`, and `provider.bridge.pairing` replaces `provider.claudeCode.bridge`; `callTool`, `connect`, `open` and `permit` move with them. What one agent alone understands goes under its name — `provider.bridge({ systemPrompt, claudeCode: { model: 'sonnet' } })` — and `ClaudeCodeConfig` is `BridgeConfig`. `BridgeStatus` carries the paired `agent`, `pairing`'s `change` asks the visitor to pick again, `abide-bridge --agent <claude|codex|antigravity>[=<path>]` names one, and `ABIDE_BRIDGE_AGENT` names the native app's. A link finds an agent installed since. A visitor whose link opener predates this release runs `abide-bridge install` once more to be asked, and `BridgeStatus.canChange` is `false` until they do.

### Patch Changes

- cff7dd5: A Claude Code too old for the `auto` permission mode fails its turn saying to run `claude update`, and one given a `--permission-mode` of the visitor's or `onPairing`'s is given that one alone, so it can name a mode an older one has (RULEBOOK 44.81, 44.128).
- cff7dd5: A turn waiting on the helper agents its Claude Code started reports a `ping` at most once a second while they work, so a page watching for silence hears that it is alive (RULEBOOK 44.124).

## 0.10.6

### Patch Changes

- 5b961e9: --claude with no value is malformed and prints the usage, as --env with none does ([`73cebef`](https://github.com/briancray/abide/commit/73cebef08f9cf4f01776883026f6fc68f163b577))

## 0.10.5

### Patch Changes

- 004d3db: one tail of a child's stderr, a tool call opened where it is made, and comments that say what the code does ([`af8d3eb`](https://github.com/briancray/abide/commit/af8d3ebc30d2d82006e7cb934f4aed1dde6b273f))

## 0.10.4

### Patch Changes

- 5b05b04: run claude with the app's responsibility disclaimed (44.125) ([`7496e69`](https://github.com/briancray/abide/commit/7496e69383e40a3d5730a5141f2cce520d2464fe))

## 0.10.3

### Patch Changes

- c7195f1: class directives, the budget flag and an rpc file's export read through the helpers that own them ([`bad5744`](https://github.com/briancray/abide/commit/bad574473d2a88d9a5085920e6e250599bf2d57c))

## 0.10.2

### Patch Changes

- e9aae85: a turn whose Claude Code starts helper agents with `Agent` no longer hands the page the helpers' own tool results as its answer, and a `provider.claudeCode.open` chat keeps its Claude Code after a helper answered in the foreground — only one left running in the background ends it (44.121, 44.124)

## 0.10.1

### Patch Changes

- 9c1bcdc: a signal removes a Claude Code run's directory (44.30) ([`7169505`](https://github.com/briancray/abide/commit/71695054cd4cfeb2b7333b8231a84936a173cc76))
- 9c1bcdc: an event stream whose lines end CRLF ends its events, in abide and in the bridge (18.27, 54.25, 44.95) ([`c35ae87`](https://github.com/briancray/abide/commit/c35ae87c1664b221ab1e73d2d02e172294a626e5))
- 9c1bcdc: a signal removes a directory no run or server holds yet (44.30) ([`fa1a74b`](https://github.com/briancray/abide/commit/fa1a74bb1b0c4c2cc79059bc70816008f0aeff00))
- 9c1bcdc: a redial nothing answers is given up for the next (44.25) ([`fbcb33a`](https://github.com/briancray/abide/commit/fbcb33adf45e252f8dd0c3dae9b1e5a247bfc81d))

## 0.10.0

### Minor Changes

- de16106: `provider.claudeCode.open(config)` keeps the visitor's Claude Code running between the turns of one conversation, so each message after the first starts no process. A transcript it does not hold, word for word, is answered by another, so one shared between conversations never mixes them (44.117-44.123)
- f0f1e1a: `provider.claudeCode.connect(server)` keeps one of the visitor's MCP servers open for every call made on it, until it is disposed: a search of twenty pages starts the server once and runs its `headersHelper` once, again only on a 401 (44.108-44.116). `callTool` takes a `signal`, and both call as the native app's window outside a request (44.113)

### Patch Changes

- 6fe7f1c: `provider.claudeCode.callTool` no longer makes a call twice: one whose server exited or whose bridge went after it was sent refuses 502, where a turn made it again (44.107)

## 0.9.6

### Patch Changes

- d629afe: one symbolNamed, so a Blob's bytes symbol gone missing throws ([`4384e79`](https://github.com/briancray/abide/commit/4384e7953320001e7bbe7e03a5905e66feb39f3a))

## 0.9.5

### Patch Changes

- 0e7d1f2: the applet stays open and backgrounds the handler, so the next link is taken while a bridge runs ([`e750526`](https://github.com/briancray/abide/commit/e7505264bc090824a536246b8f36b0dae8b5505d))

## 0.9.4

### Patch Changes

- d28b8f4: the applet waits on the handler so its Local Network grant covers the LAN connection ([`58bc388`](https://github.com/briancray/abide/commit/58bc388abba234683332a8faec7f948b97f54c91))

## 0.9.3

### Patch Changes

- 14d5634: the installed applet declares local network use, so macOS asks rather than refusing a LAN site — 44.43 ([`109fc83`](https://github.com/briancray/abide/commit/109fc836f2d68a8e75de439d3ddeb2eef8377574))

## 0.9.2

### Patch Changes

- bench:share navigates between two pages the docs have; citations that resolve to the wrong clause point at the right one ([`89a42d5`](https://github.com/briancray/abide/commit/89a42d581c4fcd0a8a80c667692ecda7518f7c81))
- the bridge carries no abide at run time, held by a test ([`ff0827e`](https://github.com/briancray/abide/commit/ff0827e11b7f957c51210595662266018aafb926))
- 660c375: A bridge reads a visitor's MCP server answering `Text/Event-Stream` as a stream, however the media type is cased
- b5e98bd: A bridge run `--full` and passed an `--mcp-config` finds the visitor's user-scope MCP servers too, as the full turn does: a tool of a user-scope server is granted rather than reported missing

## 0.9.1

### Patch Changes

- a8ce49b: buildCompiledPage scratches through temporaryModule, harness stops publishing buildInjectable, two comments fixed ([`9efac50`](https://github.com/briancray/abide/commit/9efac50a3a05cfc4463e0b282b6b0bcf7e249669))

## 0.9.0

### Minor Changes

- 9206ce8: An assistant's answer streams as the Messages API streams it, and a conversation is held as the API holds it. `assistant` yields each run of the model event for event — `message_start`, `content_block_start`, `content_block_delta` (`text_delta`, `input_json_delta`, `citations_delta`, …), `content_block_stop`, `message_delta` with its `stop_reason` and `usage`, `message_stop` — through `provider.claudeApi` and `provider.claudeCode` alike, and between runs a `tool_result` event for each call, with its value (RULEBOOK 44.2, 44.11, 44.28, 44.49). `assistantMessage('assistant', events)` makes the messages an answer amounts to, accumulated as the API's own clients accumulate its stream (44.105), and `chat` holds `messages` — the API's own — folding an answer into them as it streams (53.24-53.32, 53.47). `resultsOf` reads a handler's results off those messages (44.51). `ToolAnswer` takes MCP's `isError`.
  
  Migrating:
  
  - Events: `text` → `content_block_delta` with a `text_delta`; `tool` → `content_block_start` with a `tool_use` block; `input` → that block's `input_json_delta`s; `result` → `tool_result` (`content` is the blocks the model was shown); `done` → each run's `message_delta` (`stop_reason`, `usage`) and `message_stop`. A call reaches the handler its `tool_use` names; events no longer carry `handler`.
  - `transcript.turn` / `transcript.fold` / `transcript.messages`, `AssistantTurn` and `AssistantTurnPart` are gone: hold `AssistantMessage[]`, and turn a whole answer's events into messages with `assistantMessage('assistant', events)`.
  - `chat({ turns })` → `chat({ messages })`; `talk.turns` → `talk.messages`; `talk.turn(turn, index)` → `talk.message(message, index)`, rendering its `blocks` where it is `shown`; a tool part → a `tool_use` block, `talk.tool(block)` carrying its `toolResult` and `answer`; permission prompts → `talk.permissions`; an answer's failure and stop → `talk.failed` and `talk.stop_reason`, on the root as `data-failed` and `data-stop`. `data-chat="turn"` → `data-chat="message"`. Show Ask again under a message that `ends` its answer.
  - `resultsOf(events, handler)` → `resultsOf(assistantMessage('assistant', events), handler)`, or the messages a chat holds.
  - `ToolAnswer.failed` → `isError`.
  - A `Provider` an app wrote yields each run as the API streams it — `message_start` first — and a `tool_result` event between runs.
  - A stored conversation is the API's own messages; one stored as turns has no reader and is rewritten once.
  - Pair with a bridge of this release: an older bridge reports events in the old shapes.

### Patch Changes

- edb7aae: a refused call is answered through served() like every other report ([`604a78c`](https://github.com/briancray/abide/commit/604a78cd7b05e838d48d4926693426d7444310a2))
- edb7aae: the bench reads webkit for shared and shapes alone, as skipWebkitClock skips the rest everywhere ([`9a85615`](https://github.com/briancray/abide/commit/9a85615f1ddcc931404b69fafb9f55b1ac4cd3fd))
- edb7aae: grantFor hands back the args a caller uses, one APP_NAME, the icon in a scratch directory ([`acfe9c2`](https://github.com/briancray/abide/commit/acfe9c2ad9845cef125d57eb0cdb9010e1c0e68e))
- edb7aae: callTool names its configuration parameter, one XDG directory rule, Bun.env for headersHelper ([`bf58b29`](https://github.com/briancray/abide/commit/bf58b29ce68f2175a20442d2d7b7debffcab8787))
- edb7aae: a direct call to an http MCP server sends what its headersHelper writes, over its headers, as Claude Code does — 44.95 ([`c75e1bf`](https://github.com/briancray/abide/commit/c75e1bfeaef80545ee8f58c5f746cd42490cf746))
- 5c6d6da: A turn whose readying fails is reported failed, as a call's already was, rather than left running with nothing reported.

## 0.8.3

### Patch Changes

- 86c7508: a prompt's input rides on its waiter, and two shallow spellings go ([`bae558a`](https://github.com/briancray/abide/commit/bae558ae539697e88e575a3d1a51b4cc197a2b5b))

## 0.8.2

### Patch Changes

- d8fef91: one withoutScheme; SITE_OPTIONS keyed by ClaudeCodeConfig; bridge() drops options nothing passes ([`4725199`](https://github.com/briancray/abide/commit/4725199666442d61d52758aec21615491d6a37c1))

## 0.8.1

### Patch Changes

- e5b48ef: a call of one MCP tool is made under the grant alone — no --allowedTools past it, since a turn's prompt is the site's to answer (44.83) and a call is already the site's own choice of tool and input; --disallowedTools still refuses — RULEBOOK 44.94 ([`ac0c77c`](https://github.com/briancray/abide/commit/ac0c77ceae8789bb726ba3aa41de8c2971cc19db))

## 0.8.0

### Minor Changes

- 0d00892: the bridge makes a call of one of the visitor's MCP tools with no Claude Code run, speaking MCP to the server itself — a stdio server started for the call in an empty directory, or an http server sent only its configured headers — under the same `--tools` grant as a turn and only where `--allowedTools` approves it, each call beside every other (RULEBOOK 44.94-44.97)

## 0.7.4

### Patch Changes

- e24354b: the native app finds claude on the login shell's PATH when opened from the Finder — Bun.which and Bun.spawn read the PATH the process started with, so localStands passes the current PATH and a turn's spawn hands the child the current env; the 44.77 test now starts with no claude on PATH and assigns it after, as runNative does ([`26a24cb`](https://github.com/briancray/abide/commit/26a24cbd98ebc248dce33a17fb0f5a28521247d4))

## 0.7.3

### Patch Changes

- 7f82a5a: a start keeps only what was changed, the launcher seals a sign-in with its own secret, and the native bridge runs onPairing's arguments ([`3f67aa1`](https://github.com/briancray/abide/commit/3f67aa16c3f230a5fa321f5880d9720842cc3648))

## 0.7.2

### Patch Changes

- 625e836: an answered pairing question leaves the screen — the run loop turns once after the alert is closed, as nothing else turns it ([`28c3cf5`](https://github.com/briancray/abide/commit/28c3cf5efe4a450b23a56ddd50a04578741b3317))

## 0.7.1

### Patch Changes

- eb51ccb: the pairing question leaves no unresponsive app in front once answered, draws a site with no icon as an app, and names Claude Code's Agent tool ([`65e13db`](https://github.com/briancray/abide/commit/65e13db8a3a2a7b4258e3578747f15b5c78aa5a0))

## 0.7.0

### Minor Changes

- f929fa5: one headline at every level — "<app> (<site>) is requesting access to Claude Code." — with what it asks for first in the body — 44.42 ([`3b6b3f5`](https://github.com/briancray/abide/commit/3b6b3f54ae9e6cb47eedc877c662461606e89727))
- f929fa5: the question's buttons are laid out as each desktop lays its own — Allow the default, Don't Allow on Escape ([`498200a`](https://github.com/briancray/abide/commit/498200a9d30faa9c1fc57a3b96bfb2d4621edf64))
- f929fa5: the question names what a link asks of this machine by what it lets the site do, and every MCP tool on one line counted per server — 44.65, 44.92 ([`73be13a`](https://github.com/briancray/abide/commit/73be13ab61845b0026946cdf2cb0c409be004fd7))
- f929fa5: every level of the question says what it requests the same way, offers Only Site Tools wherever it asks for anything of this machine, and remembers which was granted — 44.62, 44.86, 44.88 ([`7803bbe`](https://github.com/briancray/abide/commit/7803bbe849dc7450d9e11e95a9707c2cf7b9c2ae))
- f929fa5: Allow first, Only Site Tools beside it, Don't Allow last; each button answers by what it says — 44.86 ([`b92e292`](https://github.com/briancray/abide/commit/b92e292e8e9d0245768caad361c41b94099a3728))
- f929fa5: Allow is the question's default — blue, pressed by Return — and Escape is Don't Allow ([`cc2d66a`](https://github.com/briancray/abide/commit/cc2d66a38499b779f90daa5a42798a2b8cdb49e3))
- 7e887bb: The bridge runs Claude Code in auto mode, and asks the page about anything auto mode would ask you: `provider.claudeCode` yields each prompt as a `permission` event, and `provider.claudeCode.permit(id, allow)` answers it. A granted tool is no longer approved just for being granted. `abide-bridge --full` (and `abide-bridge install --full`) gives a site everything your Claude Code has, and the native app's own bridge always runs that way.
- fac557b: `abide-bridge install` run from a checkout of the bridge — `bun packages/bridge/bin/abideBridge.ts install` — makes every pairing link open with that checkout's handler and run its bridge, whatever release the link names, so an edit there is what the next link runs.
- af74604: A site can ask a visitor's Claude Code for full access: `provider.claudeCode.bridgeCommand({ full: true })` and `provider.claudeCode.bridge({ full: true })` carry `--full` in the command and ask for it in the link, and `ABIDE_BRIDGE_FULL` does the same for `pairing()`. Opening such a link names no tool: it says the site is requesting full access, and offers Allow, Only Site Tools or Don't Allow. Allow is now kept for the site and the person its code was minted for, with no separate Always Allow, and an ask for full access is kept as it was answered; `abide-bridge forget` undoes it. The question is a macOS alert with a bold headline, and no longer names the bridge release, which the handler's log keeps.
- 8d12435: A native app built with `abide bundle` now pairs its window with Claude Code on the same machine. Nothing needs to be installed, no link needs clicking and no code is spent (RULEBOOK 44.77). `provider.claudeCode` runs turns there, inside the app's process, and pages see an ordinary paired `BridgeStatus`. The window's turns get every tool the site asks for, both built-in tools and MCP tools whose server is in the visitor's Claude Code user scope. `missing` lists only MCP tools whose server it doesn't find (RULEBOOK 44.78). Only the window counts as local. It proves this with a cookie minted at each launch, never by its user agent (RULEBOOK 44.79).
  
  The native app runs with the `PATH` the visitor's login shell sets, so it finds `claude` even when opened from the Finder (RULEBOOK 44.80). The window and the menu bar extra's panel now hand links of other schemes, such as `abide-bridge:` and `mailto:`, to macOS instead of failing them (RULEBOOK 38.174).
  
  `@abide/abide` now depends on `@abide/bridge`. The bridge's turn handling is now one module, `@abide/bridge/serveTurns`, shared by `abide-bridge` and the native app.
- 9d74469: The question a pairing link asks is each desktop's own, by the asking app: on macOS a native `NSAlert` the bridge shows itself, in front, with the site's `/icon.png` as its icon; on Windows a dialog with a bold headline, the icon and labelled buttons in place of Yes/No/Cancel; on Linux zenity or kdialog titled by the app, with its icon. The headline names the app beside its site — `CRM (crm.example)` — which `/__abide/bridge`'s holder answer now carries as `name`.
- 6531d98: An app can say why it asks to pair: `provider.claudeCode.bridgeCommand({ note })` and `provider.claudeCode.bridge({ note })`, or `ABIDE_BRIDGE_NOTE` for `pairing()`, keep a note with the pairing's code, and the question a pairing link asks shows it under its headline as the app's own words — `From CRM: …`, one line of at most 200 characters. The rest of the question stays the bridge's.

## 0.6.2

### Patch Changes

- 068afc4: constants abide's tests read are leaves, and grant.ts exports only what is imported ([`c16c791`](https://github.com/briancray/abide/commit/c16c791c1cee3a1a4f06e648608b42e375679dc0))

## 0.6.1

### Patch Changes

- 4920103: installDirectory and searchPath read the platform, handlerIn reads handlerDirectory ([`8848623`](https://github.com/briancray/abide/commit/8848623ae50b5827cbde50add0b0f1a03c6f7db1))

## 0.6.0

### Minor Changes

- f35c47f: A link can ask for MCP tools of the visitor's own servers. The bridge finds them in the visitor's Claude Code configuration (user scope) or in the `--mcp-config` they passed, reads them again every turn, and gives a turn only the servers of the tools it was granted (44.15, 44.58). It reports to the site which asked-for tools it cannot give (44.61). The Allow dialog names any tool whose server the visitor lacks (44.65), and offers Always Allow: kept per site and per holder of the code, so a code minted for someone else is still asked about (44.62). `abide-bridge forget [<site>]` makes a site ask again (44.66). `abide-bridge install` now registers on Linux (a desktop entry, asking with `zenity` or `kdialog`) and Windows (registry classes) as well as macOS (44.43, 44.64). Reinstall once to get the new link handler: an older one refuses a link carrying MCP tool names.

## 0.5.2

### Patch Changes

- ccbee47: the bridge trusts the authorities this machine trusts as well as bun's own, so it pairs with a site whose certificate an organization's authority signed — 44.47

## 0.5.1

### Patch Changes

- 0e5f83e: a bridge ends a turn the site missed part of and reports it failed, says a lost site once, and speaks in shorter notifications (RULEBOOK 44.24, 44.45, 44.46) ([`ad9706e`](https://github.com/briancray/abide/commit/ad9706ee850811219c29cd58fe5289219da93c61))

## 0.5.0

### Minor Changes

- efef999: `abide-bridge install` keeps `--env NAME=VALUE` and the Claude Code options after its `--`, and every pairing link it opens runs with them — naming them in the question it asks first (RULEBOOK 44.42, 44.44)

## 0.4.0

### Minor Changes

- 2af648d: a pairing link beside the command — abide-bridge install registers a macOS app that opens it and asks before it pairs (RULEBOOK 44.40-44.43) ([`409d5ac`](https://github.com/briancray/abide/commit/409d5ac7f95338cb3f44a21cc76cd977387eab42))

## 0.3.5

### Patch Changes

- a9f8ad1: format the repo with abide format and bun fmt ([`d7cd46d`](https://github.com/briancray/abide/commit/d7cd46da1e0cd523631d38d923f8bb08d1f0716f))

## 0.3.4

### Patch Changes

- 48cfc3e: multimodal transcripts — an `AssistantMessage`'s `content` is its words or its pieces in order, each `AssistantContent` text or an image as base64 with its type. `assistant` refuses an image a model can't take or one outside a user turn, and hands a `Provider` every turn as its pieces, words alone as one text piece. `claudeApi` shows each image to the model as an image block in its place, and `claudeCode` sends the one message Claude Code is sent as Messages API blocks, each image in its place. RULEBOOK 44.5, 44.36, 44.37, 44.38, 44.39

## 0.3.3

### Patch Changes

- f9b3789: a request is never reaped by the idle timeout while it is being answered, an idle connection is reaped after 10 seconds, and every event stream beats every 15 seconds ([`14eea6e`](https://github.com/briancray/abide/commit/14eea6e7ae0b72eb194c16e17ca4e7c4498baf46))

## 0.3.2

### Patch Changes

- fda92c3: a site holds a dropped bridge pairing for 60 seconds, past when the bridge notices a silent drop ([`ac8e1d3`](https://github.com/briancray/abide/commit/ac8e1d313b7ea54414cd1034b56eb4cfa88ab31b))

## 0.3.1

### Patch Changes

- cc6f899: a bridge stopped by SIGTERM, SIGINT or SIGHUP ends every Claude Code run it started before it exits ([`5847a59`](https://github.com/briancray/abide/commit/5847a59e0de0d45ed1ea11b526fda27c24490ebc))

## 0.3.0

### Minor Changes

- bd2a74f: Breaking: an assistant announces a tool call as the model starts writing it, and a site may ask the visitor's Claude Code for built-in tools ([`c959804`](https://github.com/briancray/abide/commit/c959804fd19c3e99fe439f3f1120f1ef13f42ff8))

## 0.2.0

### Minor Changes

- 9aa03a5: socket mux bounds, request ceilings, stop timeout, scroll restore, numeric and composed bind:value, and keyed rows kept across patches (16.78, 18.28-18.32, 30.29-30.31, 32.58-32.62, 32.66, 32.67, 42.17) ([`301bf47`](https://github.com/briancray/abide/commit/301bf47adf5059271b439fe3c129963861dd1c72))
