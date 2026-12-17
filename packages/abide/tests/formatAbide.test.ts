// 38.125-38.129 — `abide format`: every piece of a `.abide` that is code formatted by `bun fmt` under
// the options it reads for the file, the markup indented by its nesting, and nothing the parser
// reads changed. Each fixture carries its own `[fmt]`, so what is printed is what that config asks
// for rather than whatever a directory above the repo holds.

import { afterAll, expect, test } from 'bun:test'
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { formatAbide, type Formatted } from '#compiler/formatAbide.ts'
import { parseAbide } from '#compiler/parseAbide.ts'
import { sameTemplate } from '#compiler/sameTemplate.ts'
import type { ElementNode } from '#compiler/TemplateNode.ts'

import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const BIN = Bun.fileURLToPath(new URL('../bin/abide.ts', import.meta.url))

const FMT = `[fmt]
semi = false
singleQuote = true
tabWidth = 4
`

// OUTSIDE THE REPO, where `temporaryModule` is not by default: `.test-modules` is gitignored, and
// `bun fmt` hands an ignored file back as it stands, so every fixture there formatted to itself.
const OUTSIDE_REPO = `${tmpdir()}/`
afterAll(removeTemporaryModules)

async function formatted(text: string, fmt = FMT): Promise<Formatted> {
    const app = temporaryModule(
        { 'bunfig.toml': fmt, 'index.abide': text },
        OUTSIDE_REPO,
    )
    return await formatAbide(`${app}/index.abide`, text)
}

// THE REVERT: hand the script and the style back as written; neither moves.
test('a script block and a style are formatted by bun fmt under the options it reads — 38.125', async () => {
    const { text, findings } = await formatted(`<script>
import {reactive} from "@abide/abide";
let count=reactive(0);
</script>

<p>{count}</p>

<style>
p{color:red;margin:0 0}
</style>
`)
    expect(findings).toEqual([])
    expect(text).toBe(`<script>
import { reactive } from '@abide/abide'
let count = reactive(0)
</script>

<p>{count}</p>

<style>
p {
    color: red;
    margin: 0 0;
}
</style>
`)
})

// THE REVERT: skip the expression batch; every slot, attribute and head keeps its spacing.
test('every expression a slot, an attribute, a spread or a block head holds is formatted — 38.126', async () => {
    const { text, findings } = await formatted(`<div {...rest}>
    {#if count>1}
        <p title={count+1}>{ count*2 }</p>
    {:else if count===1}
        <p>one</p>
    {/if}
    {#for item,index of items.filter(x=>x.ok) key item.id}
        <b>{index}</b>
    {/for}
</div>
`)
    expect(findings).toEqual([])
    expect(text).toBe(`<div {...rest}>
    {#if count > 1}
        <p title={count + 1}>{count * 2}</p>
    {:else if count === 1}
        <p>one</p>
    {/if}
    {#for item, index of items.filter((x) => x.ok) key item.id}
        <b>{index}</b>
    {/for}
</div>
`)
})

// A HEAD WHOSE SUBJECT ENDS ON A KEYWORD-NAMED MEMBER (`proposed.from`) keeps its `key` apart, so
// `bun fmt` takes the subject alone and may drop its parentheses. THE REVERT: `ENDS_SUBJECT` alone
// in `forSeparators`; the subject and the key reach `bun fmt` as one expression, `(proposed.from)
// key tag.id` does not parse, and the file is refused (38.128) with one finding.
test('a for head over a keyword-named member formats and round-trips — 38.126, 38.127', async () => {
    const source = `{#for tag of (proposed.from)   key tag.id}
    <b>{tag.id}</b>
{/for}
`
    const first = await formatted(source)
    expect(first.findings).toEqual([])
    expect(first.text).toBe(`{#for tag of proposed.from key tag.id}
    <b>{tag.id}</b>
{/for}
`)
    const second = await formatted(first.text)
    expect(second.findings).toEqual([])
    expect(second.text).toBe(first.text)
})

// THE REVERT: dedent only the lines after the first of an argument `bun fmt` broke onto lines of its
// own; the expression opens one indent in from its brace, `{    name`.
test('an expression too long for its line opens at its brace — 38.126', async () => {
    const source = `<span>
    {name.split(' ').map((word) => word.charAt(0)).join('')}
    <code>{'a string far too long to fit on the line it stands on, so bun fmt breaks the call'}</code>
</span>
`
    const first = await formatted(source)
    expect(first.text).toBe(`<span>
    {name
        .split(' ')
        .map((word) => word.charAt(0))
        .join('')}
    <code>{'a string far too long to fit on the line it stands on, so bun fmt breaks the call'}</code>
</span>
`)
    expect((await formatted(first.text)).text).toBe(first.text)
    expect(sameTemplate(parseAbide(source), parseAbide(first.text))).toBe(true)
})

