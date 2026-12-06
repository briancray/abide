# Brand

What abide says about itself, and how it says it.

## What this document is

A **brand**. Positioning, voice, vocabulary and visual identity, and it answers exactly one
question: *how do we talk about this?*

## What belongs here, and what does not

| A statement | Goes | Because |
| --- | --- | --- |
| How we describe the product, and to whom | here | positioning is a decision about an audience |
| Which word we use, and which we refuse | here | a vocabulary is a choice nothing else records |
| What a reader sees — color, type, the code spine | here | an identity is a fact about the surface |
| What must hold | RULEBOOK.md | a requirement has a clause number |
| What a name is | REGISTRY.md | a signature is not a claim |
| A measurement | the harness | a number in prose is a number nothing reruns |

## Format rules

These are immutable. A change to them is a change to what this document is.

1. **A claim CITES its mechanism, and never restates it.** A claim carrying its own account of how
   the thing works is a third copy of the rulebook, and it drifts the way the second copy already
   did. Cite the clause number.
2. **No requirement keyword.** MUST, SHALL and MAY belong to RULEBOOK.md, and a check refuses them
   here.
3. **Every document this names exists.** A brand that cites a deleted file is making a claim about
   a source nobody can read, and a check refuses that too.
4. **A rule here is one only a READER can decide.** Anything checkable belongs in a test, and
   `packages/dogfood/tests/` is where it goes. What stays is voice, register and taste.

# What abide is

An isomorphic, type-safe framework for reactive async interfaces — for humans and for machines —
built on Bun and web standards.

**The problem.** Most of a web app is plumbing between two computers: a value lives on the
server, and you want it on screen. So you write a route, a handler, a fetch, a loading flag,
an error branch, a cache key, and a type you keep in sync by hand. Seven artifacts, none of
them the product, all of them yours to maintain.

**Everything is a reactive value.** Declare what a value *is*; reading it loads it.
There is one type, it carries its own loading and its own failure, and a handler is keyed by
its own arguments. That is the fetch, the loading flag, the error branch and the cache key —
four of the seven, gone.

**Same name, both sides.** The other three go with the API layer between them. `getInvoice({
id })` calls a function on the server and fetches an endpoint in the browser, under one name;
the build GENERATES the client from the same handler, so the route, the wrapper and the
hand-synced type are not written twice and cannot drift.

**And for machines.** The handler that serves a page already carries an address, a method,
argument and result schemas, and a description — which is everything an OpenAPI operation, a
tool definition and a command need. So the build derives those three from the same route table
it derived the browser's client from: ONE HANDLER, FOUR SURFACES. Exposing an app to an agent
is not a second API to build and keep in step; there is no second artifact to keep in step at
all. This is the claim no framework built for humans alone can make, and it is the one to lead
with where the audience knows what an MCP server costs to maintain.

# Who it is for

* An author building an app where things CHANGE — loading, reloading, streaming, failing.
* A team that already pays the cost of an API layer between its own two halves.
* Anyone who has to expose one capability to more than one kind of caller — a person, a
  model, a generated client, a script in CI.

# Who it is not for

| | Why |
| --- | --- |
| A static marketing site | It renders one, but nothing here earns its keep if nothing on the page changes |
| Gradual adoption into an existing app | The page files (`index.abide`, `<name>.abide`), `layout`, `error`, and the `.server.ts` files, an `rpc` among their exports, are the mechanism, not a convention. There is no partial mode |
| A team that wants to swap the runtime | abide is Bun and web standards deliberately, and uses Bun's APIs rather than abstracting over them |

Saying these out loud is part of the positioning, not a disclaimer to bury. A framework that
claims to fit everything is read as fitting nothing.

# Load-bearing claims

Every claim below runs in the published `@abide/abide`, and the tests a docs page shows rerun most of them —
see Status. The right-hand
column is the CLAUSE each claim rests on, which makes it a design commitment rather than copy: if
the rule changes, the claim goes with it. `docs/RULEBOOK.md` is the source and this column cites
it by number, so where the two disagree the rulebook is right and the claim is stale.

