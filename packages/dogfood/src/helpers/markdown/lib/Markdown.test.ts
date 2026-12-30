import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { measure, mount, settled } from '@abide/harness/abide'
import { atMost } from '@abide/harness/gate'

import CheckFences from './CheckFences.abide'
import FenceAsComponent from './FenceAsComponent.abide'
import HeadingLevel from './HeadingLevel.abide'
import InertHtml from './InertHtml.abide'
import RenderMarkdown from './RenderMarkdown.abide'
import StreamSections from './StreamSections.abide'
import TellAgent from './TellAgent.abide'
import WriteFence from './WriteFence.abide'

// 52.8, 52.9 — MARKDOWN RENDERS, AND HTML AND AN UNSAFE LINK STAY INERT: the marks are elements, the
// tag is text, and the `javascript:` link is its text alone. THE REVERT: hand the source to `raw`
// unrendered — a `<button>` is built, and the link keeps its address.
test('markdown renders its marks, and its HTML as text', async () => {
    {
        using _rendered = await mount(RenderMarkdown({}))
        expect(document.querySelector('div strong')?.textContent).toBe('Bold')
        expect(document.querySelector('div em')?.textContent).toBe('italic')
    }
    using _inert = await mount(InertHtml({}))
    const shown = document.querySelector('div')
    expect(shown?.querySelector('button')).toBeNull()
    expect(shown?.textContent).toContain('<button>Tag</button>')
    expect(shown?.querySelector('a')).toBeNull()
    expect(shown?.textContent).toContain('Link')
})

// 52.16 — A HEADING RENDERS AT THE LEVEL THE CALLER GIVES IT, and follows it. THE REVERT: drop
// `headingLevel` — Title stays an `<h1>`.
test('a heading renders at the level it is given', async () => {
    using _heading = await mount(HeadingLevel({}))
    expect(document.querySelector('h1')?.textContent).toBe('Title')
    document.querySelector('button')?.click()
    flushSync()
    expect(document.querySelector('h1')).toBeNull()
    expect(document.querySelector('h2')?.textContent).toBe('Title')
})

// 52.18 — A CHUNK RENDERS ONLY THE SECTION STILL GROWING: the paragraphs the stream has moved past
// are the nodes they were, and a word added to the last one builds that paragraph alone. THE REVERT:
// answer a fresh section per chunk — 10 nodes where 5 are due, the first paragraph rebuilt with the last.
test('a chunk renders only the section still growing', async () => {
    using _stream = await mount(StreamSections({}))
    document.querySelector('button')?.click()
    const paragraphs = () => document.querySelectorAll('div > div')
    while (paragraphs().length < 2) {
        await Bun.sleep(20)
        flushSync()
    }
    const first = paragraphs()[0]
    const before = paragraphs()[1]?.textContent ?? ''
    const work = await measure(async () => {
        while (paragraphs()[1]?.textContent === before) {
            await Bun.sleep(20)
            flushSync()
        }
    })
    // The growing paragraph alone: its `<p>`, its text and the markers around its row.
    atMost(work, { nodesCreated: 5 })
    expect(paragraphs()[0] === first).toBe(true)
    await settled()
    expect(paragraphs()[0] === first).toBe(true)
    expect(paragraphs()).toHaveLength(3)
})

// 52.137 — A CLOSED `sh` FENCE IS THE COMPONENT ITS FENCE NAMES: the code with a Copy beside it. THE
// REVERT: drop `fences: [shell]` — the fence is plain code with no Copy.
test('an sh fence renders as the code with a Copy beside it', async () => {
    using _fence = await mount(FenceAsComponent({}))
    expect(document.querySelector('pre code')?.textContent).toBe(
        'bun add @abide/abide',
    )
    expect(document.querySelector('pre button')?.textContent?.trim()).toBe(
        'Copy',
    )
    expect(document.querySelector('p')?.textContent).toBe('Run:')
})

// 52.131, 52.132, 52.135, 52.138 — ONE DECLARATION WRITES THE FENCE, DRAWS IT, TELLS OF IT AND CHECKS IT.
// THE REVERT: declare `value` a string in `meter.ts` — the example and the call no longer compile.
test('a fence is written, drawn, told of and checked off one declaration', async () => {
    {
        using _written = await mount(WriteFence({}))
        document.querySelector('button')?.click()
        await settled()
        expect(document.querySelector('pre')?.textContent).toBe(
            '```meter\n{"value":40}\n```',
        )
        expect(document.querySelector('meter')?.getAttribute('value')).toBe(
            '40',
        )
    }
    {
        using _told = await mount(TellAgent({}))
        expect(document.querySelector('pre')?.textContent).toContain(
            'Fields: value (number), max (number, optional)',
        )
    }
    using _checked = await mount(CheckFences({}))
    const shown = document.querySelector('p')
    expect(shown?.textContent).toBe('Problems: none')
    const input = document.querySelector('input') as HTMLInputElement
    input.value = '{ "value": "forty" }'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settled()
    expect(shown?.textContent).toBe(
        'Problems: meter: "value" must be number, was string',
    )
})
