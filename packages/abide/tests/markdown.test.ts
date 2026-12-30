// `markdown` — RULEBOOK 52.8-52.16, as a pure function. What `markdown.incremental` renders as a
// stream lands, and what each chunk costs, is the CRM's tests', which mount it.

import { expect, test } from 'bun:test'

import { raw } from '#shared/Raw.ts'

import { blocksIn, fenceIn } from '../src/shared/markdown/blocks.ts'
import { markdown } from '../src/shared/markdown/markdown.ts'
import { reactive } from '../src/shared/reactive/index.ts'
import { MODEL_ANSWERS } from './fixtures/MODEL_ANSWERS.ts'

// THE REVERT: write the text between marks as it is, and the script is markup.
test('markdown escapes every character of HTML in its source — 52.8', () => {
    expect(markdown('<script>alert(1)</script>')).toBe(
        '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    )
    expect(markdown('`<b>` and "quotes" & \'ticks\'')).toBe(
        "<p><code>&lt;b&gt;</code> and &quot;quotes&quot; &amp; 'ticks'</p>",
    )
    expect(markdown('```html\n<img src=x onerror=alert(1)>\n```')).toBe(
        '<pre><code data-language="html">&lt;img src=x onerror=alert(1)&gt;</code></pre>',
    )
    expect(markdown('[a"b](https://x.com/"onclick="alert(1))')).toBe(
        '<p><a href="https://x.com/&quot;onclick=&quot;alert(1)">a&quot;b</a></p>',
    )
})

// THE REVERT: let `allowed` answer `true`, and the script address is a link.
test('a link keeps its address only on an allowed scheme — 52.9', () => {
    expect(markdown('[deal](https://crm.example/deals/1)')).toBe(
        '<p><a href="https://crm.example/deals/1">deal</a></p>',
    )
    expect(markdown('[deal](/deals/1)')).toBe(
        '<p><a href="/deals/1">deal</a></p>',
    )
    for (const address of [
        'javascript:alert(1)',
        'JaVaScRiPt:alert(1)',
        ' javascript:alert(1)',
        'java\tscript:alert(1)',
        'data:text/html,<b>x</b>',
        'vbscript:x',
    ])
        expect(markdown(`[click](<${address}>)`)).not.toContain('href')
    expect(markdown('[click](javascript:alert(1))')).toBe('<p>click</p>')
    expect(markdown('<javascript:alert(1)>')).toBe('<p>javascript:alert(1)</p>')
    expect(
        markdown('[mail](mailto:ada@crm.example)', { schemes: ['https'] }),
    ).toBe('<p>mail</p>')
    expect(markdown('[ssh](ssh://host)', { schemes: ['ssh'] })).toBe(
        '<p><a href="ssh://host">ssh</a></p>',
    )
})

test('an image is a link to it, never loaded — 52.10', () => {
    expect(markdown('![the logo](https://x.com/logo.png)')).toBe(
        '<p><a href="https://x.com/logo.png">the logo</a></p>',
    )
    expect(markdown('![tracker](javascript:x)')).toBe('<p>tracker</p>')
    expect(markdown('![x](https://x.com/a.png)')).not.toContain('<img')
})

test("a fence's language is a data-language on its code — 52.11", () => {
    expect(markdown('```ts\nconst total = 1\n```')).toBe(
        '<pre><code data-language="ts">const total = 1</code></pre>',
    )
    expect(markdown('```\nplain\n```')).toBe('<pre><code>plain</code></pre>')
})

test('markdown cut mid-stream renders what it has — 52.12', () => {
    expect(markdown('```ts\nconst open = true')).toBe(
        '<pre><code data-language="ts">const open = true</code></pre>',
    )
    expect(markdown('Call **Ada')).toBe('<p>Call **Ada</p>')
    expect(markdown('[the quote](/deals/1')).toBe('<p>[the quote](/deals/1</p>')
    expect(markdown('- legal review\n- secu')).toBe(
        '<ul><li>legal review</li><li>secu</li></ul>',
    )
})

test('href rewrites each address a link keeps — 52.13, 52.14', () => {
    const href = (address: string) =>
        address.startsWith('/')
            ? `/docs${address}`
            : address.startsWith('#')
              ? address
              : undefined
    expect(markdown('[deal](/deals/1) and [top](#top)', { href })).toBe(
        '<p><a href="/docs/deals/1">deal</a> and <a href="#top">top</a></p>',
    )
    expect(markdown('[away](https://x.com) https://x.com', { href })).toBe(
        '<p>away https://x.com</p>',
    )
})

test('inline renders one line of marks with no block around it — 52.15', () => {
    expect(
        markdown('`reactive` — **one** [value](/reactive)', { inline: true }),
    ).toBe(
        '<code>reactive</code> — <strong>one</strong> <a href="/reactive">value</a>',
    )
    expect(markdown('# not a heading', { inline: true })).toBe(
        '# not a heading',
    )
})

test('markdown renders the blocks and the inline marks — 52.16', () => {
    expect(
        markdown(
            '## Next steps\n\n1. Call **Ada**\n2. Send *the* quote\n   - with `terms`\n\n> Signed ~~Friday~~ Monday\n\n---',
            { headingLevel: 3 },
        ),
    ).toBe(
        '<h4>Next steps</h4><ol><li>Call <strong>Ada</strong></li><li>Send <em>the</em> quote<ul><li>with <code>terms</code></li></ul></li></ol><blockquote><p>Signed <del>Friday</del> Monday</p></blockquote><hr>',
    )
    expect(markdown('###### six', { headingLevel: 3 })).toBe('<h6>six</h6>')
    expect(
        markdown('| Stage | Amount |\n| --- | --: |\n| Won | $8,000 |'),
    ).toBe(
        '<table><thead><tr><th>Stage</th><th data-align="right">Amount</th></tr></thead><tbody><tr><td>Won</td><td data-align="right">$8,000</td></tr></tbody></table>',
    )
    expect(markdown('line one\nline two')).toBe('<p>line one<br>line two</p>')
    expect(markdown('see https://crm.example/deals.')).toBe(
        '<p>see <a href="https://crm.example/deals">https://crm.example/deals</a>.</p>',
    )
})

const ANSWER = `# Lovelace Ltd

Ada wants the **annual** plan. Notes:

- pricing *agreed*
- legal review

  still open

\`\`\`ts
const total = 12500

// a blank line inside a fence
\`\`\`

| Stage | Amount |
| --- | --: |
| Won | $8,000 |

> Signed Monday

Thanks.
`

// 52.17 — ONE BLOCK EACH, WHATEVER STANDS AGAINST IT. THE REVERT: cut only after a blank line, and the
// heading and the text under it are one.
test('each top-level block is one of its own, blank line or none — 52.17', () => {
    const texts = [
        '# Title\n',
        'Notes:\n',
        '- one\n\n  still one\n- two\n\n',
        '1. first\n',
        '> quoted\n',
        '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
        '---\n',
        '  ```sh\n  ls\n  ```\n',
        '$$\nx\n$$\n',
        '[label]: /address\n',
        'end',
    ]
    expect(markdown.split(texts.join(''))).toEqual(texts)
    const { blocks } = markdown.incremental({ source: texts.join('') })
    expect(blocks.map((block) => /^<(\w+)/.exec(block.html)?.[1])).toEqual([
        'h1',
        'p',
        'ul',
        'ol',
        'blockquote',
        'table',
        'hr',
        'pre',
        'div',
        undefined,
        'p',
    ])
})

// A block the stream has moved past is never rendered again, so its end has to be where the whole text
// puts it, however much of the text has arrived. THE REVERT: answer `settled` for every block but the
// last, and `Notes:` closes above a `#` that `#1` then joins to it.
test('a stream shows at every character what the text so far renders as — 52.17, 52.18', () => {
    const joining =
        'Notes:\n#1 is `late`\n- a\n---\nand\n1\n1. b\n-\n- c\n\n  ```\n2. d\n[x]: /late\n\n[x]'
    for (const whole of [ANSWER, joining])
        for (const streaming of [false, true]) {
            const source = reactive('')
            const doc = markdown.incremental({ source, streaming })
            for (let cut = 1; cut <= whole.length; cut += 1) {
                const text = whole.slice(0, cut)
                source.set(text)
                expect(doc.blocks.map((block) => block.html).join('')).toBe(
                    markdown(text, { streaming }),
                )
            }
        }
})

// 52.18 — THE LINE THAT ENDS A BLOCK LEAVES IT STANDING. THE REVERT: key a block by its source with the
// blank lines after it, and the paragraph is a new object once one is written.
test('a paragraph stays the same object as the next block starts — 52.18', () => {
    const source = reactive('one')
    const doc = markdown.incremental({ source })
    const [first] = doc.blocks
    for (const more of ['\n', '\n\n', '\n\n-', '\n\n- a', '\n\n- a\n']) {
        source.set(`one${more}`)
        expect(doc.blocks[0]).toBe(first as NonNullable<typeof first>)
    }
})

// A block renders alone as it does inside the whole, so the blocks joined are the whole.
test('the blocks rendered one by one are the whole rendered at once — 52.17', () => {
    let joined = ''
    let at = 0
    for (const { end } of blocksIn(ANSWER, 0)) {
        joined += markdown(ANSWER.slice(at, end))
        at = end
    }
    expect(joined).toBe(markdown(ANSWER))
})

// No clock: a scan quadratic in a line of 40,000 unmatched delimiters runs past the test's timeout.
test('unmatched delimiters render in time linear in the line', () => {
    expect(markdown('*_`['.repeat(10_000))).toStartWith('<p>')
})

// THE REVERT: write `href`'s answer as the address alone, and the link opens in this tab.
test('href may answer the address with the target and rel it opens with — 52.40', () => {
    expect(
        markdown('[the registry](https://registry.example)', {
            href: (address) => ({
                href: address,
                target: '_blank',
                rel: 'noopener',
            }),
        }),
    ).toBe(
        '<p><a href="https://registry.example" target="_blank" rel="noopener">the registry</a></p>',
    )
})

test('a reference link takes the address its definition names, in any case — 52.41', () => {
    expect(
        markdown(
            '[Brief][B] and [b] and [Quote][]\n\n[b]: https://x.co/b7\n[quote]: /q',
        ),
    ).toBe(
        '<p><a href="https://x.co/b7">Brief</a> and <a href="https://x.co/b7">b</a> and <a href="/q">Quote</a></p>',
    )
    // A label nothing defines stays as written.
    expect(markdown('[nothing][here]')).toBe('<p>[nothing][here]</p>')
    // A definition is checked against `schemes` as any address is.
    expect(markdown('[run][x]\n\n[x]: javascript:alert(1)')).toBe('<p>run</p>')
})

// THE REVERT: answer `asCode()` ahead of the draw in `drawnFence`, and the chart is code.
test('a fence a function draws is what it answers, handed the source and the rest of the info — 52.42', () => {
    const chart = markdown.fence('chart', {
        draw: (source: string, info) =>
            raw(
                `<figure data-kind="${info}">${source.split(', ').length}</figure>`,
            ),
    })
    expect(markdown('```chart bar\n3, 5, 4\n```', { fences: [chart] })).toBe(
        '<figure data-kind="bar">3</figure>',
    )
    // Text is markdown, whose markup is escaped as any is, and its links are the caller's to allow.
    const note = markdown.fence('note', {
        draw: (source: string) => `> **Note** ${source} <script>`,
    })
    expect(markdown('```note\nhi\n```', { fences: [note] })).toBe(
        '<blockquote><p><strong>Note</strong> hi &lt;script&gt;</p></blockquote>',
    )
    // A name no fence answers to is code.
    expect(markdown('```toString\nx\n```', { fences: [chart] })).toBe(
        '<pre><code data-language="toString">x</code></pre>',
    )
})

// THE REVERT: drop the `drawing` check in `drawnFence`, and this never ends.
test('a fence drawn as another is drawn by that one, and by itself never again — 52.136, 52.138', () => {
    const loud = markdown.fence('loud', {
        draw: (source: string) => raw(`<b>${source}</b>`),
    })
    const twice = markdown.fence('twice', {
        draw: (source: string) => `${loud(source)}\n\n${loud(source)}`,
    })
    const ping = markdown.fence('ping', {
        draw: (source: string) => `\`\`\`pong\n${source}\n\`\`\``,
    })
    const pong = markdown.fence('pong', {
        draw: (source: string) => ping(source),
    })
    const fences = [loud, twice, ping, pong]
    expect(markdown(twice('x'), { fences })).toBe('<b>x</b><b>x</b>')
    expect(markdown(ping('x'), { fences })).toBe(
        '<pre><code data-language="ping">x</code></pre>',
    )
    expect(markdown.problems(`fine\n\n${ping('x')}`, { fences })).toEqual([
        'ping: it draws itself (ping → pong → ping)',
    ])
})

// THE REVERT: write three marks whatever the text holds, and the fence ends at the one inside it.
test('a fence called writes itself around any text — 52.131', () => {
    const shown = markdown.fence('shown', {
        draw: (source: string) => raw(source),
    })
    const text = 'a\n````js\nx\n````\nb'
    expect(shown(text)).toStartWith('`````shown\n')
    expect(markdown(shown(text), { fences: [shown] })).toBe(text)
})

// THE REVERT: drop the `description` check in `promptOf`, and `js` is told of too.
test('markdown.prompt tells of the fences that describe themselves — 52.135', () => {
    const caution = markdown.fence('caution', {
        draw: (source: string) => source,
        description: 'A limit on the evidence.',
        example: 'Both studies are small.',
    })
    const js = markdown.fence('js', { draw: (source: string) => raw(source) })
    const prompt = markdown.prompt([js, caution, 'sh'])
    expect(prompt).toEndWith(
        '\n\ncaution: A limit on the evidence.\n```caution\nBoth studies are small.\n```',
    )
    expect(prompt).not.toContain('js')
    expect(markdown.prompt([js, 'sh'])).toBe('')
})

// THE REVERT: drop the throw in `fence`, and the example's JSON is drawn as the text it is.
test('a fence of a record nothing built is refused as it is declared — 52.134', () => {
    expect(() =>
        markdown.fence('metric', {
            draw: ({ metric }: { metric: string }) => metric,
            description: 'x',
            example: { metric: 'steps' },
        }),
    ).toThrow('52.134')
})

// THE REVERT: answer `undefined` for a name in `fenceNamed`, and the shell is a block of markup alone.
test('markdown.incremental hands back each fence named, its markup beside it — 52.17, 52.43', () => {
    const chart = markdown.fence('chart', {
        draw: (source: string, info) =>
            raw(`<figure data-kind="${info}">${source}</figure>`),
    })
    const { blocks } = markdown.incremental({
        source: 'Q3:\n\n```chart bar\n3\n```\n\n```sh -x\nls\n```\n\n```js\n1\n```\n\nend',
        fences: [chart, 'sh'],
    })
    let html = ''
    for (const block of blocks) html += block.html
    expect(html).toBe(
        '<p>Q3:</p><figure data-kind="bar">3</figure><pre><code data-language="sh">ls</code></pre><pre><code data-language="js">1</code></pre><p>end</p>',
    )
    expect(blocks.map((block) => block.fence?.name)).toEqual([
        undefined,
        'chart',
        'sh',
        undefined,
        undefined,
    ])
    expect(blocks[2]?.fence).toMatchObject({ source: 'ls', info: '-x' })
})

// 52.18 — A FENCE CLOSED IS DRAWN ONCE, whatever is written after it. THE REVERT: key a block by its
// source with the blank lines after it, and the text going on past it draws it a second time.
test('a stream draws a closed fence once — 52.18', () => {
    let draws = 0
    const chart = markdown.fence('chart', {
        draw: (source: string) => {
            draws += 1
            return raw(source)
        },
    })
    const source = reactive('')
    const doc = markdown.incremental({ source, fences: () => [chart] })
    source.set('```chart\n3\n```')
    const [first] = doc.blocks
    expect(draws).toBe(1)
    for (const more of ['\n', '\n\n', '\n\nand', '\n\nand so\n\non']) {
        source.set(`\`\`\`chart\n3\n\`\`\`${more}`)
        expect(doc.blocks[0]).toBe(first)
    }
    expect(draws).toBe(1)
})

// 52.18 — AN EDIT ABOVE A BLOCK ONLY MOVES IT. THE REVERT: leave `closed` out of `standing`, and every block
// after the edit is a new object — the chart's among them.
test('a block an edit above it moves is the same object — 52.18', () => {
    const source = reactive('one\n\n---\n\ntwo\n\n---\n\nend')
    const doc = markdown.incremental({ source })
    const before = doc.blocks
    source.set('one, edited\n\nnew\n\n---\n\ntwo\n\n---\n\nend')
    const after = doc.blocks
    expect(after.slice(2)).toEqual([...before.slice(1)])
    for (let at = 1; at < before.length; at += 1)
        expect(after[at + 1]).toBe(before[at] as (typeof before)[number])
    // Two of one text are still two, so each keys a row of its own.
    expect(new Set(after).size).toBe(after.length)
})

// THE REVERT: drop `sameFences` from the check that empties `closed`, and the closed chart keeps the
// first drawing — `<b>3</b>` rather than `<i>3</i>`.
test('a changed fence renders the blocks already closed again — 52.17', () => {
    const bold = markdown.fence('chart', {
        draw: (source: string) => raw(`<b>${source}</b>`),
    })
    const italic = markdown.fence('chart', {
        draw: (source: string) => raw(`<i>${source}</i>`),
    })
    const emphasis = reactive('bold')
    const doc = markdown.incremental({
        source: '```chart\n3\n```\n\nmore',
        fences: () => [emphasis.get() === 'bold' ? bold : italic],
    })
    expect(doc.blocks[0]?.html).toBe('<b>3</b>')
    emphasis.set('italic')
    expect(doc.blocks[0]?.html).toBe('<i>3</i>')
})

// THE REVERT: answer `[text]`, and the stream's blocks are one.
test('markdown.split cuts text into the blocks markdown.incremental answers — 52.124', () => {
    const pieces = markdown.split(ANSWER)
    expect(pieces.join('')).toBe(ANSWER)
    expect(pieces.length).toBe(
        markdown.incremental({ source: ANSWER }).blocks.length,
    )
    expect(pieces.length).toBeGreaterThan(4)
    expect(markdown.split('intro\n```sh\nls\n```\nafter')).toEqual([
        'intro\n',
        '```sh\nls\n```\n',
        'after',
    ])
    expect(markdown.split('')).toEqual([])
})

// THE REVERT: drop the `PUNCTUATION` arm of the backslash in `inline`, and `\*` opens emphasis and
// `\\(` opens math.
test('a backslash before punctuation writes it literally, and before a backslash writes one — 52.125', () => {
    expect(markdown('\\*not em\\* and \\_ and \\[x] and \\`x\\`')).toBe(
        '<p>*not em* and _ and [x] and `x`</p>',
    )
    // The second backslash is written, and the `(` after it is read unescaped: no math opens.
    expect(markdown('\\\\(x\\\\)')).toBe('<p>\\(x\\)</p>')
    // A `(` needs no escape, and a backslash before a letter is itself.
    expect(markdown('f(x) and \\a')).toBe('<p>f(x) and \\a</p>')
    // Inside code a backslash is itself.
    expect(markdown('`\\*`')).toBe('<p><code>\\*</code></p>')
})

// THE REVERT: escape each punctuation mark with a backslash, and `Ada (PM)` is a math span.
test('markdown.escape writes text that shows as written, wherever it is put — 52.128', () => {
    expect(markdown.escape('Ada (PM)')).toBe('Ada (PM)')
    expect(markdown.escape('')).toBe('')
    // What each text shows: its characters as HTML, a newline a line break.
    const shown = (text: string) =>
        text
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replace(/\r\n?|\n/g, '<br>')
    type Place = readonly [string, string, string, string]
    const places: readonly Place[] = [
        ['', '', '<p>', '</p>'],
        ['one\n', '\ntwo', '<p>one<br>', '<br>two</p>'],
        ['# ', '', '<h1>', '</h1>'],
        ['- ', '', '<ul><li>', '</li></ul>'],
        ['1. ', '', '<ol><li>', '</li></ol>'],
        ['> ', '', '<blockquote><p>', '</p></blockquote>'],
        ['a **', '** b', '<p>a <strong>', '</strong> b</p>'],
        ['a *', '* b', '<p>a <em>', '</em> b</p>'],
        ['a ~~', '~~ b', '<p>a <del>', '</del> b</p>'],
        ['[', '](/ada)', '<p><a href="/ada">', '</a></p>'],
        ['', '[b](/b)', '<p>', '<a href="/b">b</a></p>'],
        ['costs $5 ', ' and $x', '<p>costs $5 ', ' and $x</p>'],
        ['', '> b</b>', '<p>', '&gt; b&lt;/b&gt;</p>'],
        [
            '| a | b |\n| - | - |\n| ',
            ' | c |',
            '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>',
            '</td><td>c</td></tr></tbody></table>',
        ],
    ]
    const texts = [
        'Ada (PM)',
        '\\(x\\) \\[x\\]',
        '$x$ $$y$$',
        '- item',
        '+',
        '12. twelfth',
        '1) first',
        '[x] done',
        'https://example.com/a and <ada@example.com>',
        'C #',
        'a | b \\',
        ' padded\t',
        '\u00a0nbsp\ufeff',
        '&amp; &#40;',
        'one\n\n- two\r\n```',
        'Hi!',
        '<b>bold</b> one<br>two',
        '> quoted',
        'a <b',
    ]
    const wrong: string[] = []
    const check = (text: string, [before, after, opens, closes]: Place) => {
        const source = before + markdown.escape(text) + after
        if (markdown(source) !== opens + shown(text) + closes)
            wrong.push(source)
    }
    // Every pair of what a mark is made of in every place, and every three of them in a paragraph,
    // where a mark opens with no help from what stands around it.
    const alphabet = [...'\\()[]{}*_~`$<>&#|!:/+-.=1ab ', 'http://b', '\n']
    for (const first of alphabet)
        for (const second of alphabet) {
            texts.push(first + second)
            for (const third of alphabet)
                check(first + second + third, places[0] as Place)
        }
    for (const text of texts) for (const place of places) check(text, place)
    expect(wrong.slice(0, 10)).toEqual([])
})

// THE REVERT: drop `tagAt`, and the table cell's line break and the key are text — `one&lt;br&gt;two`.
test('a few formatting tags a model writes are markup, and only with no attribute — 52.46', () => {
    expect(markdown('| a |\n| - |\n| one<br>two |')).toBe(
        '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>one<br>two</td></tr></tbody></table>',
    )
    expect(
        markdown('press <kbd>Ctrl</kbd>+C, x<sup>2</sup>, <b>**bold**</b>'),
    ).toBe(
        '<p>press <kbd>Ctrl</kbd>+C, x<sup>2</sup>, <b><strong>bold</strong></b></p>',
    )
    // An attribute, a tag not on the list, or one nothing closes on its line: text.
    expect(markdown('<b onclick="x()">a</b> <script>b</script> <kbd>c')).toBe(
        '<p>&lt;b onclick=&quot;x()&quot;&gt;a&lt;/b&gt; &lt;script&gt;b&lt;/script&gt; &lt;kbd&gt;c</p>',
    )
})

// THE REVERT: drop the `&` branch from `inline`, and `&lt;div&gt;` shows as the entity it was written as.
test('a numeric reference and a common named one are the character they name — 52.47', () => {
    expect(
        markdown('use &lt;div&gt; &copy; &#169; &#xA9; &rarr; &bogus; `&amp;`'),
    ).toBe('<p>use &lt;div&gt; © © © → &amp;bogus; <code>&amp;amp;</code></p>')
})

// THE REVERT: drop `TASK`, and each box is `[ ]` written out.
test('a list item opening with [ ] or [x] is a box, ticked or not — 52.48', () => {
    expect(markdown('- [ ] write it\n- [x] test it')).toBe(
        '<ul><li data-task="open"><input type="checkbox" disabled> write it</li><li data-task="done"><input type="checkbox" disabled checked> test it</li></ul>',
    )
})

// THE REVERT: drop `dollarMathAt` and the math fences, and `$\pi r^2$` is written out as it came.
test('math is kept as its TeX, and a price is not math — 52.49', () => {
    expect(markdown('area $\\pi r^2$ and \\(e^x\\)')).toBe(
        '<p>area <span data-math="inline">\\pi r^2</span> and <span data-math="inline">e^x</span></p>',
    )
    expect(markdown('$$\n\\int_0^1 x\\,dx\n$$')).toBe(
        '<div data-math="display">\\int_0^1 x\\,dx</div>',
    )
    expect(markdown('\\[\na^2 + b^2\n\\]')).toBe(
        '<div data-math="display">a^2 + b^2</div>',
    )
    expect(markdown('it costs $5 and $10, or $5-$10')).toBe(
        '<p>it costs $5 and $10, or $5-$10</p>',
    )
})

// AN ANSWER AS A MODEL STREAMS IT: headings, numbered steps with code, emphasis, links, a table, a
// task list, math, references and a quote — what a reader would see at every character.
const ANSWERS = [
    `## Watching a value

Use \`watch\` when a **side effect** should rerun as its inputs change:

1. Import it from \`@abide/abide\`.
2. Pass a function that reads what it depends on:
   \`\`\`ts
   watch(() => document.title = count())
   \`\`\`
3. Read the [watch docs](https://example.com/watch) for the *details*.

| Option | Meaning |
| --- | --- |
| \`immediate\` | runs once at once<br>then on change |
| \`signal\` | stops it when aborted |

- [x] import it
- [ ] call it

> **Note:** a watch reading nothing runs once &mdash; and never again.

The cost is $O(n)$ in the values read, so ~~avoid~~ keep reads small.
`,
    `Here's how:

- First, install with \`bun add @abide/abide\`
- Then press <kbd>Cmd</kbd>+<kbd>K</kbd>
  - nested **detail** here
- Finally see <https://example.com>.

$$
E = mc^2
$$

That's it &check;`,
]

// What a reader sees: the markup's text, with code and math, whose characters are their own, left out.
function seen(html: string): string {
    return html
        .replace(/<pre>[\s\S]*?<\/pre>/g, '')
        .replace(/<code>[\s\S]*?<\/code>/g, '')
        .replace(/<(span|div) data-math="\w+">[\s\S]*?<\/\1>/g, '')
        .replace(/<[^>]+>/g, '')
}

// THE REVERT: render the whole source in `render` whether or not it streams — the first answer
// renders an empty `<h2></h2>` at the prefix `##`.
test('a streamed answer never shows a mark half written, and ends as it renders whole — 52.50', () => {
    for (const answer of [...ANSWERS, ...MODEL_ANSWERS]) {
        // Whole, it shows no mark either: each one closed into what it marks.
        const whole = seen(markdown(answer))
        for (const mark of ['**', '](', '`', '| -', '|---'])
            if (whole.includes(mark))
                throw new Error(
                    `the whole answer shows ${mark}: ${whole.slice(whole.indexOf(mark) - 60, whole.indexOf(mark) + 20)}`,
                )
        for (let at = 1; at <= answer.length; at += 1) {
            const prefix = answer.slice(0, at)
            const html = markdown(prefix, { streaming: true })
            const text = seen(html)
            for (const mark of [
                '**',
                '__',
                '~~',
                '](',
                '`',
                '<kbd',
                '&mdash',
                '| -',
                '$$',
            ])
                if (text.includes(mark))
                    throw new Error(
                        `${JSON.stringify(prefix.slice(-40))} shows ${mark}: ${text.slice(-80)}`,
                    )
            for (const empty of [
                '<h2></h2>',
                '<li></li>',
                '<p></p>',
                '<blockquote></blockquote>',
            ])
                if (html.includes(empty))
                    throw new Error(
                        `${JSON.stringify(prefix.slice(-40))} renders ${empty}`,
                    )
        }
        expect(markdown(`${answer}\n`, { streaming: true })).toBe(
            markdown(answer),
        )
    }
})

// THE REVERT: drop `HOLD_REACH`'s floor, and a paragraph with a stray `*` early on shows nothing at all.
test('a stray mark holds back no more than the last stretch of a line — 52.50', () => {
    const line = `5*3 is fifteen, ${'and the sentence goes on '.repeat(10)}to its end`
    expect(seen(markdown(line, { streaming: true }))).toBe(line)
    // Within reach, an opening is held until it closes.
    expect(markdown('so **very', { streaming: true })).toBe('<p>so</p>')
    // Not streaming, nothing is held.
    expect(markdown('so **very')).toBe('<p>so **very</p>')
})

// 52.46 — A LETTER THAT LOWERS TO TWO SHIFTS NOTHING. THE REVERT: search the lowered text for the closing
// tag; the bold takes in `<`, and what follows starts inside the tag.
test('a tag after a letter that lowers to two closes where it is written — 52.46', () => {
    expect(markdown('İ <b>bold</B> after')).toBe('<p>İ <b>bold</b> after</p>')
})

// 52.42, 52.43 — A FENCE'S SOURCE IS AS IT IS WRITTEN, its line endings aside. THE REVERTS: expand every
// line's indent in `renderBlock`; the tab is four spaces. Keep each line's `\r` in `fenceIn`; the fence's
// source ends in one.
test('a fenced block keeps its tabs and takes no carriage return — 52.42, 52.43', () => {
    let seen = ''
    markdown('```make\r\nall:\r\n\tbuild\r\n```\r\n', {
        fences: [
            markdown.fence('make', {
                draw: (source: string) => {
                    seen = source
                    return ''
                },
            }),
        ],
    })
    expect(seen).toBe('all:\n\tbuild')
    expect(fenceIn('```make\r\nall:\r\n\tbuild\r\n```\r\n')?.source).toBe(
        'all:\n\tbuild',
    )
})

// 52.41 — STREAMED, A DEFINITION NAMES ITS LINK WHEREVER EITHER STANDS: one in a block already
// closed names a link written after it, one written later names a link in a block already closed,
// and a label's first definition wins over a later one. The closed blocks' definitions are kept
// rather than read again per chunk. THE REVERTS: keep no definitions of the closed text, and the
// later link is no link; scan only the chunk past it, and the first definition no longer wins.
test('a streamed definition names its link in a block closed before or after it — 52.41', () => {
    const source = reactive('')
    const doc = markdown.incremental({ source })
    const streamed = [
        '[home]: https://one.example\n\nintro\n\n',
        'see [home] and [docs]\n\n',
        'more words\n\n',
        '[docs]: https://two.example\n\n[home]: https://three.example\n\nend',
    ]
    let text = ''
    for (const chunk of streamed)
        for (let at = 0; at < chunk.length; at += 7) {
            text += chunk.slice(at, at + 7)
            source.set(text)
            doc.blocks
        }
    const html = doc.blocks.map((block) => block.html).join('')
    expect(html).toContain('<a href="https://one.example">home</a>')
    expect(html).toContain('<a href="https://two.example">docs</a>')
    expect(html).not.toContain('three.example')
})
