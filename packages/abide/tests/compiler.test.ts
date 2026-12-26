import { afterAll, expect, spyOn, test } from 'bun:test'

import { emitClient, parseAbide } from '#compiler'
import { HOOK_NAMES, hookCalls } from '#compiler/hookCalls.ts'
import { projectShadow } from '#compiler/projectShadow.ts'
import type { TemplateNode } from '#compiler/TemplateNode.ts'
import { renderDocument } from '#server/render.ts'
import { attributeText } from '#shared/attributeText.ts'
import { escapeStyleValue, escapeText } from '#shared/escapeText.ts'
import { safeUrl } from '#shared/safeUrl.ts'

import { servedModules } from './servedModules.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'
import {
    clientOf,
    closeTyped,
    inlineBuild,
    namesRead,
    refusal,
    serverOf,
    typed,
} from './typed.ts'

afterAll(closeTyped)

// Which of `names` the checker found bound to a `Reactive` at the top of `script`.
const declared = async (script: string, names: string[]): Promise<string[]> => {
    const { file, answer } = await typed(
        `<script>${script}</script>${names.map((name) => `{${name}}`).join('')}`,
    )
    return namesRead(file, answer)
}

const PAGE = `<head>
    <title>{title}</title>
</head>

<script>
const title = 'abide'
const danger = '<img src=x onerror=alert(1)>'
</script>

<h1 class="title">{title}</h1>
<p>hello</p>
<p>{danger}</p>
`

test('a file splits into its script, its style and its template', () => {
    const file = parseAbide(
        `<script>const a = 1</script><style>p{color:red}</style><p>x</p>`,
    )
    expect(file.scripts).toEqual(['const a = 1'])
    expect(file.styles).toEqual(['p{color:red}'])
    expect(file.template).toHaveLength(1)
    expect(file.template[0]).toMatchObject({ kind: 'element', tag: 'p' })
})

test('an attribute is parsed with and without a value', () => {
    const file = parseAbide(`<input required name="n"/>`)
    expect(file.template[0]).toMatchObject({
        kind: 'element',
        tag: 'input',
        attributes: [
            { name: 'required', value: '' },
            { name: 'name', value: 'n' },
        ],
    })
})

// 33.17 — a whitespace run carrying a newline and no space or tab is dropped wherever it stands.
// 33.18 — one carrying indentation too is dropped at the ends of a body, where it is the author's
// layout rather than a space the document asked for.
test('formatting whitespace is dropped and a real space is kept', () => {
    const file = parseAbide('<p>\n<b>a</b>\n<i>b</i>\n</p>')
    const children = (file.template[0] as { children: unknown[] }).children
    expect(children).toHaveLength(2)

    const spaced = parseAbide('<p><b>a</b> <i>b</i></p>')
    const kept = (spaced.template[0] as { children: { kind: string }[] })
        .children
    expect(kept.map((c) => c.kind)).toEqual(['element', 'text', 'element'])
})

// 33.17, 33.18 — WHITESPACE IS HTML'S ASCII WHITESPACE, and a no-break space renders: a run holding
// one beside a newline is text, at the ends of a body or between two nodes. THE REVERT: ask
// `collapseWhitespace` `text.trim() !== ''`, which strips U+00A0; the div reports 0 children and the
// run between the paragraphs is gone.
test('a run holding a no-break space is text, not layout — 33.17, 33.18', () => {
    const between = parseAbide('<p>a</p>\n\u00a0\n<p>b</p>').template
    expect(between.map((node) => node.kind)).toEqual([
        'element',
        'text',
        'element',
    ])
    const alone = parseAbide('<div>\n\u00a0\n</div>').template[0] as {
        children: unknown[]
    }
    expect(alone.children).toHaveLength(1)
})

// 32.1. THE REVERT: emit `String(...)` in place of `escapeText(...)` in `emitComponent`. The
// rendered document then carries 1 live `<script>` span where 0 is due, and this test reports
// `<script>alert(1)</script>` against the escaped form. Not installable — the call is written
// into the emitted source — so the number lives here, per `harness/gate`'s own provision.
test('an expression slot is escaped', async () => {
    const emitted = await serverOf(
        `<script>const t = '<img src=x onerror=alert(1)>'</script><h1>{t}</h1>`,
    )
    // The checker proves `t` a string, so the slot is escaped as it stands (14.2).
    expect(emitted).toContain('__escapeText(t)')
    expect(emitted).not.toContain('String(t)')
})

test('escapeText rewrites only what a parse would read', () => {
    expect(escapeText('<script>alert(1)</script>')).toBe(
        '&lt;script&gt;alert(1)&lt;/script&gt;',
    )
    expect(escapeText('a & b')).toBe('a &amp; b')
    // The clean string is returned as it arrived — the fast path, and the common slot.
    const clean = 'nothing to do here'
    expect(escapeText(clean)).toBe(clean)
    expect(escapeText(null)).toBe('')
})

// 32.20 — a scheme outside `SAFE_SCHEMES` is dropped. THE REVERT: return the value unconditionally from `safeUrl`; the emitted markup then
// carries 1 `javascript:` href where 0 is due, and this test reports it.
test('an unsafe url scheme is dropped and a relative reference is kept', async () => {
    expect(await serverOf(`<a href="javascript:alert(1)">x</a>`)).not.toContain(
        'javascript:',
    )
    expect(await serverOf(`<a href="/docs">x</a>`)).toContain(
        JSON.stringify('<a href="/docs">'),
    )
    expect(await serverOf(`<a href="https://example.com">x</a>`)).toContain(
        JSON.stringify('<a href="https://example.com">'),
    )
})

// 32.20's set includes `blob:` and `data:` — an image a page drew itself, or one inlined, is the
// src an <img> or an SVG <image> shows it through.
test('a blob: or data: url is kept', () => {
    expect(safeUrl('blob:https://example.com/0f3c')).toBe(
        'blob:https://example.com/0f3c',
    )
    expect(safeUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
        'data:image/png;base64,iVBORw0KGgo=',
    )
})

// 32.20's set includes `abide-bridge:` — a pairing's `link` (44.40) is what the visitor opens, and
// written empty it opens nothing. THE REVERT: take it out of `SAFE_SCHEMES`; the link comes back ''.
// Only that scheme: another custom one is still dropped.
test('an abide-bridge: pairing link is kept, and no other custom scheme', () => {
    const link = 'abide-bridge://pair?site=https%3A%2F%2Fexample.com&code=abc'
    expect(safeUrl(link)).toBe(link)
    expect(safeUrl('ABIDE-BRIDGE://pair?code=abc')).toBe(
        'ABIDE-BRIDGE://pair?code=abc',
    )
    expect(safeUrl('vscode://file/etc/passwd')).toBe('')
    expect(safeUrl('abide-bridgex://pair')).toBe('')
})

// The client bundle is the point of this stage: a static page ships no runtime. THE REVERT: emit
// an unconditional `import '@abide/abide/runtime'` in `emitComponent`; this test then reports 1 runtime
// import where 0 is due, and the byte count of the runtime lands on every static page.
test('a static page emits no client runtime import', async () => {
    const emitted = await serverOf(PAGE)
    expect(emitted).not.toContain('@abide/abide/runtime')
    expect(emitted).toContain("from '@abide/abide/server/runtime'")
    // And a page with no slot at all imports nothing: an emitted module carrying an import
    // nothing calls is a name an app's own tooling reports as unused, in a file nobody wrote.
    expect(await serverOf('<h1>static</h1>')).not.toContain('import')
})

// CLAUDE.md, "seams and imports", and the comment in `src/server/index.ts`: the compiler is not
// reachable through the public server specifier.
test('the compiler is not reachable from the server seam', async () => {
    const server = await import('#server')
    // THE WHOLE ISOMORPHIC SURFACE CROSSES, so the list is the shared seam's plus what the server
    // owns: `render` is 35.4's, `rpc` is 16.2's, `request`, `response` and `server` are
    // 22.1's, `createApp` is 42's, `onLauncher` is 38.80's, the hooks are 37's — `onError` among the
    // shared seam's, the server's own exported over the browser's (37.16), and `store` the same way,
    // the server's carrying `database` (8.25) and `redis` (8.31) beside the shared three, and
    // `passkey`, whose own carries `verify` (26.64) — `trace` is
    // 24's and `config` is 27's; `reachable` is 23's, `assistant` and `agent` are 44's, `login` is 26.51's,
    // `database` and `table` 47's and `onReport` 48's, and the guards, fetches and `job` 54's. What only emitted
    // code calls is on `server/runtime.ts`, not here.
    const shared = Object.keys(await import('#shared'))
    expect(Object.keys(server).sort()).toEqual(
        [
            ...shared,
            'assistant',
            'config',
            'login',
            'createApp',
            'database',
            'table',
            'job',
            'middleware',
            'authorize',
            'onConfig',
            'onHealth',
            'allowInstall',
            'onLauncher',
            'onAgentArguments',
            'onPrincipal',
            'allowRelease',
            'onReport',
            'allowSnapshot',
            'onStart',
            'onStop',
            'allowUpdate',
            'agent',
            'reachable',
            'readOnly',
            'render',
            'request',
            'response',
            'rpc',
            'server',
            'signedIn',
            'trace',
            'trustedIdentity',
        ].sort(),
    )
    // `store` is the server's over the shared one, and carries the two members only a server has.
    // THE REVERT: drop `export * as store` from `src/server/index.ts`; the shared three answer.
    expect({
        server: Object.keys(server.store).sort(),
        shared: Object.keys((await import('#shared')).store).sort(),
    }).toEqual({
        server: ['cookies', 'database', 'indexedDB', 'redis', 'web'],
        shared: ['cookies', 'indexedDB', 'web'],
    })
})

// 38.107, 38.108 — WHAT THE BUILD READS AS A HOOK CALL IS EVERY HOOK abide exports: `abide routes`
// lists them and the build refuses a stray `onLauncher` off `hookCalls`'s names. THE REVERT: drop
// `onHealth` from `HOOK_NAMES`; the list no longer matches what an app can call.
test('hookCalls reads every hook the server exports — 38.108', async () => {
    const exported: string[] = []
    for (const name of Object.keys(await import('#server')))
        if (/^(?:(?:on|allow)[A-Z]|middleware$)/.test(name)) exported.push(name)
    expect([...HOOK_NAMES].sort()).toEqual(exported.sort())
})
// A HOOK CALL ON A LINE OF ITS OWN STANDS AT THE TOP LEVEL after a line ending in a name, however
// that name is spelled. THE REVERT: test the line's last token against `[\w$]+`; the call after
// `const label = café` reads as not standing at the top level, the one after `cafe` as standing.
test('a hook call after a line ending in a non-ASCII name stands at the top level', () => {
    const after = (name: string) =>
        hookCalls(
            `import { onConfig } from '@abide/abide/server'\nconst label = ${name}\nonConfig(() => {})\n`,
        )[0]?.topLevel
    expect([after('cafe'), after('café')]).toEqual([true, true])
})

afterAll(removeTemporaryModules)

