// 34.4, 34.5 — A COMPONENT'S `<style>`, SCOPED: the rewrite on its own, and a built app whose markup
// and linked stylesheet carry it (spawned, for `serve.test.ts`'s reason).

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { compileApp } from '#compiler/compileApp.ts'
import { namesViewTransition, scopeCss } from '#compiler/scopeStyles.ts'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

// 34.4 — THE RIGHTMOST COMPOUND REQUIRES THE TOKEN, ahead of a pseudo-element; 34.5 — `:global(…)`
// is unwrapped and exempts its compound. THE REVERT: append the token to every compound; the
// descendant selector requires it on `.card` as well, and the list below reads `.card[a-t] p[a-t]`.
test('every selector requires the token on its rightmost compound — 34.4, 34.5', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(scoped('.card p { color: red }')).toBe('.card p[a-t] { color: red }')
    expect(scoped('a:hover, b::before{x:y}')).toBe(
        'a:hover[a-t], b[a-t]::before{x:y}',
    )
    expect(scoped('p:after{x:y}')).toBe('p[a-t]:after{x:y}')
    expect(scoped(':global(body) .x > .y{x:y}')).toBe('body .x > .y[a-t]{x:y}')
    expect(scoped('.x :global(.y){x:y}')).toBe('.x .y{x:y}')
    expect(scoped('@media (min-width: 40em) { .x { a: b } }')).toBe(
        '@media (min-width: 40em) { .x[a-t] { a: b } }',
    )
    expect(
        scoped('@keyframes pulse { from { opacity: 0 } to { opacity: 1 } }'),
    ).toBe('@keyframes pulse { from { opacity: 0 } to { opacity: 1 } }')
    expect(scoped('input[type="a,b"] {x:y}')).toBe(
        'input[type="a,b"][a-t] {x:y}',
    )
})

// 34.31 — THE VIEW-TRANSITION TREE HANGS OFF THE DOCUMENT ROOT, which never carries a token, so a
// compound that is only a `::view-transition…` pseudo-element is left bare; one with a selector
// ahead of it is scoped as any other. THE REVERT: drop the `VIEW_TRANSITION_PSEUDO` check in
// `withToken`; the first reads `[a-t]::view-transition-group(*)`, which matches nothing.
test('a bare view-transition pseudo-element carries no token — 34.31', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(
        scoped('::view-transition-group(*) { animation-duration: 0.2s }'),
    ).toBe('::view-transition-group(*) { animation-duration: 0.2s }')
    expect(scoped('.x::view-transition-new(a){x:y}')).toBe(
        '.x[a-t]::view-transition-new(a){x:y}',
    )
})

// A COMMENT IS NOT A COMBINATOR, and a newline is one. THE REVERT: count only a space, comments
// included; the last space is inside the comment, the compound reads `it. */\n:global(.y)`, and
// the rule the comment explains is scoped to `.y[a-t]` — dogfood's own `:global` example did this.
test('a comment on its own line ahead of a selector leaves the rightmost compound alone — 34.4, 34.5', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(scoped('/* reaches\n   it. */\n:global(.y){x:y}')).toBe(
        '/* reaches\n   it. */\n.y{x:y}',
    )
    expect(scoped('.x\n.y{x:y}')).toBe('.x\n.y[a-t]{x:y}')
})

// A COMMENT AHEAD OF AN AT-RULE does not make it a selector. THE REVERT: test the prelude for `@`
// as written; the comment comes first, `@media (x)` is scoped as a selector, `.x` inside it is
// copied with no token, and the `@keyframes` prelude reads `@keyframes pulse[a-t]`.
test('a comment directly above an at-rule leaves it an at-rule — 34.4', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(scoped('/* wide */\n@media (x) { .x { a: b } }')).toBe(
        '/* wide */\n@media (x) { .x[a-t] { a: b } }',
    )
    expect(
        scoped('.y{x:y}\n/* a */ /* b */\n@keyframes pulse { from { x: y } }'),
    ).toBe('.y[a-t]{x:y}\n/* a */ /* b */\n@keyframes pulse { from { x: y } }')
})