| Claim | Rests on |
| --- | --- |
| **Call a server function from a page.** No fetch, no client. | 16.28, 16.29 — the client module is GENERATED rather than shaken out of the server's, and importing a `.server.ts` file is a compile error. 16.11, 16.4 — a page's render-time read goes through the same handler a browser calls, so there is one call rather than two paths |
| **One handler, four surfaces.** A page, an OpenAPI operation, an MCP tool, a CLI command. | 20.1 — all four DERIVED from the route table, so none can describe a handler that does not exist. 38.9 — the CLI derives from the same table. 20.2, 20.3, 20.4 — `clients` withholds a surface and is not access control |
| **One type back.** | 1.1 — every producer hands back `Reactive`. 11.2, 16.4 — the keyed forms hand back a factory you call with its arguments first |
| **Same name, both sides.** | 16.4, 22.2 — a name resolves on either side. 23.7, 23.8 — each side answers from what it has. 22.1 — and where one genuinely cannot it throws rather than no-opping |
| **Reaching loads it.** | 1.7, 1.8 — reaching a value starts the work it is for, and a second reach joins the standing work. 11.4, 11.5 — a keyed entry is computed when its key is reached, and an unkeyed derived value reruns when what it read moves. 11.6 — `ttl`, `invalidate` and `refresh` are a keyed value's ways back. 41.7, 41.13 — the browser's read is answered by what the render already fetched |
| **It does not block.** | 2.1 — a read returns what it has, and never awaits. 2.10 — `s.peek` answers where nothing has landed yet. 3.4 — a busy value with nothing to serve opens a sink and the hole fills. 11.21 — that reaches a derived value |
| **A refusal is a value.** | 15.1, 15.2, 15.6 — declared, structural, and landing in the `Failures` of the value that produced it. 4.9, 4.10, 4.11 — a refused write keeps the last accepted value on screen beside the message |
| **The schema is the type.** | 19.9, 19.10 — derived from the annotation and the argument defaults. 19.11 — where inference cannot reach, the schema WIDENS rather than the file being refused. 16.26 — a shape rides on the `Reactive`. 38.3 — `abide check` reports on the `.abide` line |
| **Bun and web standards, not a wrapper over them.** | 22.2 — `cookies` is one name on both sides, a jar shaped like Bun's own `CookieMap`. 36.1 — the port is read from the environment rather than from a config of ours. 17.1, 16.36 — handlers speak `Values`, `Request` and `Response` |

# What we do not say

The measurement discipline in `CLAUDE.md` is a brand asset, not an internal rule. It is what
lets the claims above be short. Breaking it once makes every other claim a guess.

| Do not say | Until |
| --- | --- |
| Fast, faster, zero-cost, no overhead | There is a RATIO against hand-written code in the same substrate. Absolute milliseconds from a DOM emulator describe the emulator |
| A bundle-size number | The number is measured on a build, not estimated |
| Production-ready, battle-tested, stable | Something is in production |
| A comparison to a named framework | The comparison has been run on the same input, in the same engine, with the work counted — not just the wall clock |
| "Magic", "black box", "it figures it out" | Never. abide is transparent on purpose: every name is imported, no type is invented, and the compiled output is readable. Magic claims the opposite of the product |
| "It just works" | An example is adjacent. The code underneath makes it a demonstration rather than a promise; alone it is the one claim a reader cannot check |
| "Deletes", "kills", "no more X" | Never as the HEADLINE. Offer first and contrast second — "Call a server function from a page. No route, no fetch, no client." An absence is evidence for something already offered, never the offer itself |

**Today the honest frame is an EARLY PRODUCT.** Everything the claims above describe runs, in a
package anyone can install, and the tests the docs show rerun it. What is not there yet is anybody's
production — so the rows above that wait on one still wait. Say so; being early in public is only
a liability if the copy pretends otherwise.

# The world a page's Tests are set in

An EXAMPLE is set in no world but its own few lines. It is the smallest file that proves its point,
and it runs: the file shown is the file mounted beside it (40.31), so it carries its own data and
nothing else.

A page's TESTS are a tiny product, and a product needs a world. The docs have ONE: a CRM, the example
app at `packages/dogfood/examples/crm`, which a reader can download and run whole. A test case on a
page is a few lines of it — a contact loaded per id, a deal saved, a feed that grows — rather than a
situation invented at the moment of writing.