test('a compiled page renders as bytes into a shell', async () => {
    const module = `${temporaryModule({ 'Page.ts': await serverOf(PAGE) })}/Page.ts`

    const { default: Page } = await import(module)
    const shell =
        '<!doctype html><html><head><title>t</title></head><body></body></html>'
    let out = ''
    out += new TextDecoder().decode(await renderDocument(Page, shell))

    // 39.1, 39.3 — the head contribution is hoisted at compile time and lands in the document
    // head, not where it was written. THE REVERT: emit `<head>` into the body like any other
    // element; this test then reports the title at an index AFTER `</head>` where 1 before it is
    // due, and the browser gets a `<title>` it will relocate on parse.
    expect(out).toContain('<title>abide</title>')
    expect(out.indexOf('<title>abide</title>')).toBeLessThan(
        out.indexOf('</head>'),
    )
    // NOTHING IS ADDED TO THE DOCUMENT but the page's own region pair (41.9). The markup is what
    // the author would have written by hand, and the client finds its bindings by position rather
    // than by anything put there.
    expect(out).toContain('<h1 class="title">abide</h1>')
    expect(out).toContain('<title>abide</title>')
    expect(out).toContain('<body><!--[--><h1')
    expect((out.match(/<!--/g) ?? []).length).toBe(2)
    expect(out).not.toContain('data-a')
    // The escape is asserted on the RENDERED document, not on the emitted source: the
    // mechanism is what reaches a browser, and a grep for `escapeText(` passes against a
    // module that does not compile.
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(out).not.toContain('<img src=x')
    expect(out).toContain('<p>hello</p>')
    expect(out.endsWith('</body></html>')).toBe(true)
})

// 39.2 — a nested `<head>` would render inside the body, which is the silent wrong answer.
test('a head below the top level is refused', async () => {
    expect(
        await refusal(serverOf('<div><head><title>x</title></head></div>')),
    ).toContain('39.2')
})

// A DECLARATOR LIST BINDS MORE THAN ONE NAME. Only the first was read, so the second never
// reached the checker, never came back typed `Reactive<...>`, and lowered as WRITTEN — which
// renders the `Reactive` itself where its value was due, with nothing about the page saying so.
//
// THE REVERT: take the identifier after the keyword and stop. `b` disappears from the list below.
test('every name in a declarator list is declared', async () => {
    expect(
        await declared('let a = reactive(0), b = reactive(1)', ['a', 'b']),
    ).toEqual(['a', 'b'])
    // The comma inside an initializer is the initializer's own.
    expect(
        await declared('const a = reactive([1, 2]), b = reactive(3)', [
            'a',
            'b',
        ]),
    ).toEqual(['a', 'b'])
    // 31.17 — and a pattern's names are names too.
    expect(
        await declared('const { x, y } = { x: reactive(0), y: reactive(1) }', [
            'x',
            'y',
        ]),
    ).toEqual(['x', 'y'])
    // `let` inside a string is not a declaration.
    expect(
        await declared('const s = reactive("let z = reactive(1), w")', [
            's',
            'z',
        ]),
    ).toEqual(['s'])
})

// A `{#for}` HEAD SPLITS ON THE COMMA AT DEPTH ZERO. The one inside a destructuring pattern is
// the pattern's own, and splitting there makes the item `{ id` — which both emitters write
// straight into a parameter list, so the module does not parse.
test('a destructuring loop item survives the head split', () => {
    const block = parseAbide('{#for { id, name } of rows}x{/for}')
        .template[0] as { item: string; index: string; subject: string }
    expect(block.item).toBe('{ id, name }')
    expect(block.index).toBe('')
    expect(block.subject).toBe('rows')

    const pair = parseAbide('{#for row, at of rows key row.id}x{/for}')
        .template[0] as { item: string; index: string; key: string }
    expect(pair.item).toBe('row')
    expect(pair.index).toBe('at')
    expect(pair.key).toBe('row.id')
})

// A CLOSE TAG CLOSES WHAT IT NAMES. Popping whatever is innermost instead lets `</br>` end the
// `<p>` around it and a stray `{/if}` end the `<div>` around it, and every node after it then
// hangs outside the element the author wrote it in — a different document, rendered without
// complaint.
//
// THE REVERT: `if (stack.length > 1) stack.pop()` on any close tag; the case below then renders
// `<p><br></p>tail`. A stray `{/if}` is refused rather than dropped — 32.64, `blockTags.test.ts`.
test('a close tag closes what it names, and nothing else', async () => {
    const stray = await serverOf('<p><br></br>tail</p>')
    expect(stray).toContain('"<p>" + "<br>" + "tail" + "</p>"')

    expect(await refusal(serverOf('<div>{/if}<b>x</b></div>'))).toContain(
        'RULEBOOK 32.64',
    )
})

// A `<script>` IS A TAG WHERE THE PARSE REACHES ONE, and nowhere else. The blocks used to be cut
// out by an indexOf scan run BEFORE the template was parsed, which cannot tell a position from a
// position: the string literal below was lifted out of the expression and into component setup,
// moving the author's text from a data position into an executable one — and stripping it from the
// expression on the way, so the slot renders the wrong thing too.
//
// THE REVERT: cut `<script>`/`<style>` out with an indexOf pass over the whole source before
// parsing the template; this test then reports 1 script block where 0 are due, holding `boom()`.
test('a script tag inside an expression or an attribute is not a script block', () => {
    const inSlot = parseAbide(`<p>{ok ? "<script>boom()</script>" : ""}</p>`)
    expect(inSlot.scripts).toEqual([])
    expect(inSlot.template[0]).toMatchObject({
        children: [
            {
                kind: 'expression',
                source: `ok ? "<script>boom()</script>" : ""`,
            },
        ],
    })

    const inAttribute = parseAbide(`<p title="<style>x{y:z}</style>">a</p>`)
    expect(inAttribute.styles).toEqual([])

    // And a block the parse DOES reach is still the file's, wherever it stands.
    const nested = parseAbide(`<div><script>const a = 1</script></div>`)
    expect(nested.scripts).toEqual(['const a = 1'])
})

// A COMMENT AND A DOCTYPE ARE NOT TAGS, and there was no comment handling in the parser at all.
// THE REVERT: drop the `<!--` and `<!` cases and step over the `<` `readTag` refused; the comment
// below renders as the VISIBLE text `!-- todo -->`, the doctype as `!DOCTYPE html>`, and
// `<p>a < b</p>` silently loses its `<`.
test('a comment, a doctype and a bare < are not tags', async () => {
    expect(await serverOf('<div><!-- todo --><p>a</p></div>')).toContain(
        '"<div>" + "<p>" + "a" + "</p>" + "</div>"',
    )
    expect(await serverOf('<!DOCTYPE html><p>a</p>')).toContain(
        '"<p>" + "a" + "</p>"',
    )
    expect(await serverOf('<p>a < b</p>')).toContain('"<p>" + "a < b" + "</p>"')
    // One text node, not two: a browser merges adjacent text on parse and the markup walk places
    // what the browser will see.
    const run = parseAbide('<p>a < b</p>').template[0] as {
        children: unknown[]
    }
    expect(run.children).toHaveLength(1)
})

// AN UNCLOSED QUOTE ATE THE FILE, which is the one failure a reader cannot see in the output —
// the output is a document that parses. THE REVERT: hand back `end: source.length` from `readTag`
// where the closing quote is missing; this test then reports a `<div>` with 0 children and the
// whole remainder of the page dropped, with nothing thrown.
test('an attribute quote that never closes is refused', async () => {
    expect(
        await refusal(
            serverOf('<div class="card>\n<p>the rest of the page</p>\n</div>'),
        ),
    ).toContain('never closed')
})

// A DIRECTIVE ENDS AT A WORD BOUNDARY. `startsWith` has none. THE REVERT: read the arm with
// `rest.startsWith('if')`; `{:elseif b}` is then silently accepted as `{:else if b}` and
// `{:else ifValid}` renders under the subject `Valid` — a condition the author never wrote,
// deciding which of two arms a reader sees.
test('an else arm is told from a name that starts with if', async () => {
    expect(await refusal(serverOf('{#if a}x{:elseif b}y{/if}'))).toContain(
        '{:else if condition}',
    )
    expect(await refusal(serverOf('{#if a}x{:else ifValid}y{/if}'))).toContain(
        'not a control block',
    )
    const arms = (
        parseAbide('{#if a}x{:else if b}y{:else}z{/if}').template[0] as {
            branches: { subject: string }[]
        }
    ).branches
    expect(arms.map((arm) => arm.subject)).toEqual(['a', 'b', ''])
})

// THE `{#for}` HEAD SPLITS AT DEPTH ZERO AND OUTSIDE A STRING. THE REVERT: split on `/ of /` and
// `/ key /` with a plain regex; the subject below ends mid-quote at `names.filter(n => n !== "run`
// and the key becomes `me")`, which the emitters write straight into the row function.
test('a for head splits outside its string literals', async () => {
    const block = parseAbide(
        '{#for x of names.filter(n => n !== "run key me")}y{/for}',
    ).template[0] as { item: string; subject: string; key: string }
    expect(block.item).toBe('x')
    expect(block.subject).toBe('names.filter(n => n !== "run key me")')
    expect(block.key).toBe('')

    // A `{#for}` with nothing to iterate rendered zero rows forever and said nothing. 32.22 is an
    // ABSENT subject, which is a value; this is a missing one, which is a mistake.
    expect(await refusal(serverOf('{#for rows}y{/for}'))).toContain(
        'has no ` of `',
    )
    // And one with no item has no binding for the row. THE REVERT is the `item === ''` refusal in
    // `forBlock`: both emitters then write `for (const  of …)`, a module that does not parse.
    expect(await refusal(serverOf('{#for , i of rows}y{/for}'))).toContain(
        'names no item',
    )
})

// `key` IS A COMMON NAME, so it divides a `{#for}` head only after a token a subject ends on, and
// never before a `.`. THE REVERT: take the first `key` at depth zero after the `of`, whatever
// precedes it; `of key` then has no subject, `of a + key` ends at the `+`, and `of key.split('')` keys
// every row by `.split('')`.
test('a key in a for head is the separator only where it follows the subject', () => {
    const head = (source: string) => {
        const block = parseAbide(`{#for ${source}}y{/for}`).template[0] as {
            subject: string
            key: string
        }
        return [block.subject, block.key]
    }
    expect(head('row of rows key row.id')).toEqual(['rows', 'row.id'])
    expect(head('row of rows() key row.id')).toEqual(['rows()', 'row.id'])
    expect(head('row of byStage[key] key row.id')).toEqual([
        'byStage[key]',
        'row.id',
    ])
    expect(head('row of item.key key row.id')).toEqual(['item.key', 'row.id'])
    expect(head('letter of key')).toEqual(['key', ''])
    expect(head('letter of a + key')).toEqual(['a + key', ''])
    expect(head("letter of key.split('')")).toEqual(["key.split('')", ''])
    expect(head('letter of key key letter')).toEqual(['key', 'letter'])
})

// A MEMBER NAMED BY A KEYWORD ENDS THE SUBJECT TOO — the scanner reads `from` in `proposed.from` as
// `FromKeyword`, and only after `.` or `?.` is it a name (32.13). THE REVERT: `ENDS_SUBJECT` alone in
// `forSeparators`; every head below then folds `key tag.id` into its subject and keys nothing.
test('a key after a keyword-named member divides the for head', () => {
    const head = (source: string) => {
        const block = parseAbide(`{#for ${source}}y{/for}`).template[0] as {
            subject: string
            key: string
        }
        return [block.subject, block.key]
    }
    expect(head('tag of proposed.from key tag.id')).toEqual([
        'proposed.from',
        'tag.id',
    ])
    expect(head('tag of options?.default key tag.id')).toEqual([
        'options?.default',
        'tag.id',
    ])
    expect(head('tag of pairs.of key tag')).toEqual(['pairs.of', 'tag'])
    expect(head('tag of (proposed.in) key tag.id')).toEqual([
        '(proposed.in)',
        'tag.id',
    ])
    // A bare keyword is never a subject's end: `typeof key` is the subject's own `key`.
    expect(head('tag of typeof key')).toEqual(['typeof key', ''])
})