// THE REVERT: drop the `fit` check; `'b'` lands inside `class='…'` and the attribute ends there.
test('an expression the printer would let out of its attribute value is kept as written — 38.126', async () => {
    const { text } =
        await formatted(`<p class='a {on?"b":"c"}' data-x=x{n+1}>x</p>
`)
    expect(text).toBe(`<p class='a {on?"b":"c"}' data-x=x{n+1}>x</p>
`)
})

// THE REVERT: indent every break by depth alone; the `else` arm is indented under its own block.
test('the markup is indented by its element and block nesting — 38.127', async () => {
    const { text } = await formatted(`<main>
<section>
<h1>Title</h1>
</section>
        {#if on}
  <p>on</p>
      {:else}
<p>off</p>
            {/if}
</main>
`)
    expect(text).toBe(`<main>
    <section>
        <h1>Title</h1>
    </section>
    {#if on}
        <p>on</p>
    {:else}
        <p>off</p>
    {/if}
</main>
`)
})

// THE REVERT: match a close tag to its open one case-sensitively; `</card>` then closes nothing and
// the `<div>` after it is indented one level too deep — `    <div>`.
test('a close tag closes its element whatever its case, as the parser reads it — 38.127', async () => {
    const { text } = await formatted(`<Card>
<p>x</p>
</card>
<div>
<span>y</span>
</div>
`)
    expect(text).toBe(`<Card>
    <p>x</p>
</card>
<div>
    <span>y</span>
</div>
`)
})

// THE REVERT: drop `keepsKind`; the second span gains indentation, so 33.17 no longer drops the
// newline between the two and the page grows a space it never had.
test('a run 33.17 drops between two nodes gains no indentation — 38.127', async () => {
    const source = `<p>
    <span>a</span>
<span>b</span>
</p>
`
    const { text } = await formatted(source)
    expect(text).toBe(source)
    expect(parseAbide(text).template).toEqual(parseAbide(source).template)
})

// THE REVERT: indent the lines of a printed expression without asking the scanner where its
// template literals are; the second line of the string moves and the value changes with it.
test('a <pre>, and the lines of a template literal, stay as written — 38.127', async () => {
    const { text } = await formatted(`<div>
<p>{\`one
two\`}</p>
<pre>
  keep   this
</pre>
</div>
`)
    expect(text).toBe(`<div>
    <p>{\`one
two\`}</p>
<pre>
  keep   this
</pre>
</div>
`)
})

// THE REVERT: have `sameTemplate` answer `true`; the three changes the emitter's own guards keep it
// from making read as the template they are not.
test('a file that would parse to a different template is told apart from one re-indented — 38.127', () => {
    const same = (before: string, after: string) =>
        sameTemplate(parseAbide(before), parseAbide(after))
    expect(
        same(
            `<script>\nimport b from './b.ts'\nimport a from './a.ts';\n</script>\n<div>\n<p>{ f(a,b) }</p>\n</div>\n`,
            `<script>\n    import a from './a.ts'\n    import b from './b.ts'\n</script>\n<div>\n    <p>{f(a, b)}</p>\n</div>\n`,
        ),
    ).toBe(true)
    // A whitespace run between two nodes that gains indentation is one 33.17 no longer drops.
    expect(
        same(`<p><b>a</b>\n<b>b</b></p>\n`, `<p><b>a</b>\n    <b>b</b></p>\n`),
    ).toBe(false)
    // A line moved inside a template literal is a different string.
    expect(same('<p>{`one\ntwo`}</p>\n', '<p>{`one\n    two`}</p>\n')).toBe(
        false,
    )
    expect(same('<a title="x y">a</a>\n', '<a title="x  y">a</a>\n')).toBe(
        false,
    )
})

// THE REVERT: compare a script block as its tokens in any order, as `sameTemplate` did; the two
// imports `sortImports` merges into one lose an `import`, a `{`, a `}` and a `from`, the file reads as
// a different template, and it is kept as written with one finding.
test('imports sortImports merges and reorders read as the same template — 38.127', async () => {
    const { text, findings } = await formatted(
        `<script>
import { b } from './words.ts'
import { z } from './z.ts'
import { a } from './words.ts'
</script>

<p>{a}{b}{z}</p>
`,
        `${FMT}sortImports = true\n`,
    )
    expect(findings).toEqual([])
    expect(text).toBe(`<script>
import { a, b } from './words.ts'
import { z } from './z.ts'
</script>

<p>{a}{b}{z}</p>
`)
})