A CRM is the ordinary case, and that is the point: records loaded per id, forms over them, saves
that can fail, fields not everyone may see. What a CRM does not obviously have, it grows a feature
for — an activity feed is its live channel, a pipeline is its cached and patched list, an assistant
is its surface for machines.

**A pattern is a problem the app has, not a name the framework has.** "The record you are editing
gets reloaded under you" is a pattern, and it is what a test is named for. "A write to a derived value
stands until the next recompute" is the clause it lands on, and the clause is in the page's Rules.

| CRM feature | Patterns it has | Where they land |
| --- | --- | --- |
| Contacts and their profile | Reopening a contact you already opened · a phone stored raw and shown formatted · your unsaved edit wiped by a reload · a save button that has to know in-flight from first-load | a keyed `memo`, `transform`, a write to a derived value, `busy` against `ready` |
| Deals and the pipeline | A list that must not refetch because you sorted it · a total that follows its filter · a figure three tiles want and one load answers · a search that fires per keystroke | an unkeyed and a keyed `memo` body, `global`, `debounce`, `patch` |
| The activity feed | A feed that grows without being rebuilt · one update every open tab sees · a summary streamed as it is written | a channel, `patch`, an async generator handler |
| Companies, accounts and operations | A page per company · a field only some users see · a server an operator has to watch | routes and layouts, `principal`, `log`, `health` |

**Why one world.** Tests drawn from several worlds make the reader enter a new world per test while
the thing being held is the same one throughout, and tests from one app read as one app however the
reader moves between pages.

# What an example has to prove

**An example exists to prove its point, and everything in it is there for that: the code, what is on
screen, and the words a reader reads.** These are the rules an example is written to and reviewed
against, whichever section it is in. An older example that breaks one is out of date, and is not a
precedent.

Which examples a page has:

1. **It shows what the name is for.** A reader would reach for this name to do this, and a plainer
   one would not do it. A `watch` that copies one value into another shows a derived value written
   the long way; a `watch` that sets a timer shows `watch`.
2. **No two make one point.** Where two have the same press and the same result, one of them goes.
3. **It never makes a name look required where it is not.** Where a plain way works, the page shows
   the plain way, and the name is shown on what only it can do: `list.push` on an array, then
   `patch` on a `Set`.
4. **A page covers everything its name does that a reader would reach for, and nothing that has a
   page of its own.** What is neither is in the page's Syntax and Rules.
5. **One idea is one page.** Two pages a reader cannot tell apart are merged.

The order they come in:

6. **Nothing leans on a thing not yet introduced**, among a group's pages or a page's examples. This
   orders them; it does not let a page say "above".
7. **The plain case is first**, and each example after it adds one thing.

What is in the frame:

8. **As few controls and readouts as the proof takes.** One of each is the usual number. A second
   control is there where the contrast is the proof: `set.add(…)` beside `set.patch(…)`.
9. **Names are bare, and a readout is one line.** Count, Value, List, Item, First and Second; a
   control says what it does; `Count: 1`. A control whose press runs what the example teaches is
   labeled with that code, in a `<code>`: `refresh({ tags: ['clock'] })`, `count += 1`. One that only
   sets the scene keeps a word: Next, Hide, Show. The line over the frame names a long call by its
   name alone: `set.patch`. No story, no card, and no markup or style that is not part of the proof.
   Content is there where the proof is made of it — a lightbox has photos, and a counter has a number.
10. **The reader works it from inside.** What sets it going is a control of its own, never loading
    the page again.
11. **What it does is seen inside it.** An effect lands within the frame, where the reader is looking.
    A line whose value loads is marked `aria-busy={value.busy()}`, which draws the frame's spinner: a
    press that loads shows something at once. The load happens on the press, never at mount or from the
    cache.
12. **The work counter (40.42) is there only where the work is the point.**

What is written over it:

13. **The heading names the one thing it shows**, and the option where the example adds one ("Move
    several items together with `multiple`").
14. **One line says what to press and what happens**, in the frame's own words, and claims nothing
    the frame does not show: "Press Faster: Ticks speeds up", with nothing of the timer behind it. It
    is the only text between the heading and the frame, and the frame does not repeat it.

Before it is done:

15. **It has been pressed, in a browser, and did what its line says.** Compiling is not proof: an
    example can compile, run, and show something false.
16. **Its claim could have failed.** Take the name out of the code; if the frame looks the same, the
    example proves nothing.

An example with no frame — a `.ts` fence, a request, a command — is held to every rule here that
does not need one, and its code is run before its result is written beside it.

**AN EXAMPLE THAT DOES NOT LAND IS A DIAGNOSIS, not a writing problem**, and reaching for a rewrite
is how one gets polished through several drafts while staying wrong. One that proves nothing is
decoration, one that proves two things teaches neither (40.12), and one that proves it in forty
lines has buried the proof under the setup (40.13).

# Documentation structure

One part, looked up rather than read in order: a page per export an app imports, or per construct
it writes, grouped as REGISTRY groups them, and a prompt above every page that answers from them.

| | |
| --- | --- |
| A page | the name, what you use it for, where it is written and the side it runs on (40.36), then its Syntax, its examples, its See also, its Types, its Tests and its Rules, always in that order (40.9, 40.32), and a behavior's or an element behavior's Syntax is followed by its Styling, the selectors a stylesheet names its parts and states by (40.57); an example proves its point in its group's form — the markup and the CSS of a behavior, the work of a page about values, the answer of a handler, the output of a command (40.40-40.43, 40.45) |
| A guide | a page documenting no name: how the names of a group fit together — organizing a site, styling every behavior, a handler's surfaces, guarding the app, records and I/O, the assistant, an app's lifecycle — each claim shown running and every name linked to its own page (40.39). It is reached by its section's link in the site bar or a card in a gallery (40.54, 40.55). A gallery is the guide every section opens with, and it is pictures alone |
| A group | the pages of one KIND of name — a behavior, an element behavior, a helper, a middleware rung — listed on the home page with each page's description, in labeled runs where the group is long (40.37) |
| The prompt | the visitor's own Claude Code, answering from the pages, rendering the files, rows and clauses it names in the answer |

The home page lists every group and every page's description from `SITE`; the constraint on a
description is 40.20's. SOME OF WHAT IS BELOW IS GATED as well, in
`packages/dogfood/tests/coverage.test.ts`, `fences.test.ts` and `voice.test.ts` — the tests are the
list, an enumeration here being a second copy of them that nothing reruns. A rule here that turns
out to be checkable belongs in a test rather than in prose; what stays is what only a reader can
decide.

* **A page is one name; it does not survey a topic.** Its examples are the behaviors that name
  takes, each one a reader would reach for. A behavior that matters gets an example; the rest are the
  Syntax rows and the Rules, which the page renders from REGISTRY and RULEBOOK without a word written
  for them.
* **The page is the reference; the example is the one thing written for it.** A reader who wants
  the signature has the Syntax, one who wants the guarantee has the Rules, and one who wants to see
  the guarantee kept has the Tests. Prose that restates any of the three is a second copy.
* **A page's DESCRIPTION is what the home page says about it.** 40.20 is the constraint and also
  the test: the description is what a reader uses the name FOR, rather than what its first example
  happens to show.
* **A page reads on its own.** A reader arrives from the index, a search or an answer, so nothing on
  a page leans on another page having been read first: a name another page documents is in See
  also, and "above", "earlier" and "next" name nothing.
* **An answer is the docs, not a second voice.** The prompt answers from the pages and renders what
  they already hold — a file, a row, a clause — rather than describing it again, so what a reader is
  shown in an answer is what a page shows and its tests rerun.

* **A page's title is its name.** A reader looks `keyLabel` up by `keyLabel`, so a page documenting
  an export is titled with it (40.8) and its nav label is the same name. A construct page is titled
  for the construct — "`{#if}`, `{#for}` and `{#try}`" — and its nav label is the one or two words
  a reader scans a sidebar for, words they ALREADY OWN rather than ours or another framework's:
  "Control flow". The problem the reader is solving is the description.
* **A label stands alone.** A nav label, a panel name and a heading are read with no sentence
  around them, so each carries its own subject. "By name" and "On change" are fragments waiting
  for a noun the reader does not have; "Values by name" and "On value change" are not. This is
  the heading rule extended to every label met out of context, and it is stricter — the pronoun
  check passes a fragment with no pronoun in it. Only the common shape is GATED — a
  preposition and a single word — and a fragment built another way is still a review question.
* **If a section exists because pages were left over, split it.** Two one-line sections beat
  one section named after nothing they share.

# Vocabulary

The words are the product. A reader who learns one of these should not meet a synonym for it
three pages later.

| We say | Not | Because |
| --- | --- | --- |
| reactive value | container, store, atom, signal, observable | The type is `Reactive` and the prose word is "reactive value" — one word family at two registers, which is why nothing needs a separate noun for the thing as against its current value. Vue's `reactive()` is a transparent proxy rather than something you read with a call; the collision is accepted because every alternative is owned too and none of them is more precise. The ban is on the reader-facing NOUN — `signal` stays available for the internal mechanism a probe or a selection holds |
| handler (noun), declare (verb) | declaration, hook | `hook` is taken — `onStart`, `onStop`, `onConfig` are abide's lifecycle hooks — and "a declaration" names the JavaScript statement — a `const` or a `function` — rather than the handler it binds. You DECLARE a handler with `rpc` |
| channel | room, topic, feed, subscription | A reactive value holding an array that the system keeps sending to everyone connected — presence, progress, a price, messages, log lines. "A reactive value is state your code has; a channel is state the system keeps sending to everyone connected." It is a word for that use and not an API name: a `reactive` over an array is the value, and a `patch` that appends is what reaches every subscriber (18.11). A ROOM promised a membership a channel does not have, and a FEED promised one publisher. `channel` is not the logger's word: a log line is written under a NAMESPACE, the word the `DEBUG` grammar already uses |
| refusal, failure | error (as the noun for a declared answer) | An error is what went wrong unexpectedly — `onError`'s subject, and what `s.error()` hands back. A refusal is a declared answer with a name and data, and `refuse` / `refuse.named` are how one is spelled. The API keeps `error` where it means the first thing; prose keeps `refusal` where it means the second |
| middleware, rung | onion (as a noun for the mechanism) | `middleware` is the API and a rung is one layer of it. "Onion" describes the ORDER and is worth reaching for only where the order is the subject |
| reactive value | state (as a kind of value) | `reactive` holds a value or, given a body, derives one, and `memo` keeps what a function answered per args; the by-name rule, the probes and `Reactive` reach every value either hands back. Where the kind matters it is said by what the value has — a value the scope owns, a derived value, a keyed value, a channel — and calling a derived value or `route.url` "a state" made the by-name guide read as a rule about one of them |
| selection | group, set, query, batch | What `busy`, `refresh` and `invalidate` take — one value, one keyed value, or every entry carrying a tag. A selection names entries; it does not run a query over them |
| probe | flag, status boolean | `busy()`, `ready()`, `error()`, `issues()` — what a probe will not do is 3.1, 3.2 and 3.14 |
| sink, hole | placeholder, suspense boundary, slot | What 35.7 defines. TWO REGISTERS OF ONE THING, the way `Reactive` and "reactive value" are: the SINK is the mechanism and the HOLE is what a reader sees, so "opens a sink; the hole fills" is one sentence about one thing. `slot` is `<slot/>` and nothing else — a value's position in text is a text position — and a `<slot/>` takes CHILDREN, never "holes" |
| adoption, adopt | wrapping, proxying, unwrapping, transparent forwarding | A body returning a `Reactive` ADOPTS it, per 11.13 and 11.15, so the outer is always its own `Reactive` and every option applies to itself. What mirroring carries and what delegation carries are different halves, so "forwards" names the one it is not |
| production | value, message, chunk, item (as the general noun for what is retained) | What the rulebook's Terms table defines. `Produced` is the separate word for what a producer YIELDED, which on a stream is a chunk and is not a production. A `memo`'s `ttl` is the life of an entry rather than of a production, and reaching for any of the four as the general noun breaks the unit rule |
| seed buffer | sink, hydration data, embedded state | The seed buffer is how DATA reaches the client, by answering the client's own request; a sink is a hole in the MARKUP a late value fills. Two mechanisms, two lifetimes, and a document carries no copy of any answer |
| claims, principal, session | any one of the three for another | THREE THINGS. CLAIMS are the proof and the only thing in the cookie; the PRINCIPAL is what `onPrincipal` resolved that proof into, and is PUBLIC by definition; SESSION is app data addressed by what the claims identify, behind an ordinary handler. Collapsing them to "session" puts something that grows into a cookie. `caller` is a fourth and none of them — a handle for WHICH BROWSER, carried whether or not anyone authenticated |
| surface | client, target, integration | `ui`, `openapi`, `mcp`, `cli` — one handler spoken in another vocabulary, and what `clients` withholds |
| seam | layer, boundary | a `.server.ts` file — an import edge the build enforces, everything else being both sides |
| SSR (on a chip), rendered on the server (in body copy) | server-rendered, server-side rendering | One concept at two registers, the way `Reactive` and "reactive value" are. A page's chips say `SSR` beside `browser` for markup the server renders into the page's HTML and does not run as server code, apart from a `server` chip, which is code that runs there; a sentence says "rendered on the server" and never the acronym |
| both sides | isomorphic (in body copy) | *isomorphic* is the headline word and stays in the statement; every page after it says "both sides". A third spelling is the drift this table exists to stop |
| by name | auto-tracking, magic reactivity | Reading `count` in a template IS `count()`; the sugar is over the explicit form, never instead of it |
| tracked / subscriber | either for the other | TWO REGISTERS OF ONE MECHANISM, the way sink and hole are. TRACKED is a property of the POSITION — whether a read there is captured at all, which is what REGISTRY's Tracking table answers. A SUBSCRIBER is the edge a tracked read registers. They come apart at exactly one place and it is load-bearing: on a server a render read IS tracked and registers NO subscriber, there being no rerender to feed — which is why a watch runs once there, and why an eager trigger is bounded by subscribers rather than by what is tracked |
| subscriber | on screen, displayed, visible | What decides whether an EAGER trigger loads: anything reading the value into the output — the template showing it, or a derived value that is itself subscribed. "On screen" is the common case and therefore reads as the rule, so it is wrong for exactly the case that matters, a derived value nothing renders directly. The distinction is what 7.11 and 13.7 are written over, and it cannot be said in the loose vocabulary |
| name (verb), for identifying WHICH ONE | name as the general-purpose transitive | A heading names its subject, an anchor names a line, a selection names entries — the verb carries identification, and reaching for it as a catch-all empties it. "Neither button names anything" was trying to say neither button REPEATS a cache key; "naming reaches anything" was trying to say an EXPLICIT ARGUMENT does. Where the sentence means repeats, passes, declares, holds or points at, that is the word, and the sentence gets shorter |

**abide is lowercase**, in prose and in the wordmark, including at the start of a sentence.

# Voice

* **Show, do not argue. The example is the evidence.** Make the claim in as few words as it
  takes, then go straight into code that proves it with as few concepts as it can.
  A reader who can check a claim in two seconds holds it; one who is asked to follow an
  argument is still deciding. This is the strongest form of "claim, then evidence" and the
  default — reach for prose evidence only where no example fits. The page's Tests are the
  workspace's own test cases for the same behavior, which is what keeps an example evidence
  rather than illustration.
* **Three layers reach an example, and each says a thing the others cannot.** The HEADING names the
  one thing shown. The LINE under it says what to do and what happens. The FRAME, or where there is
  none the code, is the proof. "What an example has to prove" holds each to its rules. A fourth
  voice restating any of them is the layer that keeps getting written: a heading saying a derived
  value reruns when what it read changes, then a sentence saying reading is what subscribes, then
  code whose comment says the total follows the seats — three ways to say it before anything had
  been shown.
* **Second person, imperative.** What *you* write, what *it* does. "You write one instead", not
  "an author writes one instead".
* **Say it plainly. The instruction is the shortest a claim comes in.** "Set `ttl` to keep it
  longer" against "A life past that is a duration you name, and it is the same option wherever
  the value came from" — same fact, and the first is checkable in the time it takes to
  read. THE TEST IS NOT THE GERUND: "Reading loads a value" is a CLAIM about the system, its
  subject is a gerund, and it is one of the shortest sentences here. TWO SHAPES COST, and both
  defer the verb. A NOMINALIZED INSTRUCTION makes the reader convert it before they can act —
  "Building the value outside the call and passing it in is what makes this go wrong" is "Do not
  build the value outside the call and pass it in". A CLEFT — "X is what does Y" — buys
  contrastive emphasis the plain verb already carries: "Reading is what loads it" is "Reading
  loads it", and the four words are the stronger claim. Name the verb they would type and the
  noun they would type it on. Where a second fact is owed it is a SECOND SENTENCE — "Every reactive
  value takes one" — never a clause hung off the first, because the two facts are then read at
  the same weight instead of one being smuggled past.
* **Primitives, not plumbing.** The feeling to reinforce is weightlessness: the isomorphism and
  the concerns are compiled away, and what is left in the file is the thing the author meant.
  Every page should leave a reader with fewer moving parts than they arrived with.
* **Transparent, never magic.** Weightless is not opaque, and that distinction is the product.
  Every name is imported — `import { reactive, route } from '@abide/abide'` — no type is invented,
  and the compiled output is readable. Say what it removed, never that it handled it.
* **Name the noun, then the property that makes it worth having.** "Refusals that carry
  typed data" beats "saying no in a way the caller can use". A euphemism is longer than the
  noun AND vaguer: it costs the reader who knows the word and does not help the one who does
  not, because the noun gets defined in the body anyway. This is not the same rule as
  problem-shaped — a heading can be problem-shaped and still be a riddle.
* **A heading carries its own subject.** Someone arriving from the on-this-page list or a
  search result has no previous section. "Whether it has landed" is a pronoun with nothing to
  refer to; "Probes: `busy`, `ready`, `error`, `issues`" is not.
* **A heading that ENUMERATES names the whole set.** The line above is the shape a reader scans
  for, and that is exactly what makes a partial one expensive: it reads as the complete list, so
  a name left out of it is a name absent from the one line anybody checks. This rule was written
  because the example beside it was wrong — the probes heading named four and its table listed
  six, in the page and in this file, for as long as both had existed. Name every one, or make the
  heading a claim and let the table be the list.
* **The code under a heading answers that heading.** A section about `.abide` sugar showing a
  `.ts` file, or a section about the shape of a keyed value showing its `tags` option too, reads
  as two subjects and teaches neither. Write the lines the heading is about, and give the
  second subject a heading of its own.
* **A heading names what an author WRITES, not a type they have not met.** "A `Transformer`
  normalizes a value" is the type of an option spelled `transform`, so the reader scans for a
  word that is not in their file. Name the property, then introduce the type under it. `Reactive`
  and `Accepted` are fair — nothing else is spelled those.
* **A heading may not state an absolute the page then qualifies.** "A read never awaits" was
  false two sections above the section on awaiting the value itself, and the reader who believes
  the heading is the one the page then contradicts. Say "by default" in the heading and put the
  qualification under it.
* **A heading belongs to its page's subject.** On a page about caching, "A body that takes args
  is a keyed value" is about the factory; "A keyed value's cache is one entry per args key" is
  about the cache.
  Same fact, and only one of them answers why the reader is on that page.
* **A claim with no code beside it links out rather than being made.** Where the page does not
  demonstrate it, name the API in one clause and point at the page that does — "`invoice.refresh()`
  reloads. See Loading states." Prose evidence is for costs, which makes them credible.
* **Name the cost.** Every real trade gets said out loud — the seams are all-or-nothing, a
  `GET` that writes is reachable cross-origin, `config()` cannot be imported in a browser. Naming costs is
  what makes the claims believable.
* **One concept, never stacked prerequisites.** A page introduces its one primitive and links every
  other it depends on, so it reads from any entry point. `registry` in its `SITE` entry is the one
  REGISTRY section it carries, so what it owns is checkable rather than remembered.
* **No exclamation marks. No "simply", "just" or "easy" in front of an instruction** — "just
  add", "simply call" is the construction that makes a reader feel stupid when it does not
  work. "It just works" is a claim about the RESULT and is allowed with an example under it.
* **Problem-shaped, not capability-shaped.** Not what it can do — what an author uses it to
  solve. Every TOPIC page is titled this way, and marketing follows the docs. An overview routes
  and a reference page enumerates, so each is titled for what it holds instead.

# Visual identity

The full token set is `packages/dogfood/src/ui/app.css`; it is the source, not a copy.

| | |
| --- | --- |
| Ground | A deep green-black in dark, a cool paper in light. Calm and technical — never black-with-a-neon-accent — `--color-paper`, `--color-ink`, `--color-muted` |
| Signal | Teal. Links, active nav, the BOTH-SIDES spine — `--color-signal` |
| Headings | Terracotta. Warm against a cold palette, and deliberately NOT the amber below — `--color-heading` |
| Amber | The SERVER side — the spine, and the response arrow beside it — `--color-warm` |
| Blue | The BROWSER side, the same way — `--color-cool` |
| Type | Space Grotesk for headings, IBM Plex Sans for body, IBM Plex Mono for code, captions and status |

A snippet renders in a 44rem column at 12px mono — about 81 characters before it scrolls. Past
that a sample is a thing to scroll rather than a thing to read, so the width is a property of the
SOURCE rather than of the block. **The number is the formatter's**: `coverage.test.ts` reads
`printWidth` out of `bunfig.toml`'s `[fmt]` rather than restating it, because the copy that restated
it drifted and broke. What the check is FOR is the lines `bun fmt` does not wrap — a markdown fence,
a `.abide` template's markup — never a second opinion about how wide a line should be.

**Every length is a multiple of .25rem** — padding, gap, margin, width, height, inset, font-size,
line-height. The exceptions are the three things that draw a LINE rather than occupy space: a
border, an outline and a shadow, which are hairlines at any type size. Letter-spacing is exempt for
the same reason in the other direction — tracking is a ratio of the type it tracks, so it is em.
The type lands on four steps: .5rem for a micro label, .75rem for chrome, code and captions, 1rem
for prose, and 1.25rem and up for headings and stat values.

**A TIP is the documentation's own voice.** Teal-washed, with a mark on it, and it means the same
thing wherever it appears: an aside in prose, written `> [!TIP]`, and an annotation the
documentation adds beside something a reader is looking at.

A stub marker takes `--color-muted`. It marks an ABSENCE, so it takes the ground's own recessive
tone rather than a reserved color, and it goes when its page is written — which is why it has
no row here to inherit.

**The signature is the code-block spine.** Every snippet of SOURCE carries a colored edge and a
caption. THE EDGE IS THE SIDE AND THE CAPTION IS THE SYNTAX, and they are two facts rather than
one: `.ts · browser` says which of the two spellings is on screen and where it runs, where
`browser` alone said only the second and left a reader guessing between a name read by name and
`s()` — which are the two forms this whole design is about. A file path says both by itself.
Three colors over four seam words: `shared` and `abide` are BOTH SIDES, the seam deciding it
rather than the extension, so a module that is not a `.server.ts` takes the same edge a `.abide` file does. A block
that is not source — a shell transcript, a directory tree — carries no language and no caption,
having no side to name. A caption showing part of a file says so: `— excerpt`, because an address
a reader cannot open is a claim, and one that contradicts the same address on another page is a
claim that has already broken. It is the framework's central idea made visible, and it is the one
device to keep wherever the brand appears.

An example is written on its page or beside it, so it carries a bare side word and never an address
(40.14): a path on code nobody can open is a claim. A page's Tests name a real file and a line in it, and their
caption, language, `— excerpt` and color are all DERIVED from the address (40.17) — so a test case
cannot claim a seam its path contradicts, and one that drifts from its file fails the page as it
renders rather than the reader (40.18).

# Status

| | |
| --- | --- |
| Real today | `@abide/abide` on npm — the compiler, the rendering runtime, the server, the transports and the `abide` CLI — beside `@abide/harness` and `@abide/bridge`; `docs/REGISTRY.md`, `docs/RULEBOOK.md`; and the documentation site, whose example app passes its own tests |
| Not yet | Anybody's production, and a comparison to a named framework run on the same input in the same engine |
| Therefore | A claim above is phrased as something a reader can run, and the example and the test beside it are the proof. The rows of What we do not say that wait on production or on a comparison still wait |