// 34.4 REACHES A NESTED RULE. `.card { .title {…} }` is `.card .title` to a browser, so a nested
// selector left as written styles a child component's `.title` inside the card; and a grouping
// at-rule the walk did not know was copied whole, so `@starting-style { .x {…} }` reached every
// `.x` in the document.
//
// THE REVERT: copy a qualified rule's body as written and drop `starting-style` and `scope` from
// `NESTING`. 5 of the 5 nested selectors below then carry no token.
test('a nested rule and a grouping at-rule require the token too — 34.4', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(
        scoped('.card { color: red; .title { color: blue } & > p { x: y } }'),
    ).toBe(
        '.card[a-t] { color: red; .title[a-t] { color: blue } & > p[a-t] { x: y } }',
    )
    expect(scoped('.card { @media (x) { .title { x: y } } }')).toBe(
        '.card[a-t] { @media (x) { .title[a-t] { x: y } } }',
    )
    expect(scoped('@starting-style { .x { opacity: 0 } }')).toBe(
        '@starting-style { .x[a-t] { opacity: 0 } }',
    )
    expect(scoped('@scope (.card) { img { x: y } }')).toBe(
        '@scope (.card) { img[a-t] { x: y } }',
    )
    // A declaration's own `;` inside a value is not a statement's end.
    expect(scoped('.x { background: url("a;b{c}") }')).toBe(
        '.x[a-t] { background: url("a;b{c}") }',
    )
})

const CARD = `<script>
import { props } from '@abide/abide'

const { title } = props<{ title: string }>()
</script>

<article class="card"><h2>{title}</h2><slot/></article>

<style>
.card h2 { color: rebeccapurple }
:global(body) .card { margin: 0 }
</style>`

const PAGE = `<script>
import Card from '#src/lib/Card.abide'
</script>

<main><Card title="first"><p id="passed">from the page</p></Card></main>

<style>
main { padding: 1rem }
</style>`

let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;({ base, stop } = await serveApp({
        'index.abide': PAGE,
        'lib/Card.abide': CARD,
    }))
}, 30_000)

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// 34.4 — EACH COMPONENT'S ELEMENTS CARRY ITS OWN TOKEN, and markup a caller passes between a child's
// tags carries the CALLER's; the linked stylesheet holds both components' rules, scoped.
test("each component's elements carry its token, and the stylesheet is scoped — 34.4", async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    const card = /<article class="card" (a-[a-z0-9]+)>/.exec(
        html,
    )?.[1] as string
    const page = /<main (a-[a-z0-9]+)>/.exec(html)?.[1] as string
    expect(card).toBeDefined()
    expect(page).toBeDefined()
    expect(card).not.toBe(page)
    expect(html).toContain(`<h2 ${card}>first</h2>`)
    expect(html).toContain(`<p id="passed" ${page}>from the page</p>`)

    const sheet = /href="(\/__abide\/client\/[^"]+\.css)"/.exec(
        html,
    )?.[1] as string
    const css = await (await Bun.fetch(`${base}${sheet}`)).text()
    expect(css).toContain(`h2[${card}]`)
    expect(css).toContain(`main[${page}]`)
    expect(css).not.toContain(':global')
})

// 39.7 — A PROPERTY, A PSEUDO-ELEMENT OR THE AT-RULE turns view transitions on, and the same words
// in a comment, a string or a custom property's name do not. THE REVERT: test the stylesheet with
// `includes('view-transition')`; the four refusals below read true.
test('a stylesheet names a view transition by a rule, not by the words — 39.7', () => {
    expect(namesViewTransition('.total { view-transition-name: total }')).toBe(
        true,
    )
    expect(namesViewTransition('::view-transition-old(root) { a: b }')).toBe(
        true,
    )
    expect(namesViewTransition('@view-transition { navigation: auto }')).toBe(
        true,
    )
    expect(
        namesViewTransition('/* view-transition-name: total */ .x { a: b }'),
    ).toBe(false)
    expect(
        namesViewTransition('.x::after { content: "view-transition" }'),
    ).toBe(false)
    expect(namesViewTransition('.x { --view-transition-name: total }')).toBe(
        false,
    )
    expect(namesViewTransition('.x { color: red }')).toBe(false)
})