// THE REVERT: the same; the merge reads as a different template (false where true), and the
// statement moved past another as the same one, its tokens being the same multiset.
test('an import that binds or loads something else, or a statement moved, is a different template — 38.127', () => {
    const script = (code: string) =>
        parseAbide(`<script>\n${code}\n</script>\n<p>{a}</p>\n`)
    const before = script(
        `import { a } from './w.ts'\nimport { b } from './w.ts'\nlet x = 1\nlet y = 2`,
    )
    expect(
        sameTemplate(
            before,
            script(`import { a, b } from './w.ts'\nlet x = 1\nlet y = 2`),
        ),
    ).toBe(true)
    for (const after of [
        `import { a, b as c } from './w.ts'\nlet x = 1\nlet y = 2`,
        `import { a } from './w.ts'\nimport { b } from './v.ts'\nlet x = 1\nlet y = 2`,
        `import { a, type b } from './w.ts'\nlet x = 1\nlet y = 2`,
        `import { a, b } from './w.ts'\nlet y = 2\nlet x = 1`,
    ])
        expect(sameTemplate(before, script(after))).toBe(false)
})

// THE REVERT: keep a leading `|` or `&` among `sameTemplate`'s tokens; the union `bun fmt` breaks
// over lines reads as a different template, it is kept as written with one finding, and the two
// spellings of each type below read as two.
test('a union or an intersection bun fmt leads with its operator is the same template — 38.127', async () => {
    const { text, findings } = await formatted(`<script>
type Kind = 'alpha-long-name' | 'beta-long-name' | 'gamma-long-name' | 'delta-long-name' | 'epsilon'
let kind: Kind = 'alpha-long-name'
</script>

<p>{kind}</p>
`)
    expect(findings).toEqual([])
    expect(text).toContain(
        `type Kind =\n    | 'alpha-long-name'\n    | 'beta-long-name'`,
    )
    const script = (code: string) =>
        parseAbide(`<script>\n${code}\n</script>\n<p>{a}</p>\n`)
    const pairs = (...each: [string, string][]) => each
    for (const [leading, inline] of pairs(
        [
            `type K = {\n    kind:\n        | 'a'\n        | 'b'\n}`,
            `type K = { kind: 'a' | 'b' }`,
        ],
        [`type K =\n    & A\n    & B`, `type K = A & B`],
        [
            `let f = (x: | A | B): | A | B => x`,
            `let f = (x: A | B): A | B => x`,
        ],
        [`type K = Array<\n    | A\n    | B\n>`, `type K = Array<A | B>`],
        [`type K = [\n    | A\n    | B,\n]`, `type K = [A | B]`],
        [
            `type K<T> = T extends A ? | B | C : D`,
            `type K<T> = T extends A ? B | C : D`,
        ],
    ))
        expect(sameTemplate(script(leading), script(inline))).toBe(true)
    // An operator between two operands is the type's, and moving or swapping one is a change.
    for (const [before, after] of pairs(
        [`type K = A | B`, `type K = A & B`],
        [`type K = A | B`, `type K = | A B`],
        [`let x = a | b`, `let x = a & b`],
        [`type K = A | B | C`, `type K = A | C`],
    ))
        expect(sameTemplate(script(before), script(after))).toBe(false)
})

// THE REVERT: return the batch's refusal for the whole file; the slot that parses is left as
// written too.
test('a piece bun fmt refuses is kept as written and reported on its line, and the rest formatted — 38.128', async () => {
    const { text, findings } = await formatted(`<script>
let a = (
</script>

<p>{ b+1 }</p>
<p>{ c + }</p>
`)
    expect(text).toBe(`<script>
let a = (
</script>

<p>{b + 1}</p>
<p>{ c + }</p>
`)
    expect(findings.map((finding) => finding.line)).toEqual([6, 2])
})

test('a file the parser refuses is kept as written — 38.128', async () => {
    const source = `<script lang="ts">let a = 1</script>\n`
    const { text, findings } = await formatted(source)
    expect(text).toBe(source)
    expect(findings).toHaveLength(1)
})

test('a formatted file formats to itself', async () => {
    const first = await formatted(`<main>
<ul>
{#for item of items}<li class={item.on?'on':'off'}>{item.name}</li>{/for}
</ul>
<button onclick={() => { count = count + 1 }}>+</button>
</main>
`)
    const second = await formatted(first.text)
    expect(second.text).toBe(first.text)
})