// AN EXPRESSION SLOT HAS COMMENTS IN IT. THE REVERT: drop the comment and regex cases from
// `readExpression`; the first slot below ends at the `}` INSIDE the comment, so `x }` is emitted
// as markup, and the second opens a string at the apostrophe and swallows the rest of the
// document into one expression node — 1 page rendered as one slot.
test('a comment or a regular expression inside a slot does not end it', async () => {
    expect(
        (
            parseAbide('<p>{ /* } */ x }</p>').template[0] as {
                children: { source: string }[]
            }
        ).children[0]?.source,
    ).toBe('/* } */ x')
    const after = parseAbide("<p>{x /* don't */}</p><b>tail</b>")
    expect(after.template).toHaveLength(2)
    expect(after.template[1]).toMatchObject({ kind: 'element', tag: 'b' })
    expect(
        (
            parseAbide('<p>{xs.filter(s => /}/.test(s)).length}</p>')
                .template[0] as { children: { source: string }[] }
        ).children[0]?.source,
    ).toBe('xs.filter(s => /}/.test(s)).length')
    // And `{/for}` is the template's own grammar, not a regular expression opening.
    expect(await serverOf('{#for r of rs}<li>x</li>{/for}')).toContain('</li>')
})

// 32.20 NAMES THE INTERPOLATION, and the check ran on the path the clause does not name: a literal
// `javascript:` href was dropped while `<a href={u}>` was served verbatim — the one of the two
// where untrusted data actually arrives. THE REVERT: return from the expression branch of
// `emitAttribute` before the URL guard; the rendered document below then carries 1 live
// `javascript:` href where 0 are due.
test('an interpolated url is scheme-checked too', async () => {
    const page = `<script>
const u = 'javascript:alert(1)'
const ok = '/docs'
</script>
<a id="bad" href={u}>x</a><a id="good" href={ok}>y</a>`
    expect(await serverOf(page)).toContain('attributeMarkup("href", ')

    const dir = temporaryModule({ 'Page.ts': await serverOf(page) })
    const { default: Page } = await import(`${dir}/Page.ts`)
    let out = ''
    out += new TextDecoder().decode(
        await renderDocument(Page, '<html><body></body></html>'),
    )
    expect(out).not.toContain('javascript:')
    expect(out).toContain('href="/docs"')
})

// 32.20's SECOND HALF — A DROPPED URL IS WARNED ON `abide:render`, naming the attribute, and only a
// dropped one: a safe URL, an absent one and an empty one say nothing. `attributeText` is the one
// path the server's markup, a client binding and a spread all write through. THE REVERT: drop the
// warning from `attributeText`; this reads 0 lines where 1 is due.
test('a dropped url is warned on abide:render — 32.20', () => {
    const warned: string[] = []
    const quiet = spyOn(console, 'warn').mockImplementation((line) => {
        if (String(line).includes('abide:render')) warned.push(String(line))
    })
    try {
        expect(attributeText('href', 'javascript:alert(1)')).toBe('')
        expect(attributeText('href', '/docs')).toBe('/docs')
        expect(attributeText('src', 'https://example.com/a.png')).toBe(
            'https://example.com/a.png',
        )
        expect(attributeText('href', '')).toBe('')
        expect(attributeText('href', undefined)).toBe(null)
    } finally {
        quiet.mockRestore()
    }
    expect(warned.length).toBe(1)
    expect(warned[0]).toContain('`href`')
    expect(warned[0]).toContain('RULEBOOK 32.20')
})

// A BROWSER DOES NOT PARSE THE BYTES IT WAS SENT: it trims C0 and spaces, strips tab, LF and CR,
// and decodes entities BEFORE it looks for a scheme, so all three of these navigate. THE REVERT:
// match the scheme against the raw value in `safeUrl` and escape only `"` on the static attribute
// path; this test then reports 3 live `javascript:` hrefs where 0 are due.
test('a url is checked against what the browser will read', async () => {
    for (const href of [
        ' javascript:alert(1)',
        'java\tscript:alert(1)',
        'java\nscript:alert(1)',
        'JaVaScRiPt:alert(1)',
    ])
        expect(await serverOf(`<a href="${href}">x</a>`)).not.toContain(
            'alert(1)',
        )

    // The entity takes a different road and is stopped one layer up: ONE escaping rule for one
    // context means the `&` is encoded, so `&#106;` never becomes a `j`.
    const entity = await serverOf(`<a href="&#106;avascript:alert(1)">x</a>`)
    expect(entity).toContain('&amp;#106;avascript:alert(1)')
    expect(entity).not.toContain('"&#106;')
    // And an ordinary query string is escaped the same way, by the same function.
    expect(await serverOf(`<a href="/a?x=1&y=2">z</a>`)).toContain(
        '/a?x=1&amp;y=2',
    )
})

// AN HTML ATTRIBUTE NAME IS CASE-INSENSITIVE. THE REVERT: pass `attribute.name` to `isEventName`;
// `ONCLICK={h}` is then emitted into the markup as a live attribute, in a document that never
// hydrated — 1 handler a browser will run where 0 are due, and `onClick` is dropped beside it.
test('an event name is matched case-insensitively', async () => {
    for (const name of ['onclick', 'onClick', 'ONCLICK', 'OnClick']) {
        const emitted = await serverOf(
            `<script>const h = () => {}</script><button ${name}={h}>x</button>`,
        )
        expect(emitted.toLowerCase()).not.toContain('onclick=')
    }
    // An attribute that is not `on<event>` is still an attribute, whatever its case.
    expect(await serverOf(`<div DATA-X={x}>a</div>`)).toContain('DATA-X')
})

// 39.2 HAS TWO HALVES and only the first was checked: the walk returned on anything that was not
// an element, so a control block was a floor it never went through. THE REVERT: return early from
// `assertNoNestedHead` on a non-element node; the first case below then emits `<head>` markup into
// the BODY, and the second emits a second `<head>` inside the document head.
test('a head inside a control block or inside a head is refused', async () => {
    expect(
        await refusal(serverOf('{#if a}<head><title>t</title></head>{/if}')),
    ).toContain('39.2')
    expect(
        await refusal(
            serverOf('{#for r of rs}<head><title>t</title></head>{/for}'),
        ),
    ).toContain('39.2')
    expect(
        await refusal(serverOf('<head><head><title>t</title></head></head>')),
    ).toContain('39.2')
    expect(
        await refusal(
            serverOf('<div>{#if a}<head><title>t</title></head>{/if}</div>'),
        ),
    ).toContain('39.2')
})

// THE REFUSAL NAMES THE BLOCK IT IS IN. THE REVERT: label every block that is not a `{#for}` as
// `{#if}`, as the walk once did; a `{#try}`'s refusal names `{#if}`.
test('a head inside a {#try} is refused as inside a {#try} — 39.2', async () => {
    expect(
        await refusal(serverOf('{#try}<head><title>t</title></head>{/try}')),
    ).toContain('inside {#try}')
})

// AN HTML ATTRIBUTE NAME IS ASCII CASE-INSENSITIVE, so the parser answers `href` for every
// spelling of it and 32.20 has to as well. Compared as written, a capital letter walked past the
// check on BOTH paths — the interpolated one skipped `safeUrl` and the literal one was
// copied through byte for byte.
//
// THE REVERT: compare `name` against the lowercase literals without lowering it first. This test
// then reports 4 live `javascript:` hrefs where 0 are due, and a real browser navigates all four.
test('a url attribute is recognized however it is capitalized', async () => {
    for (const name of ['HREF', 'Href', 'SRC', 'FormAction']) {
        expect(
            await serverOf(`<a ${name}="javascript:alert(1)">x</a>`),
        ).not.toContain('alert(1)')
        expect(
            await serverOf(
                `<script>\nconst u = '/ok'\n</script>\n<a ${name}={u}>x</a>`,
            ),
        ).toContain(`attributeMarkup("${name}", `)
        // The interpolated path's check is made at run time, against the name as written.
        expect(attributeText(name, 'javascript:alert(1)')).toBe('')
    }
})

// `</head>` AND `</body>` ARE BOTH OPTIONAL END TAGS, so a valid shell may carry neither — and
// the three hand-written output shapes this replaces dropped the component's head contribution on
// the floor in two of them, with no error anywhere.
//
// THE REVERT: restore the `bodyAt === -1` and `headAt === -1` early returns in `render`. This test
// then reports 0 of 4 shells carrying the title where 4 are due.
test('a shell missing either end tag still receives the head', async () => {
    const module = `${temporaryModule({ 'Page.ts': await serverOf(PAGE) })}/Page.ts`
    const { default: Page } = await import(module)
    const shells = [
        '<!doctype html><html><head></head><body></body></html>',
        '<!doctype html><html><body></body></html>',
        '<!doctype html><html><head></head></html>',
        '<!doctype html><html></html>',
        // The head written AFTER the body: `slice(headAt, bodyAt)` was empty and the head region
        // came out twice with the app's body outside any `<body>`.
        '<!doctype html><html><body></body><head></head></html>',
    ]
    const carried: string[] = []
    for (const shell of shells) {
        let out = ''
        out += new TextDecoder().decode(await renderDocument(Page, shell))
        const head = out.indexOf('<title>abide</title>')
        const body = out.indexOf('<h1 class="title">')
        carried.push(
            `head ${head === -1 ? 'DROPPED' : 'kept'} body ${body === -1 ? 'DROPPED' : 'kept'} ordered ${head < body}`,
        )
    }
    expect(carried).toEqual([
        'head kept body kept ordered true',
        'head kept body kept ordered true',
        'head kept body kept ordered true',
        'head kept body kept ordered true',
        'head kept body kept ordered true',
    ])
})

// THE REWRITE COPIES THE TAIL IN SLICES rather than one character at a time, so what it must not
// do is lose or reorder anything between two escapes — including a surrogate PAIR, which is two
// code units that only mean an emoji when they stay adjacent.
//
// THE REVERT: drop the `if (i > cut) out += text.slice(cut, i)` and let the loop skip past
// unescaped characters. Every case below then loses its whole tail: `a&b` renders `a&amp;` where
// `a&amp;b` is due, 5 of 6 wrong.
test('escaping keeps everything between and after the escapes', () => {
    const cases: [string, string][] = [
        ['a&b', 'a&amp;b'],
        ['&lead', '&amp;lead'],
        ['trail&', 'trail&amp;'],
        ['a&b<c>d', 'a&amp;b&lt;c&gt;d'],
        ['&<>', '&amp;&lt;&gt;'],
        ['wave 👋 & wave 👋', 'wave 👋 &amp; wave 👋'],
    ]
    expect(cases.map(([raw]) => escapeText(raw))).toEqual(
        cases.map(([, want]) => want),
    )
})