// 39.8 — DECIDED BY THE BUILD, PER ROUTE, written into the route table the client boots from: a page
// whose own style names one, a page that imports a component whose style does, and a page under a
// layout that does. THE REVERTS: read only the page's own style, and `/card` and `/inside/plain`
// read false; mark every route once any file names one, and `/` reads true.
test('the build turns view transitions on per route, from the styles its page reaches — 39.8', async () => {
    const named = '<style>\n.total { view-transition-name: total }\n</style>'
    const compiled = await compileApp(
        temporaryModule({
            'package.json': JSON.stringify({
                name: 'transition-fixture',
                type: 'module',
                imports: { '#src/*': './*' },
            }),
            'index.abide':
                '<main><p class="total">1</p></main>\n\n<style>\n.total { color: red }\n</style>',
            'own/index.abide': `<main><p class="total">1</p></main>\n\n${named}`,
            'Card.abide': `<p class="total">1</p>\n\n${named}`,
            'card/index.abide':
                "<script>\nimport Card from '../Card.abide'\n</script>\n\n<main><Card /></main>",
            'inside/layout.abide': `<div class="total"><slot /></div>\n\n${named}`,
            'inside/plain/index.abide': '<main>plain</main>',
        }),
    )
    const table = compiled.tables['routes.ts'] ?? ''
    const flag = (pattern: string) =>
        new RegExp(
            `pattern: "${pattern}",[^\n]*transitions: (true|false)`,
        ).exec(table)?.[1]
    expect(flag('/')).toBe('false')
    expect(flag('/own')).toBe('true')
    expect(flag('/card')).toBe('true')
    expect(flag('/inside/plain')).toBe('true')
    expect(table).toContain('startRouter(routes, host)')
})

// 34.4, 34.5 — WHAT STANDS IN A STRING, A COMMENT OR PARENTHESES IS NO PART OF THE SELECTOR'S OWN SHAPE. THE
// REVERTS: trim a selector's spaces alone, and the first reads `.card /* the card */[a-t]`, a descendant;
// search the text for a pseudo-element, and the token lands inside the string, `[href^="[a-t]::"]`, and
// inside the `:is(`; count every parenthesis in `unwrapGlobal`, and the last reads `a[title=""]).x`.
test('a comment after a selector, and a colon or parenthesis in a string, leave it as it is — 34.4, 34.5', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(scoped('.card /* the card */ {x:y}')).toBe(
        '.card[a-t] /* the card */ {x:y}',
    )
    expect(scoped('.x /* a */ /* b */, .y{x:y}')).toBe(
        '.x[a-t] /* a */ /* b */, .y[a-t]{x:y}',
    )
    expect(scoped('/* ahead */ .x{x:y}')).toBe('/* ahead */ .x[a-t]{x:y}')
    expect(scoped('.x[href^="::"]{x:y}')).toBe('.x[href^="::"][a-t]{x:y}')
    expect(scoped('.x:is(.a::before, .b){x:y}')).toBe(
        '.x:is(.a::before, .b)[a-t]{x:y}',
    )
    expect(scoped('.x:hover::before{x:y}')).toBe('.x:hover[a-t]::before{x:y}')
    expect(scoped(':global(a[title=")"]) .x{x:y}')).toBe(
        'a[title=")"] .x[a-t]{x:y}',
    )
    expect(scoped('.x[title=":global(a)"]{x:y}')).toBe(
        '.x[title=":global(a)"][a-t]{x:y}',
    )
})

// 34.4 — THE REVERTS: match the trailing comments with a pattern that knows no string, and the token stands in
// one, `[href="[a-t]/*"]`; skip no escape in `skipOpaque`, and `.md\\:before` reads `.md\\[a-t]:before`.
test('a comment opened in a string, and an escaped colon, are the selector’s own — 34.4', () => {
    const scoped = (css: string) => scopeCss(css, 'a-t')
    expect(scoped('.a[href="/*"] .b /* c */ {x:y}')).toBe(
        '.a[href="/*"] .b[a-t] /* c */ {x:y}',
    )
    expect(scoped('.md\\:before{x:y}')).toBe('.md\\:before[a-t]{x:y}')
})