// THE REVERT: hand `bun fmt` each piece as it stands rather than `dedented`; `bun fmt` keeps a
// block comment's lines after its first as written, abide indents them again where the piece
// stands, and every run moves them further right — the `{#if}` setup's by 8 columns a run.
test('a block comment formats to itself in every kind of script, at every depth — 38.137', async () => {
    const comment = (indent: string): string =>
        `${indent}/* first\n${indent}   second */\n${indent}let x${indent.length} = 1`
    const source = `<script module>
${comment('    ')}
</script>
<script server>
${comment('    ')}
</script>
<script>
${comment('    ')}
</script>
<style>
    /* first
       second */
    p { color: red; }
</style>
{#component Row()}
    <script>
${comment('        ')}
    </script>
    <p>row</p>
{/component}
<main>
    {#if a}
        <script>
${comment('            ')}
        </script>
        <div>
            {#for item of items}
                <script>
${comment('                    ')}
                </script>
                <button onclick={() => {
                    /* first
                       second */
                    a = a + 1
                }}>{item}</button>
            {/for}
        </div>
    {/if}
</main>
`
    const once = await formatted(source)
    expect(once.findings).toEqual([])
    const twice = await formatted(once.text)
    expect(twice.text).toBe(once.text)
})

// THE REVERT: drop `ignoredByConfig`; the generated page is reformatted under its generator.
test('a file the [fmt] ignorePatterns name is kept as written — 38.125', async () => {
    const source = '<p>{ a+1 }</p>\n'
    const app = temporaryModule(
        {
            'bunfig.toml': `${FMT}ignorePatterns = ["generated/"]\n`,
            'generated/index.abide': source,
        },
        OUTSIDE_REPO,
    )
    expect(
        (await formatAbide(`${app}/generated/index.abide`, source)).text,
    ).toBe(source)
    expect((await formatAbide(`${app}/index.abide`, source)).text).toBe(
        '<p>{a + 1}</p>\n',
    )
})

// THE REVERT: write the file under `--check`; the source on disk is the formatted one.
test('`abide format --check` writes nothing and fails where a file would change — 38.129', async () => {
    const source = '<p>{ a+1 }</p>\n'
    const app = temporaryModule(
        { 'bunfig.toml': FMT, 'index.abide': source },
        OUTSIDE_REPO,
    )
    const checked = await spawned([
        'bun',
        BIN,
        'format',
        '--check',
        '--root',
        app,
    ])
    expect(checked.exitCode).toBe(1)
    expect(await Bun.file(`${app}/index.abide`).text()).toBe(source)
    const written = await spawned(['bun', BIN, 'format', '--root', app])
    expect(written.exitCode).toBe(0)
    expect(await Bun.file(`${app}/index.abide`).text()).toBe('<p>{a + 1}</p>\n')
}, 30_000)

// THE REVERT: take every path named for a directory; a file named throws ENOTDIR out of the glob
// and the command crashes with a stack instead of formatting it.
test('a .abide named on the command line is formatted, beside a directory named — 38.125', async () => {
    const source = '<p>{ a+1 }</p>\n'
    const app = temporaryModule(
        {
            'bunfig.toml': FMT,
            'named.abide': source,
            'other.abide': source,
            'tree/inner.abide': source,
        },
        OUTSIDE_REPO,
    )
    const run = await spawned([
        'bun',
        BIN,
        'format',
        `${app}/named.abide`,
        `${app}/tree`,
    ])
    expect(run.stderr).toBe('')
    expect(run.exitCode).toBe(0)
    expect(await Bun.file(`${app}/named.abide`).text()).toBe('<p>{a + 1}</p>\n')
    expect(await Bun.file(`${app}/tree/inner.abide`).text()).toBe(
        '<p>{a + 1}</p>\n',
    )
    expect(await Bun.file(`${app}/other.abide`).text()).toBe(source)
}, 30_000)

// A SOLIDUS THAT CLOSES NOTHING IS A SPACE, as HTML reads it. THE REVERT: end the tag there, as an empty
// attribute name did; the rest of each tag, ` >` or `b>`, is the page's text.
test('a lone / in a tag ends no tag', async () => {
    for (const source of ['<br / >', '<input disabled/ >', '<p a/b></p>']) {
        const file = parseAbide(source)
        expect(file.template.map((node) => node.kind)).toEqual(['element'])
    }
    expect(
        (parseAbide('<p a/b></p>').template[0] as ElementNode).attributes.map(
            (each) => each.name,
        ),
    ).toEqual(['a', 'b'])
    const after = await formatted('<p a/b / >x</p>\n')
    expect(after.findings).toEqual([])
    expect(after.text).toBe('<p a b>x</p>\n')
})

// 32.17 — A COMPONENT'S CLOSE TAG CLOSES IT. The open tag keeps a component's own spelling
// (`foldedTag`) and the close was folded to lower case, so `</Section>` closed nothing and every
// sibling after it was indented one level deeper than the last. THE REVERT: fold the close tag with
// `toLowerCase()` in `formatAbide`, and the second `<Section>` is indented under the first.
test('a component closed by its own tag leaves its siblings where they stand — 32.17', async () => {
    const source =
        '<Section>\n    <p>a</p>\n</Section>\n\n<Section>\n    <p>b</p>\n</Section>\n'
    expect((await formatted(source)).text).toBe(source)
})