// 31.10 — A TEMPLATE-LOCAL BINDING SHADOWS A NAME BOUND TO A `Reactive` FOR THE BODY IT IS BOUND
// IN. THE REVERT: pass `reactive` rather than `inner` to `emitChildren` in `emitComponent`'s
// `{#for}` branch and to `renderMarkup`/`emitRegion` in `emitClient`'s `emitList`. Both emitters
// then write `for (const rows of __list) { … rows().name … }` — 2 bodies calling a row as a
// function, which is `rows is not a function` thrown on the server render of a page that named
// one thing twice.
test('a for item shadows a reactive name of the same spelling', async () => {
    const source =
        "<script>let rows = reactive([]); const groups = [{ name: 'a' }]</script>{#for rows of groups}<li>{rows.name}</li>{/for}"
    const server = await serverOf(source, ['rows'])
    expect(server).toContain('for (const rows of __list)')
    expect(server).toContain('__escapeText(rows.name)')
    expect(server).not.toContain('rows().name')
    // The SUBJECT is outside the binding and keeps the page's set. Wrapped for 41.4 because
    // it reads a `Reactive`; the row's own item, which cannot be unlanded, is not.
    const subject = await serverOf(
        '<script>let rows = reactive([])</script>{#for row of rows}<li>{row}</li>{/for}',
        ['rows'],
    )
    expect(subject).toContain('__listOf(__slotValue(() => rows.get()))')
})

// A DEFAULT VALUE IS READ, NOT BOUND. The row's pattern binds `tone`, so the body's `{tone}` is the
// row's own; `rows` is only READ by a default, so the page's `rows` is still what `{rows}` reaches.
// THE REVERT: project a `{#for}` body flat in `projectShadow`, with no `for … of` binding its item;
// `{tone}` then reaches the page's `tone` and lowers to `tone()` — a call on the row's string.
test('a default value in a binding pattern is read, not bound — 31.10', async () => {
    const names = ['rows', 'tone', 'items']
    const server = await serverOf(
        '{#for { id, tone = pick(rows) } of items}<i>{tone}{rows}</i>{/for}',
        names,
    )
    // `items` is typed `any`, so the row's `tone` is unproven and guarded (14.2) — but not read.
    expect(server).toContain('__escapeText(__slotValue(() => tone))')
    expect(server).toContain('__escapeText(__slotValue(() => rows.get()))')
    // A rename binds the right of the `:` and reads the left.
    const renamed = await serverOf(
        '{#for { id: rows } of items}<i>{rows}{tone}</i>{/for}',
        names,
    )
    expect(renamed).toContain('__escapeText(__slotValue(() => rows))')
    expect(renamed).toContain('__escapeText(__slotValue(() => tone.get()))')
})

// THE CLIENT HALF IS ITS OWN GATE, because the row's MARKUP and the row's BINDINGS are emitted by
// two different paths and a shadow threaded to one is not threaded to the other. A write through
// the item is a write to the item's member — where the page's `rows` would lower to a `set`.
test('a for row binds its item on the client too', async () => {
    const client = await clientOf(
        "<script>let rows = reactive([]); const groups = [{ name: 'a' }]</script>{#for rows of groups}<li onclick={() => { rows.name = 'b' }}>{rows.name}</li>{/for}",
        ['rows'],
    )
    // The row's functions bind the item off the row's record: `make` and `update` its value, and the
    // listener reads the record when it runs (32.67). None of them is the page's `rows`.
    expect(client).toContain(
        'const ls0_make = (__parent, __row, __at) => {\n    const rows = __row.data',
    )
    expect(client).toContain('const __c1_0 = rows.name')
    expect(client).toContain('const __v1_0 = rows.name')
    expect(client).toContain("ls0_row.data.name = 'b'")
    expect(client).not.toContain('rows()')
    expect(client).not.toContain('rows.set(')
    // The subject is outside the binding on this side too.
    expect(
        await clientOf(
            '<script>let rows = reactive([])</script>{#for row of rows}<li>{row.name}</li>{/for}',
            ['rows'],
        ),
    ).toContain('const ls0_subject = () => rows.get()')
})

// AN INDEX AND A DESTRUCTURED ITEM BIND TOO, and a `key` key is inside the binding while the
// subject is not.
test('a for index and a destructured item shadow as the item does', async () => {
    const indexed = await serverOf(
        '<script>let at = reactive(0); const rows = [1]</script>{#for row, at of rows}<li>{at}</li>{/for}',
        ['at'],
    )
    expect(indexed).toContain('__escapeText(at)')
    expect(indexed).not.toContain('__escapeText(at())')

    const destructured = await serverOf(
        "<script>let name = reactive(0); const rows = [{ id: 1, name: 'a' }]</script>{#for { id, name } of rows}<li>{name}</li>{/for}",
        ['name'],
    )
    expect(destructured).toContain('__escapeText(name)')
    expect(destructured).not.toContain('__escapeText(name())')

    // A KEY IS READ INSIDE THE BINDING. `by id` names the row's own `id`, not the page's.
    const keyed = await clientOf(
        '<script>let id = reactive(0)</script>{#for id of rows key id}<li>{id}</li>{/for}',
        ['id'],
    )
    expect(keyed).toContain('const ls0_key = (id, __at) => id')
})

// 32.3 — A `name={expr}` ATTRIBUTE IS REACTIVE, WHOLE OR INTERPOLATED. THE REVERT: drop the
// `pushQuoted` call in `readTag` and push the raw quoted value as a literal again; the braces then
// reach the document verbatim — `class="badge {tone}"` is served as the author's source, and the
// scheme check 32.20 asks for never runs on the interpolated `href` at all.
test('an interpolated quoted attribute is one expression', async () => {
    const emitted = await serverOf('<div class="badge {tone}">x</div>', [
        'tone',
    ])
    expect(emitted).toContain(
        '__attributeMarkup("class", __slotValue(() => `badge ${tone.get()}`))',
    )
    expect(emitted).not.toContain('badge {tone}')
    // Several slots and the text between them.
    expect(await serverOf('<div title="a{b}c{d}e">x</div>')).toContain(
        '__attributeMarkup("title", __slotValue(() => `a${b}c${d}e`))',
    )
    // 32.20 — an interpolated URL-typed attribute is scheme-checked where the value arrives.
    expect(await serverOf('<a href="/x/{id}">x</a>')).toContain(
        '__attributeMarkup("href", __slotValue(() => `/x/${id}`))',
    )
    // A value with NO slot is still a literal, and its braces are text.
    expect(await serverOf('<div class="badge">x</div>')).toContain(
        '<div class=\\"badge\\">',
    )
    // AN UNCLOSED `{` IS TEXT, not a slot that swallows the rest of the value.
    expect(await serverOf('<div class="a { b">x</div>')).toContain(
        '<div class=\\"a { b\\">',
    )
})

// 32.19 — AN INTERPOLATED `style` LOWERS TO `style:prop` UNDER A STATIC PROPERTY NAME. THE REVERT:
// have `pushQuoted` take the `style` branch as it takes every other name, so the whole declaration
// list becomes one interpolated string; the emitted attribute is then a string built from a value,
// which is the half of the clause the property name exists to stop.
test('an interpolated style lowers to one attribute per property', async () => {
    const attributes = (
        parseAbide('<div style="color: {c}; width: {w}px">x</div>')
            .template[0] as { attributes: { name: string }[] }
    ).attributes
    expect(attributes.map((a) => a.name)).toEqual([
        'style:color',
        'style:width',
    ])

    // 32.10 — every `style:prop` on one element is ONE `style` attribute. Two of them on a tag is
    // markup a browser reads as the first only.
    const emitted = await serverOf(
        '<div style="color: {c}; width: {w}px">x</div>',
        ['c', 'w'],
    )
    expect(emitted).toContain(
        '"<div style=\\"" + __withDeclaration(__withDeclaration("", "color", __escapeStyleValue(__slotValue(() => `${c.get()}`))), "width", __escapeStyleValue(__slotValue(() => `${w.get()}px`)))',
    )
    expect(inlineBuild(emitted).match(/style=\\"/g)).toHaveLength(1)

    // The combined attribute stands where the FIRST style contribution did.
    expect(
        await serverOf('<div class="a" style="--Brand: {c}" id="z">x</div>'),
    ).toContain('<div class=\\"a\\" style=\\"')

    // A STATIC `style` IS NOT INTERPOLATED and keeps the literal path; a WHOLE `style={expr}` is
    // 32.3's and keeps the computed one.
    expect(await serverOf('<div style="color: red">x</div>')).toContain(
        '<div style=\\"color: red\\">',
    )
    expect(await serverOf('<div style={s}>x</div>')).toContain(
        '__attributeMarkup("style", __slotValue(() => s))',
    )

    // A PROPERTY NAME THAT IS NOT STATIC has no property to bind and is refused.
    expect(await refusal(serverOf('<div style="{p}: red">x</div>'))).toContain(
        '32.19',
    )
    expect(await refusal(serverOf('<div style="red {c}">x</div>'))).toContain(
        '32.19',
    )
})

// 34.2 — A `<script module>` IS MODULE SCOPE ON BOTH SIDES, which is not where a `<script>` goes.
// THE REVERT: have `scriptBlock` hand back `scripts` for the `module` attribute too; both bodies
// then land in the per-instance block and each side runs the module body once per instance — a
// counter that resets on every mount, with the right value on the first one and nothing saying so
// after.
test('a script module is a block of its own on each side', async () => {
    const source =
        '<script module>let hits = 0</script><script>let n = reactive(0)</script><p>{n}</p>'
    const file = parseAbide(source)
    expect(file.modules).toEqual(['let hits = 0'])
    expect(file.scripts).toEqual(['let n = reactive(0)'])

    // MODULE SCOPE on the server, ahead of the component.
    const server = await serverOf(source, ['n'])
    expect(server).toContain(
        'let hits = 0\nexport { hits as __module_hits }\nexport default function Component() {',
    )
    expect(server.indexOf('let n = reactive(0)')).toBeGreaterThan(
        server.indexOf('export default function Component'),
    )

    // And in the browser, ahead of `mount`.
    const client = await clientOf(source, ['n'])
    expect(client).toContain(
        'let hits = 0\n// __module_\nexport default function mount(__root) {',
    )
    expect(client.indexOf('let hits = 0')).toBeLessThan(
        client.indexOf('export default function mount'),
    )
    expect(client.indexOf('let n = reactive(0)')).toBeGreaterThan(
        client.indexOf('export default function mount'),
    )
})

// 34.33 — A BLOCK'S NAMES ARE HANDED FROM ITS SERVER MODULE where nothing outside it writes a plain
// one, and kept a block of each side's own where something does: an imported binding refuses the
// write. THE REVERT: drop the write check from `moduleBindings` — the second file is marked, and its
// browser module outside a bundle throws on the press.
test("a script module's names are marked for the browser module, save one written outside it", async () => {
    const shared = await clientOf(
        '<script module>let hits = reactive(0)\nexport function hit() { hits += 1 }</script><p>{hits}</p>',
        ['hits'],
    )
    expect(shared).toContain('// __module_hits,hit\n')
    const kept = await clientOf(
        '<script module>let hits = 0</script><button onclick={() => (hits += 1)}>{hits}</button>',
    )
    expect(kept).not.toContain('__module_')
})

// 34.1 AND 34.2 ARE THE TWO FORMS, AND EVERY OTHER `<script>` IS MARKUP. THE REVERT: have
// `scriptBlock` hand back `scripts` whatever the attributes are; the two tags below are then
// lifted into component setup with their attributes thrown away — the document loses both, and
// the JSON-LD body is emitted as a JavaScript statement, so the module does not parse at all.
test('a script the author wrote for the document stays in the markup', async () => {
    const file = parseAbide(
        '<script src="/a.js"></script><script type="application/ld+json">{"@type":"Thing"}</script>',
    )
    expect(file.scripts).toEqual([])
    expect(file.modules).toEqual([])
    expect(file.template).toHaveLength(2)
    expect(file.template[0]).toMatchObject({
        kind: 'element',
        tag: 'script',
        attributes: [{ name: 'src', value: '/a.js', expression: false }],
    })
    // THE BODY IS TEXT, NOT TEMPLATE. A `{` in JSON read as a slot takes the rest of the file.
    expect(file.template[1]).toMatchObject({
        children: [{ kind: 'text', text: '{"@type":"Thing"}' }],
    })

    const emitted = await serverOf(
        '<script src="/a.js"></script><script type="application/ld+json">{"@type":"Thing"}</script>',
    )
    expect(emitted).toContain('<script src=\\"/a.js\\">')
    expect(emitted).toContain('{\\"@type\\":\\"Thing\\"}')
    // `module="x"` names something else and is not 34.2's marker.
    expect(parseAbide('<script module="x">let a = 1</script>').scripts).toEqual(
        [],
    )
})

// 34.28 — A `server` ATTRIBUTE NEVER LEAVES A `<script>` IN THE MARKUP. THE REVERT: drop the
// refusal in `scriptBlock`; every tag below is then a markup `<script>`, its server source is
// rendered into the document and shipped in the browser's module, and the build exits 0.
test('a <script> carrying server beside anything 34.19 does not read is refused — 34.28', () => {
    for (const tag of [
        '<script server nonce="abc">',
        '<script server="true">',
        '<script server type="module">',
        '<SCRIPT SERVER defer>',
    ])
        expect(() =>
            parseAbide(`${tag}const secret = 1</script><p>x</p>`),
        ).toThrow('RULEBOOK 34.28')
    expect(parseAbide('<script server>const a = 1</script>').servers).toEqual([
        'const a = 1',
    ])
})

// 34.12 — EVERY BLOCK IS TYPESCRIPT, so `lang` says nothing, and refused it cannot demote a block to
// markup. THE REVERT: drop the `lang` refusal from `scriptBlock`; the `lang="typescript"` server
// block is markup and parses with no error.
test('a <script> carrying lang is refused, whatever its block — 34.12', () => {
    for (const tag of [
        '<script lang="ts">',
        '<script module lang="ts">',
        '<script server lang="ts">',
        '<script server lang="typescript">',
        '<SCRIPT LANG="js" src="/a.js">',
    ])
        expect(() => parseAbide(`${tag}const a = 1</script><p>x</p>`)).toThrow(
            'RULEBOOK 34.12',
        )
})

// 34.29 — A `</script>` THE TEMPLATE MEETS CLOSES NOTHING, so one there is a block that ended
// early. THE REVERT: drop the refusal in the close-tag branch of `parseAbide`; the comment below
// then ends the markup block at `// `, and `send(token)` is rendered as page text.
test('a </script> closing no <script> is refused, so a block cannot end early into markup — 34.29', () => {
    expect(() =>
        parseAbide(
            '<script src="/a.js">// a note: </script>\nsend(token)\n</script><p>x</p>',
        ),
    ).toThrow('RULEBOOK 34.29')
    expect(() => parseAbide('<p>a</p></SCRIPT >')).toThrow('RULEBOOK 34.29')
})

// 34.30 — 34.29 ALONE MISSES A BLOCK WHOSE LEFTOVER OPENS A `<script>` OF ITS OWN: that tag takes
// the real `</script>`, so nothing is left over to refuse. THE REVERT: drop the 34.30 refusal in
// `rawBody`; the first case below parses, and `const secret = 1` is rendered as page text.
test('a </script> in a block comment, string or regex is refused, wherever the rest of the file goes — 34.30', () => {
    for (const body of [
        "// drops </script> tags\nconst secret = 1\nconst s = '<script>'\n",
        "const s = '</script>'",
        'const s = `a ${b} </script>`',
        '/* </script> */',
        'const re = /<\\/x>|</script>/',
    ])
        for (const open of ['<script server>', '<script>', '<script module>'])
            expect(() => parseAbide(`${open}${body}</script><p>x</p>`)).toThrow(
                'RULEBOOK 34.30',
            )
    // In code position it is the block's end, and the escape a browser needs stays the block's.
    expect(
        parseAbide(
            "<script server>const re = /a/g; const s = '<\\/script>' // ok\n</script><p>x</p>",
        ).servers,
    ).toEqual(["const re = /a/g; const s = '<\\/script>' // ok\n"])
    // A markup `<script>` ends where a browser ends it — its body is the document's.
    expect(() =>
        parseAbide('<script src="/a.js">\'</script>\'</script>'),
    ).toThrow('RULEBOOK 34.29')
})

// One document out of one page, for the three gates below — typed, because 32.25's lowering is
// the checker's answer (`expressionFacts`).
async function renderPage(source: string): Promise<string> {
    const module = `${temporaryModule({ 'Page.ts': await serverOf(source) })}/Page.ts`
    const { default: Page } = await import(module)
    let out = ''
    out += new TextDecoder().decode(
        await renderDocument(
            Page,
            '<!doctype html><html><head></head><body></body></html>',
        ),
    )
    return out
}

// 32.24, 32.25, 32.26 — `{raw(...)}` IS A CALL TO A NAME THAT EXISTS. It lowered to
// `escapeText(raw(html))` against a `raw` no seam exported, so 32.2's one spelling was a
// `ReferenceError` at render — and had it resolved, the escape around it would have escaped the
// markup the call was made to keep. ONE MECHANISM: the slot lowers to the same export an author
// imports, so the two rows below are the same object taking the same road.
//
// THE REVERT: drop `if (value instanceof Raw) return value.html` from `escapeText`. Both rows
// then report `[object Object]` where `<b>bold</b>` is due — the IMPORT row too, which is what
// says the brand and not the spelling is what carries it.
//
// AND THE SECOND REVERT, which the first page cannot make: drop the `raw` case from `Lowering.rewrite`.
// The page above still passes, its own `<script>` having imported `raw` — so the second page below
// carries no import, and without the lowering it reports
// `ReferenceError: Can't find variable: raw` and no document at all. That is what 32.2's one
// spelling did before any of this.
const RAW_PAGE = `<script>
import { raw } from '@abide/abide'

const snippet = '<b>bold</b>'
const branded = raw(snippet)
</script>

<p id="slot">{raw(snippet)}</p>
<p id="imported">{branded}</p>
<p id="escaped">{snippet}</p>`

// 32.25, WITHOUT THE IMPORT. The spelling is the template's, so the name it lowers to has to be
// the compiler's own — this is the page the one above cannot stand in for.
const RAW_UNIMPORTED = `<script>
const snippet = '<b>bold</b>'
</script>

<p id="slot">{raw(snippet)}</p>`

test('a raw value renders as markup, from the slot spelling and from an import alike', async () => {
    const out = await renderPage(RAW_PAGE)
    // 32.26 — a run holding markup is anchored, so the client finds where the markup ends.
    expect(out).toContain('<p id="slot"><!--{--><b>bold</b><!--}--></p>')
    expect(out).toContain('<p id="imported"><!--{--><b>bold</b><!--}--></p>')
    // 32.1 is untouched by any of it: a value nobody branded is still escaped.
    expect(out).toContain('<p id="escaped">&lt;b&gt;bold&lt;/b&gt;</p>')

    const bare = await renderPage(RAW_UNIMPORTED)
    expect(bare).toContain('<p id="slot"><!--{--><b>bold</b><!--}--></p>')
})

// 32.77 — WHAT A RAW SLOT HOLDS IS WRITTEN AS GIVEN: the scheme check 32.20 puts on a URL attribute
// is the template's, and a `javascript:` href inside raw markup is the author's markup. THE REVERT:
// run the html through `safeUrl`'s scheme check on its way out of `textOf`; the href is dropped.
test('a raw slot writes its markup as given, unchecked — 32.77', async () => {
    const out = await renderPage(`<script>
const snippet = '<a href="javascript:go()" onclick="go()">go</a>'
</script>

<p id="slot">{raw(snippet)}</p>`)
    expect(out).toContain(
        '<p id="slot"><!--{--><a href="javascript:go()" onclick="go()">go</a><!--}--></p>',
    )
})

test('the raw spelling lowers to the framework’s own name, on both sides', async () => {
    const server = await serverOf(RAW_PAGE)
    expect(server).toContain('__escapeText(__raw(snippet))')
    expect(server).toContain('raw as __raw')
    // TYPED, the slot is proven static (14.2) and its proof is a zero-width mark at the very offset
    // the `raw` token stands at — which is where a page's own `Reactive` named `raw` is looked for.
    // THE REVERT: skip a callee wherever ANY read starts at its offset in `proveSlots`; the
    // proof is taken for that read, the call is left as the author's `raw`, and a page that never
    // imported one throws a ReferenceError at render.
    expect(await serverOf(RAW_UNIMPORTED)).toContain(
        '__escapeText(__raw(snippet))',
    )
    // A MEMBER IS NOT THE NAME, and a bare reference is not the spelling: neither is rewritten.
    expect(await serverOf('<p>{md.raw(x)}</p>')).not.toContain('__raw')
    expect(await serverOf('<p>{raw}</p>')).not.toContain('__raw')
    // The client takes the same road AND the two rewrites compose in one walk: the call is
    // renamed and the page's own name inside it is read.
    const client = await clientOf(
        RAW_PAGE.replace(
            "const snippet = '<b>bold</b>'",
            "const snippet = reactive('<b>bold</b>')",
        ),
    )
    expect(client).toContain('const __v1_0 = __raw(snippet.get())')
})

// 32.25 — ONE RECOGNIZER FOR THE SPELLING (`rawCall`): a bare `raw` handed a spread is the
// framework's `raw` as `raw(x)` is, and is NOT exempt from 14.2's proof — what it converts is no
// one node, and the spread runs an iterator — so it stays a live position. A type assertion is a
// wrapper the proof reads through, as it reads through `as`.
//
// THE REVERTS: require one plain argument in `rawCall`, and the spread is left as the author's
// `raw` (no `__raw(` in the module). Exempt a spread by what it spreads in `rawArgument`, and
// `raw(...title)` is proven static (true against false). Drop `TypeAssertionExpression` from
// `proveStatic`, and `<string>title` is unproven (false against true).
test('a raw call handed a spread is the framework’s raw and stays live — 32.25, 14.2', async () => {
    const script = `<script>\nconst title = 'a'\n</script>\n`
    expect(await serverOf(`${script}<p>{raw(...title)}</p>`)).toContain(
        '__raw(...title)',
    )
    const proven = async (slot: string): Promise<boolean> => {
        const { file, answer } = await typed(`${script}<p>{${slot}}</p>`)
        const paragraph = file.template.find(
            (node) => node.kind === 'element',
        ) as Extract<TemplateNode, { kind: 'element' }>
        const span = projectShadow(file).slots.get(
            paragraph.children[0] as TemplateNode,
        )
        return span !== undefined && answer.isStatic(span)
    }
    expect(await proven('raw(...title)')).toBe(false)
    expect(await proven('raw(title)')).toBe(true)
    expect(await proven('<string>title')).toBe(true)
})

// 39.11, 39.12 — THE MERGE KEY, and the last contribution for one wins. Two `<title>` elements in
// one file put two into the document and a browser keeps the first, so the page's own later
// answer was the one dropped — silently, by the markup rather than by anything the compiler said.
//
// A KEY THE COMPILER CANNOT READ IS NO KEY: `<meta name={x}>` names something only the run time
// knows, so it appends under 39.5 rather than merging against a string that is not its value.
//
// THE REVERT: `return children` at the top of `mergeHead`. This test then reports 2 `<title>` and
// 2 `description` where 1 of each is due, and the first of each pair — the one a browser obeys —
// is the one the author overwrote.
const HEADS = `<head>
    <title>first</title>
    <meta name="description" content="first"/>
    <link rel="stylesheet" href="/a.css"/>
    <meta property="og:title" content="first"/>
    <meta property="og:image" content="first"/>
</head>

<script>
const named = 'robots'
</script>

<head>
    <title>second</title>
    <meta name="description" content="second"/>
    <link rel="stylesheet" href="/b.css"/>
    <meta property="og:title" content="second"/>
    <meta name={named} content="dynamic"/>
    <meta name={named} property="og:image" content="second"/>
    <meta charset="utf-8"/>
</head>

<p>body</p>`

test('a head contribution merges by key, and the last one for a key wins', async () => {
    const out = await renderPage(HEADS)
    const head = out.slice(0, out.indexOf('</head>'))

    expect([...head.matchAll(/<title>/g)]).toHaveLength(1)
    expect(head).toContain('<title>second</title>')

    // `<meta>` keys on `name`, and on `property` where it carries one.
    expect([...head.matchAll(/name="description"/g)]).toHaveLength(1)
    expect(head).toContain('<meta name="description" content="second">')
    expect([...head.matchAll(/og:title/g)]).toHaveLength(1)
    expect(head).toContain('<meta property="og:title" content="second">')

    // `<link>` keys on `rel` WITH `href`, so two stylesheets are two contributions.
    expect(head).toContain('href="/a.css"')
    expect(head).toContain('href="/b.css"')

    // 39.5 — no key, so it appends: a `<meta charset>` carrying neither `name` nor `property`.
    expect(head).toContain('charset="utf-8"')
    // A `name` only the run time knows is no key to the compiler, which appends both — and keyed
    // by the name it resolves to once rendered (39.11), so `render`'s merge keeps the last `robots`.
    expect([...head.matchAll(/name="robots"/g)]).toHaveLength(1)
    expect(head).toContain(
        '<meta name="robots" property="og:image" content="second">',
    )
    // That name outranks a static `property`, so the pair is never keyed by `og:image`.
    expect(head).toContain('property="og:image" content="first"')
})

// 32.27, 32.28 — STATIC TEMPLATE TEXT IS MARKUP. `title="AT&amp;T"` went through the same rewrite
// an interpolated value takes and rendered `AT&amp;T` on the page, while the same six characters
// between two tags rendered `AT&T` — one template answering one question two ways.
//
// AND 32.28 IS WHY THE NARROWING STOPS AT A URL. `safeUrl` reads the bytes, so
// `&#106;avascript:` is a relative reference to it and `javascript:` to the browser that decodes
// the entity — encoding the `&` is the only thing between the two.
//
// BOTH DIRECTIONS ARE REVERTS, and one alone gates half of it.
//
// NARROW TOO FAR — `escapeQuote` for every attribute, `URL_ATTRIBUTES` included — and the document
// carries `href="&#106;avascript:alert(1)"` where `&amp;#106;` is due, which is a `javascript:`
// URL on an anchor a click reaches.
//
// NARROW NOT AT ALL — `escapeAttribute` for every attribute, which is the shape before this — and
// the same document carries `title="AT&amp;amp;T &amp;copy;"` where the author wrote `AT&amp;T
// &copy;`, and `value="say &amp;quot;hi&amp;quot;"` where they wrote `say &quot;hi&quot;`. The
// body text one line above renders both correctly in the same document, which is the split.
test('a static attribute value is markup, and a URL attribute is still escaped', async () => {
    const out = await renderPage(
        `<p>AT&amp;T &copy; &nbsp;</p>
<abbr id="a" title="AT&amp;T &copy;">AT&amp;T</abbr>
<a id="b" href="&#106;avascript:alert(1)">x</a>
<a id="c" href="/search?q=1&amp;page=2">y</a>
<input id="d" value="say &quot;hi&quot;"/>
<i id="e" style:content="'&copy;'">c</i>`,
    )

    // The two contexts answer alike now: what the author wrote is what the document carries.
    expect(out).toContain('<p>AT&amp;T &copy; &nbsp;</p>')
    expect(out).toContain('title="AT&amp;T &copy;"')

    // 32.28 — the entity never forms, so the scheme check behind it is never reached past.
    expect(out).toContain('href="&amp;#106;avascript:alert(1)"')
    expect(out).not.toContain('href="&#106;avascript:alert(1)"')
    expect(out).toContain('href="/search?q=1&amp;amp;page=2"')

    // A `"` is still encoded wherever it lands: it would end the attribute.
    expect(out).toContain('value="say &quot;hi&quot;"')

    // ONE ATTRIBUTE, ONE ANSWER, however it was spelled: a static `style:prop` declaration is the
    // author's markup the same way a whole `style="…"` is.
    expect(out).toContain(`style="content: '&copy;'"`)
})

// The template parser's own scanners, each of which swallowed the rest of the document.
test('a slot ends where JavaScript says it ends', () => {
    const tags = (nodes: ReturnType<typeof parseAbide>['template']): string =>
        nodes
            .map((node) => (node.kind === 'element' ? node.tag : node.kind))
            .join(' ')
    // A non-null assertion ENDS an operand, so the `/` after it divides. Read as a regex, the
    // literal terminated on the `/` of the `</p>` and took the close tag with it.
    expect(
        tags(parseAbide('<p>{count! / total}</p><footer>f</footer>').template),
    ).toBe('p footer')
    // `return` is a keyword, so the `/` after it OPENS one. `previous` is a character and cannot
    // tell it from an identifier.
    expect(
        tags(
            parseAbide(
                '<p>{ (() => { return /\\s{2,}/.test(s) })() }</p><footer>f</footer>',
            ).template,
        ),
    ).toBe('p footer')
    // A template literal's substitution is code: the backtick inside it ends nothing.
    expect(
        tags(parseAbide('<p>{`x${ f("`") }y`}</p><footer>f</footer>').template),
    ).toBe('p footer')
    // Still a regular expression where one is meant.
    expect(
        tags(
            parseAbide(
                '<p>{ xs.filter(s => /}/.test(s)) }</p><footer>f</footer>',
            ).template,
        ),
    ).toBe('p footer')
})

// `{/for}` and `{/if}` take whitespace before the brace, and the lookahead that read them was
// narrower than the pattern it held.
test('a close directive takes whitespace before its brace', () => {
    const file = parseAbide(
        '<ul>{#for x of xs}<li>{x}</li>{/for    }</ul><p>after</p>',
    )
    expect(
        file.template.map((node) =>
            node.kind === 'element' ? node.tag : node.kind,
        ),
    ).toEqual(['ul', 'p'])
})

// A raw-text close tag takes whitespace before its `>`. Demanded at a fixed offset, the rest of
// the document became the script body and the template came back empty.
test('a raw-text block closes on a spaced close tag', () => {
    const file = parseAbide('<script>let a = 1</script >\n<p>x</p>')
    expect(file.scripts).toEqual(['let a = 1'])
    expect(
        file.template.some(
            (node) => node.kind === 'element' && node.tag === 'p',
        ),
    ).toBe(true)
})

// `<//>` trims to the ARM sentinel, which popped the stack floor and crashed the next iteration.
test('a stray close tag does not pop the stack floor', () => {
    const file = parseAbide('<p>a</p><//><div>b</div>')
    expect(
        file.template
            .filter((node) => node.kind === 'element')
            .map((node) => (node as { tag: string }).tag),
    ).toEqual(['p', 'div'])
})

// An element left open inside a block must not swallow what follows the block. Requiring the arm
// to be innermost, `{/if}` closed nothing and the `<p>` landed inside the branch.
test('a close directive unwinds an element left open inside it', () => {
    const file = parseAbide('<div>{#if a}<b>x{/if}</div><p>after</p>')
    expect(
        file.template.map((node) =>
            node.kind === 'element' ? node.tag : node.kind,
        ),
    ).toEqual(['div', 'p'])
})

// 32.20's scheme check is keyed on the attribute NAME, and four names was not the set.
test('a URL-typed attribute is scheme-checked under every spelling of one', async () => {
    const svg = await serverOf(
        '<svg><a xlink:href="javascript:alert(1)">x</a></svg>',
    )
    expect(svg).not.toContain('javascript:')
    const poster = await serverOf(
        '<video poster="javascript:alert(1)"></video>',
    )
    expect(poster).not.toContain('javascript:')
    // A relative URL under the same names is untouched.
    expect(await serverOf('<svg><a xlink:href="/x">y</a></svg>')).toContain(
        '/x',
    )
})

// A plain `style` and a `style:prop` are ONE attribute. Written apart, HTML keeps the first and
// the reactive declaration is dropped in silence.
test('a static style merges with its style: directives', async () => {
    const server = await serverOf(
        '<div style="color: red" style:width="3px">x</div>',
    )
    expect(server.split('style=').length - 1).toBe(1)
    expect(server).toContain('color: red')
    expect(server).toContain('width: 3px')
})

// 32.10 — A `class:name` IS ONE CLASS, and the author's own `class` is a member of the same
// merge. THE REVERT: drop `class` from `MERGED`; this emits the literal attribute
// `class:overdue="true"` beside `class="badge"` — two `class`-ish attributes, one of which no
// stylesheet can match and no browser reads as a class at all.
test('a class: directive merges into the one class attribute', async () => {
    const server = await serverOf(
        '<p class="badge" class:overdue={late}>x</p>',
        ['late'],
    )
    expect(server).not.toContain('class:overdue')
    expect(inlineBuild(server).split('class=').length - 1).toBe(1)
    // THE NAME IS MARKUP AND THE VALUE IS A CONDITION: the name is written where the expression
    // is truthy and nothing is written where it is not, which is what makes a class different
    // from every other attribute value.
    expect(server).toContain('"badge"')
    expect(server).toContain('" overdue" : \'\'')
})

// TWO OF THEM ON ONE TAG ARE STILL ONE ATTRIBUTE, which is the whole reason the merge exists —
// written apart they are two `class=` attributes and a browser keeps the first, so the second
// name never reaches the document. THE REVERT: drop `class` from `MERGED`; the count below reads
// 0, because what is emitted then is `class:a=` and `class:b=`, which is not a class attribute at
// all rather than two of them.
test('every class: directive on a tag is one class attribute', async () => {
    const server = await serverOf('<p class:a={x} class:b={y}>t</p>', [
        'x',
        'y',
    ])
    expect(inlineBuild(server).split('class=').length - 1).toBe(1)
    expect(server).toContain('" a" : \'\'')
    expect(server).toContain('" b" : \'\'')
})

// A `class:name` WITH NO EXPRESSION is a name with no condition on it, and a name always written
// is what the author's own `class` attribute already is — so it renders as one rather than being
// refused. A BARE `class:` names nothing and stays an ordinary attribute, which is the same floor
// `style:` has.
test('a class: directive with no condition is a plain class', async () => {
    const always = await serverOf('<p class="a" class:b>t</p>')
    expect(inlineBuild(always).split('class=').length - 1).toBe(1)
    expect(always).toContain('"a"')
    expect(always).toContain('" b"')
    expect(await serverOf('<p class:>t</p>')).toContain('class:')
})

// 32.10 ON THE CLIENT — the binding goes through `classList`, not through the merged attribute.
// THE REVERT: give the `class` write `setAttribute`; the emitted binding then writes the whole
// attribute from one name and takes `badge` off the element on its first run.
test('a class: directive binds one class and not the attribute', async () => {
    const client = await clientOf(
        '<p class="badge" class:overdue={late}>x</p>',
        ['late'],
    )
    expect(client).toContain('__setClass(__a0, "overdue", late.get())')
    expect(client).not.toContain('__setAttribute')
})

// An HTML tag name is case-insensitive, and `<HEAD>` was never hoisted.
test('a head contributes under any casing', async () => {
    const out = await serverOf('<HEAD><title>T</title></HEAD><p>x</p>')
    expect(out).toContain('<title>')
    expect(out.indexOf('<title>')).toBeLessThan(out.indexOf('body:'))
})

// A DEFAULT VALUE HOLDING ITS OWN `=` IS STILL ONE DEFAULT. The checker parses the pattern, so the
// `=` inside `pick(seed = 1)` cannot end it and `rows` after it is a read.
test('a default value holding an `=` is skipped whole — 31.10', async () => {
    const server = await serverOf(
        '{#for { id, tone = pick(seed = 1) + rows } of items}<i>{tone}{rows}</i>{/for}',
        ['rows', 'tone', 'items', 'seed'],
    )
    // `items` is typed `any`, so `tone` is unproven and guarded (14.2) — but not read.
    expect(server).toContain('__escapeText(__slotValue(() => tone))')
    expect(server).toContain('__escapeText(__slotValue(() => rows.get()))')
})

// THE TWO EMITTERS FILTER THE SAME `<head>`, and a tag name is ASCII case-INSENSITIVE. Only the
// server was lowercased, so `<HEAD>` was hoisted out of the document on one side and counted as a
// body child on the other — every client address after it off by one, and because the root's
// bindings share one guard the first Mismatch abandons the whole mount. THE REVERT: compare
// `node.tag === 'head'` in `emitClient`; the `<p>` is then found one step along, past a `<head>`
// the document does not hold there.
test('an uppercase head is hoisted by both emitters', async () => {
    const source = '<HEAD><title>t</title></HEAD><p>{n}</p>'
    expect(await serverOf(source, ['n'])).toContain(
        '__body = "<p>" + __markupRun(__RAW_WRITES.count, __escapeText(__slotValue(() => n.get()))) + "</p>"',
    )
    const client = await clientOf(source, ['n'])
    expect(client).toContain('const __c0 = __root.open.nextSibling\n')
    expect(client).toContain('__runHere(__c0?.firstChild, __c0)')
})

// 32.3 HOLDS WHETHER OR NOT THE VALUE IS QUOTED. THE REVERT: push the unquoted value as a literal
// attribute; this reports the author's own `{id}` braces served as the attribute text, unlowered
// and past the `safeUrl` 32.20 asks a URL attribute for.
test('a slot in an unquoted attribute value is an expression', async () => {
    expect(await serverOf('<a href=/x/{id}>y</a>', ['id'])).toContain(
        '__attributeMarkup("href", __slotValue(() => `/x/${id.get()}`))',
    )
    expect(await serverOf('<a class=badge-{tone}>y</a>', ['tone'])).toContain(
        '__attributeMarkup("class", __slotValue(() => `badge-${tone.get()}`))',
    )
    // A value with no slot in it stays a literal.
    expect(await serverOf('<a href=/plain>y</a>')).toContain(
        'href=\\"/plain\\"',
    )
})

// 32.10 — a `style:prop` sets ONE property, and `escapeAttribute` cannot see the character that
// says otherwise: `;` is ordinary in every other attribute. THE REVERT: emit `escapeAttribute`
// here; a value off the wire then writes a whole declaration list into the merged attribute.
test('an interpolated style property cannot set a second one', async () => {
    expect(await serverOf('<div style:color={v}>x</div>', ['v'])).toContain(
        '__escapeStyleValue(__slotValue(() => v.get()))',
    )
    expect(escapeStyleValue('red; position: fixed; top: 0')).toBe('red')
    // CUT BEFORE IT IS ESCAPED: the escaping writes a `;` into every `&quot;` and `&amp;`. THE
    // REVERT: escape first, as `oneStyleValue(escapeAttribute(value))`; this reports `url(&quot`.
    expect(escapeStyleValue('url("/a?x=1&y=2"); top: 0')).toBe(
        'url(&quot;/a?x=1&amp;y=2&quot;)',
    )
    // A WHOLE `style={expr}` IS A DECLARATION LIST and keeps the attribute escaping.
    expect(await serverOf('<div style={s}>x</div>', ['s'])).toContain(
        '__attributeMarkup("style", __slotValue(() => s.get()))',
    )
})

// 32.25 — `{raw(x)}` LOWERS IN AN ATTRIBUTE THE WAY IT DOES IN A TEXT SLOT. Left out of the
// attribute paths, the emitted markup called a bare `raw` no import binds. THE REVERT: drop
// the `raw` case from `Lowering.rewrite`; this reports `__attributeMarkup("href", raw(u))` against an import
// clause holding only `attributeMarkup` — a ReferenceError at render.
test('a raw call lowers in an attribute value too', async () => {
    const emitted = await serverOf('<a href={raw(u)}>x</a>', ['u'])
    expect(emitted).toContain(
        '__attributeMarkup("href", __slotValue(() => __raw(u.get())))',
    )
    expect(emitted).toContain('raw as __raw')
})

// 32.25, 32.57 — EVERY TEMPLATE EXPRESSION REFUSES `await`, AND `raw` LOWERS WHERE THE VALUE REACHES
// MARKUP. Both rode the proof's walk, which visits slots, attributes, conditions and subjects; a
// `{#for}` key, a prop and a listener were never walked, so `by await k` reached bun as a module
// that does not parse and a prop's `raw(html)` called whatever the file bound. A listener's and a
// key's `raw` never renders, so there it stays the file's — a markdown library's, say.
//
// THE REVERT: set `TEMPLATE_EXPRESSIONS` in `readsIn` to `PROVABLE` alone; the key's `await` is then
// not refused (`''` where the message is due). Set `RAW_LOWERED` to `PROVABLE`; the prop keeps the
// author's `raw(`. Set it to `TEMPLATE_EXPRESSIONS`; the listener and the key take `__raw(`.
const RAW_EVERYWHERE = `<script>
import Card from './Card.abide'

const html = '<b>x</b>'
const xs = [1]
</script>

<Card body={raw(html)}/>
{#for x of xs key raw(String(x))}<i>{x}</i>{/for}
<button onclick={() => raw(html)}>b</button>`

test('a key, a prop and a listener refuse await as a slot does, and only the prop lowers raw — 32.25, 32.57', async () => {
    expect(
        await refusal(
            serverOf(`<script>
const xs = [1]
const k = Promise.resolve(1)
</script>

{#for x of xs key await k}<i>{x}</i>{/for}`),
        ),
    ).toContain('a template position cannot await')
    // A listener that makes its own function may await in it, as a slot's may.
    expect(
        await refusal(
            serverOf('<button onclick={async () => await save()}>b</button>'),
        ),
    ).toBe('')

    const client = await clientOf(RAW_EVERYWHERE)
    // Held for teardown (33.28), the read is still the `__raw` one.
    expect(client).toContain('(hp0 = __raw(html))) }')
    expect(client).toContain('= (x, __at) => raw(String(x))')
    expect(client).toContain('addEventListener("click", () => raw(html))')
    // THE REVERT: drop `isFunctionLiteral`'s depth counter past a return type and this throws a
    // ReferenceError rather than binding.
    expect(
        await clientOf(
            '<script>const go = (): void => {}</script><button onclick={(event): void => go()}>b</button>',
        ),
    ).toContain('.addEventListener("click"')
    expect(await serverOf(RAW_EVERYWHERE)).toContain(
        '{ "body": () => (__raw(html)) }',
    )
})

// A PREFIX `!` DOES NOT END AN OPERAND and a keyword after a `.` is a property name. Read the
// other way each opened a scan that ran to the end of the file, and what came out still parsed as
// a document with nodes silently missing. THE REVERT: let `!` fall to `default` in `tokenize`'s
// `scan`, or drop its `.` test; the sibling element disappears.
test('a slot ends where it reads as ending', () => {
    const bang = parseAbide(
        `<p>{names.filter(n => !/['"]/.test(n)).length}</p><footer>after</footer>`,
    )
    expect(bang.template).toHaveLength(2)
    expect(bang.template[1]).toMatchObject({ kind: 'element', tag: 'footer' })

    const member = parseAbide('<p>{obj.in / 2}</p><em>after</em>')
    expect(member.template).toHaveLength(2)
    expect(member.template[1]).toMatchObject({ kind: 'element', tag: 'em' })

    // A POSTFIX `!` still ends one, which is the case the set was widened for.
    expect(
        parseAbide('<p>{count! / total}</p><em>after</em>').template,
    ).toHaveLength(2)
})

// `{:else}` MOVES BOTH STACKS. Swapping the children stack alone left the level stack naming an
// element the PREVIOUS arm opened, so its close tag popped the arm and everything after it landed
// in the FIRST arm — rendering on the opposite condition. THE REVERT: `stack.pop()` with no
// unwind beside it; `z` below moves to the `a` branch.
test('a close tag inside an else arm does not pop the arm', () => {
    const block = parseAbide('{#if a}<div>x{:else}y</div>z{/if}<p>after</p>')
        .template[0] as { branches: { subject: string; children: unknown[] }[] }
    expect(block.branches.map((branch) => branch.subject)).toEqual(['a', ''])
    expect(block.branches[0]?.children).toHaveLength(1)
    expect(block.branches[1]?.children).toHaveLength(1)
})

// The scanner answers a CONTEXTUAL KEYWORD kind for `type`, `from`, `of`, `as`, … wherever they
// stand, so those declarations never reached `TypeSession` and the page rendered the `Reactive`
// itself. And a declarator list ends at the STATEMENT: `semicolons: "asNeeded"` is the house
// style, so read to the next `;` the list ran into the following `function pair<A, B>` and
// reported its TYPE parameter as a binding. THE REVERT for each is its own test below.
test('a declaration is collected whatever kind the scanner gives its name', async () => {
    expect(
        await declared(
            "let type = reactive('a')\nlet count = reactive(1)\nlet from = reactive(2)",
            ['type', 'count', 'from'],
        ),
    ).toEqual(['count', 'from', 'type'])
})

test('a declarator list ends at the statement, not at the next semicolon', async () => {
    expect(
        await declared(
            'const total = reactive(0)\nfunction pair<A, B>(a: A, b: B) { return [a, b] }',
            ['total'],
        ),
    ).toEqual(['total'])
    // A list that really does continue over a line break still does.
    expect(
        await declared(
            'let a = reactive(0),\n b = reactive(1),\n c = reactive(2)',
            ['a', 'b', 'c'],
        ),
    ).toEqual(['a', 'b', 'c'])
})

// BOTH END TAGS ARE OPTIONAL, and with `</head>` absent the head anchor collapsed onto the body's
// — so the page's `<title>`, `<meta>` and stylesheet links were written after the mount point,
// INSIDE `<body>`. The opening `<body` is the next anchor down and is where the head still ends.
// THE REVERT: `headFound === -1 ? bodyAt : headFound` in `render`; the title below lands after
// `<div id="app">`.
test('a shell with no closing head tag still gets its head content', async () => {
    const { default: Page } = await import(
        `${temporaryModule({ 'Page2.ts': await serverOf(PAGE) })}/Page2.ts`
    )
    const shell =
        '<!doctype html><html><body><div id="app"></div></body></html>'
    let out = ''
    out += new TextDecoder().decode(await renderDocument(Page, shell))

    // Present first: a title dropped altogether is at -1, which is before `<body>` too.
    expect(out).toContain('<title>abide</title>')
    expect(out.indexOf('<title>abide</title>')).toBeLessThan(
        out.indexOf('<body>'),
    )
    expect(out).toContain('<h1 class="title">abide</h1>')
})

// EVERY FRAMEWORK NAME IS BOUND UNDER `__`, the runtime's as much as the escaping. A
// `<script module>` is module scope in the client entry, so an author's `setText` or `Scope` there
// shared a scope with the runtime import made as written. THE REVERT: bind runtime names as written
// in `importClause`; the module then fails to parse with `"setText" has already been declared`.
test("an author's module-scope name cannot collide with a runtime import", async () => {
    const client = await clientOf(
        `<script module>const setText = 1; const Scope = 2</script>
<script>let n = reactive(0)</script>
<p>{n}</p>{#if n}<b>{n}</b>{/if}`,
        ['n'],
    )
    let thrown: unknown
    try {
        new Bun.Transpiler({ loader: 'js' }).transformSync(client)
    } catch (error) {
        thrown = error
    }
    expect(thrown).toBeUndefined()
})

// 32.71 — A PLAIN REACTIVE `class={expr}` BESIDE A `class:name` IS BOUND WITH IT, as one group
// written through the class list — never through `setAttribute('class', …)`, which would replace
// the whole token list and take the directive's class with it. THE REVERT: make `sharedGroupOf` answer `undefined`; the class is left
// unbound and `__setClassGroup` is missing here.
test('a class beside a class: directive writes its own tokens — 32.71', async () => {
    const both = await clientOf('<div class={c} class:on={x}>t</div>', [
        'c',
        'x',
    ])
    expect(both).toContain('__setClassGroup(__a0, "on", c.get(), [x.get()])')
    expect(both).not.toContain('__setAttribute(')
    // ALONE IT IS AN ORDINARY BINDING.
    expect(await clientOf('<div class={c}>t</div>', ['c'])).toContain(
        '__setAttribute',
    )
})

// 32.71 — A PLAIN REACTIVE `style={expr}` BESIDE A `style:prop` IS BOUND WITH IT, as one group
// written through the CSSOM — never through `setAttribute('style', …)`, which would replace every
// declaration and take the directive's property with it. THE REVERT: make `sharingOf` answer
// `undefined` for a `style` group; the plain `style` is left unbound and `__setStyleGroup` is
// missing here.
test('a style beside a style: property writes as one group — 32.71', async () => {
    const both = await clientOf('<div style={s} style:width={w}>x</div>', [
        's',
        'w',
    ])
    expect(both).toContain('__setStyleGroup(__a0, "width", ')
    expect(both).not.toContain('__setStyleProperty')
    expect(both).not.toContain('__setAttribute')
    // ALONE IT IS AN ORDINARY BINDING.
    expect(await clientOf('<div style={s}>x</div>', ['s'])).toContain(
        '__setAttribute',
    )
})

// AN ELEMENT THAT IS BOTH A PARENT AND A BINDING SITE OF ITS OWN is found ONCE. The element
// carrying a listener AND a bound attribute — the common case 32.3 creates — is one position in
// the walk, and its children are found from it; the listener and the attribute each CHECK that
// node rather than finding it again.
test('a bound element is found once and read by everything that binds it', async () => {
    const client = await clientOf(
        '<section><div onclick={() => { n = n + 1 }} class={tone}><p>{n}</p><p>{tone}</p></div></section>',
        ['n', 'tone'],
    )
    // `__c1` IS the `<div>`, and the two runs under it are found through it.
    expect(client).toContain('const __c1 = __c0?.firstChild\n')
    expect(client).toContain('const __c2 = __c1?.firstChild\n')
    expect(client).toContain('const __c4 = __c2?.nextSibling\n')
    expect(client).toContain('__elementHere(__c1, "div").addEventListener')
    expect(client).toContain('const __a1 = __elementHere(__c1, "div")')
    // One `const` per position: nothing is walked to twice.
    expect(client.match(/const __c1 =/g) ?? []).toHaveLength(1)
})

// HOW OFTEN A REGION IS MADE DECIDES HOW THE BROWSER MAKES IT. An arm on a page is made once a swap
// and is PARSED — one parse of a whole region costs what building it costs and ships as the smaller
// string. An arm inside a row is made once a ROW and is BUILT — a parse a row was 29 ms against 5 ms
// at a thousand rows (`selectedRowShare.ts`). A component's own arm can stand in a row, so it builds.
//
// THE REVERT: drop the `!sink.repeated` answer in `emitMaker`. Every region then builds, the page's
// arm below included, and the docs client measured +4.3% gzipped for it.
test('a region made once is parsed, and one made once a row is built', async () => {
    const source =
        '<script>let rows = reactive([1])\nlet on = reactive(true)</script>' +
        '{#if on}<p>page</p>{/if}<ul>{#for row of rows}<li>{#if on}<b>row</b>{/if}</li>{/for}</ul>'
    const { file, answer } = await typed(source, ['rows', 'on'])
    const once = emitClient(file, answer, 'routed')
    const page = once.slice(
        once.indexOf('function rg0_a0_build'),
        once.indexOf('function rg0_a0_build') + 200,
    )
    expect(page).toContain('__markupNodes(__parent')
    expect(page).not.toContain('createElement')
    // The arm inside the row: built.
    expect(once).toContain('__document.createElementNS(__space, "b")')
    // A component's own arm: built, because the component can stand in a row.
    const invoked = emitClient(file, answer, 'invoked')
    expect(invoked).toContain('__document.createElementNS(__space, "p")')
})

// 39.1 THROUGH A COMPONENT IN THE HEAD. A child invoked inside `<head>` is called from the HEAD
// expression, and its own contributions are collected into the same array a child in the body
// pushes to — so the array is declared wherever EITHER invokes one.
//
// THE REVERT: decide `heads` from `body` alone in `emitComponent`. The render then throws
// `ReferenceError: __heads is not defined` where the child's `<meta>` is due in the head.
test('a component invoked inside the head contributes to it', async () => {
    const dir = servedModules({
        'Seo.abide': {
            server: await serverOf(
                '<head><meta name="description" content="d"/></head><span>s</span>',
            ),
        },
        'Page.abide': {
            server: await serverOf(
                `<script>\nimport Seo from './Seo.abide'\n</script>\n<head><Seo/></head><p>x</p>`,
            ),
        },
    })
    const { default: Page } = await import(`${dir}/Page.abide?component`)
    let out = ''
    out += new TextDecoder().decode(
        await renderDocument(
            Page,
            '<!doctype html><html><head></head><body></body></html>',
        ),
    )
    const meta = out.indexOf('<meta name="description" content="d">')
    expect(meta).toBeGreaterThan(-1)
    expect(meta).toBeLessThan(out.indexOf('</head>'))
    expect(out).toContain('<p>x</p>')
})

// 19.11 — A SLOT IS ONE EXPRESSION, whatever it holds, and the emit splices it into an argument list
// and an initializer. A comma expression spliced bare is two arguments, or a second declarator;
// a trailing line comment spliced bare comments out the parentheses after it.
//
// THE REVERT: hand the lowered text back as written from `Lowering.slot`. The comma slot's client
// module then fails to parse, and the commented one's server module fails to build: 2 of 2 wrong.
test('a slot holding a comma or a trailing comment is one expression', async () => {
    const rendered: string[] = []
    const transpiler = new Bun.Transpiler({ loader: 'ts' })
    for (const slot of ['a, b', 'b // the second\n']) {
        const source = `<script>\nconst a = 'first'\nconst b = 'second'\n</script>\n<p>{${slot}}</p>`
        const dir = temporaryModule({ 'Page.ts': await serverOf(source) })
        try {
            // The client half splices the same text into a `const`, where a bare comma is a
            // second declarator with no initializer.
            transpiler.transformSync(emitClient(parseAbide(source)))
            const { default: Page } = await import(`${dir}/Page.ts`)
            let out = ''
            out += new TextDecoder().decode(
                await renderDocument(
                    Page,
                    '<!doctype html><html><head></head><body></body></html>',
                ),
            )
            rendered.push(/<p>(.*?)<\/p>/.exec(out)?.[1] ?? out)
        } catch (thrown) {
            rendered.push(String(thrown))
        }
    }
    expect(rendered).toEqual(['second', 'second'])
})

// 41.6 — A `<script>` OF IMPORTS ALONE IS NO SETUP: what is left once they are excised is the empty
// statements standing in for them (38.97), and a mount pays nothing for those. THE REVERT: read any
// non-blank body as a setup (`body.trim() !== ''`) and the client mount opens a `Scope`, collects
// watches and wraps a `try` per instance, and the server counts calls around a build it writes twice.
test('a script of imports alone opens no setup on either side — 41.6', async () => {
    const source =
        "<script>import Card from './Card.abide'</script><div><Card /></div>"
    const client = await clientOf(source)
    const server = await serverOf(source)
    expect({
        collects: client.includes('collectWatches'),
        tries: client.includes('__inSetup'),
        counts: server.includes('callsInRender'),
    }).toEqual({ collects: false, tries: false, counts: false })
    // Static, it is the no-op a script-less file is — and its import still runs in the browser.
    // THE REVERT: test `setup.body === ''` in the static early return -> a mount with a `;` in it.
    const quiet = await clientOf(
        "<script>import { TITLE } from './TITLE.ts'</script><p>hi</p>",
    )
    expect({
        imports: quiet.includes("from './TITLE.ts'"),
        mounts: quiet.includes('function mount'),
    }).toEqual({ imports: true, mounts: false })
})

// 41.28 — A BARE PROBE IS A CALL, NOT THE WORDS: the markup's text is emitted as string literals, and
// a component that only says "ready()" renders in its own turn. THE REVERT: test the emitted markup
// with a regex rather than its tokens, and the text alone defers the component.
test('a bare probe defers a component, and the words in its text do not — 41.28', async () => {
    const imported = "<script>import { ready } from '@abide/abide'</script>"
    const said = await serverOf(`${imported}<p>Call ready() now</p>`)
    const called = await serverOf(`${imported}<p>{ready() ? 'a' : 'b'}</p>`)
    expect({
        said: said.includes('__settledAt'),
        called: called.includes('__settledAt'),
    }).toEqual({ said: false, called: true })
})
