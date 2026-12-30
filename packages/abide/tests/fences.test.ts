// 52.130-52.139, 32.36 — A FENCE DECLARED ONCE, in an app built and served by the CLI: its fields read off
// the type of what draws it, told to an agent, held on every read, and drawn on the server and in
// a real browser — by a component only a `.ts` names, which a tag there chooses by its value.

import { afterAll, expect, test } from 'bun:test'

import { chromium } from 'playwright'

import { appFixture, buildApp, bunTest, startApp } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const METRIC = `<script>
import { props, reactive } from '@abide/abide'
const { metric, from } = props<{ metric: string; from?: string; many?: number[]; onpick?: () => void }>()
let presses = reactive(0)
</script>

<button class="metric" onclick={() => (presses = presses + 1)}>{metric} {from ?? 'ever'} {presses}</button>`

const TIMELINE = `<script>
import { props } from '@abide/abide'
const { source } = props<{ source: string }>()
</script>

<ol class="timeline"><li>{source}</li></ol>`

const FENCES = `import { markdown, raw } from '@abide/abide'
import Metric from './Metric.abide'
import Timeline from './Timeline.abide'

const metric = markdown.fence('metric', {
    draw: Metric,
    description: 'Charts a metric.',
    example: { metric: 'steps' },
    check: ({ metric }) => (metric === 'none' ? 'no such metric' : undefined),
})
const timeline = markdown.fence('timeline', {
    draw: Timeline,
    description: 'Dated events.',
    example: '2026: began',
})
const steps = markdown.fence('steps', {
    draw: ({ year }: { year: number }) =>
        metric({ metric: 'steps', from: \`\${year}-01-01\` }),
})
const loud = markdown.fence('loud', {
    draw: (source: string, info) => raw(\`<b data-info="\${info}">\${source.toUpperCase()}</b>\`),
})
const held = markdown.fence('held', {
    draw: (input: { a: string; pick?: () => void }) => raw(Object.keys(input).join()),
})
export const ANSWER_FENCES = [metric, held, timeline, steps, loud, 'own']
`

const ANSWER = `<script>
import { markdown, props, raw } from '@abide/abide'
import { ANSWER_FENCES } from './ANSWER_FENCES.ts'
const { text } = props<{ text: string }>()
const answer = markdown.incremental({ source: () => text, fences: ANSWER_FENCES })
</script>

{#for section of answer.sections key section}
    {#if section.fence?.component}
        <script>
        const Drawn = section.fence.component
        </script>
        <Drawn {...section.fence.props} />
    {:else if section.fence?.problem}
        <p class="problem">{section.fence.problem}</p>
    {:else}
        {raw(section.html)}
    {/if}
{/for}`

const LIB = {
    'lib/Metric.abide': METRIC,
    'lib/Timeline.abide': TIMELINE,
    'lib/ANSWER_FENCES.ts': FENCES,
    'lib/Answer.abide': ANSWER,
}

const WRITTEN = [
    'Intro',
    '```loud now\nhey\n```',
    '```metric\n{"metric":"pulse","extra":1,"onpick":"x"}\n```',
    '```steps\n{"year":2026}\n```',
    '```timeline\n2020: *a*\n```',
    '```metric\n{"from":3}\n```',
    '```metric\n{"metric":"none"}\n```',
    '```held\n{"a":"x","b":1,"pick":"y"}\n```',
].join('\n\n')

// THE REVERT: drop the module's rewriting (`modules: {}` from `emitApp`), and the fence throws as it is
// declared. Drop `invokeFrom(modules)`, and the metric appended after load is never drawn.
test.concurrent(
    'a fence is drawn by the component its module names, on the server and after load — 52.131, 52.133, 52.134, 34.16',
    async () => {
        const app = appFixture({
            ...LIB,
            'index.abide': `<script>
import { reactive } from '@abide/abide'
import Answer from './lib/Answer.abide'
let text = reactive('\`\`\`loud\\nhey\\n\`\`\`')
</script>

<Answer text={text} />
<button id="more" onclick={() => (text = ${JSON.stringify(WRITTEN).replaceAll('`', '\\u0060')})}>more</button>`,
            'told.rpc.ts': `import { markdown } from '@abide/abide'
import { rpc } from '@abide/abide/server'
import { ANSWER_FENCES } from './lib/ANSWER_FENCES.ts'
export default rpc(({ text }: { text: string }) => ({
    prompt: markdown.prompt(ANSWER_FENCES),
    problems: markdown.problems(text, { fences: ANSWER_FENCES }),
    html: markdown(text, { fences: ANSWER_FENCES }),
}))`,
        })
        const built = await buildApp(app)
        expect(built.stderr).toBe('')
        const { base, stop } = await startApp(app)
        const browser = await chromium.launch({ timeout: HANG_MILLISECONDS })
        try {
            const told = (await (
                await fetch(`${base}/told?text=${encodeURIComponent(WRITTEN)}`)
            ).json()) as { prompt: string; problems: string[]; html: string }
            expect(told.prompt.split('\n\n').slice(1)).toEqual([
                'metric: Charts a metric.\nFields: metric (string), from (string, optional), many ([number], optional)\n```metric\n{"metric":"steps"}\n```',
                'timeline: Dated events.\n```timeline\n2026: began\n```',
            ])
            expect(told.problems.length).toBe(2)
            expect(told.problems[0]).toBe(
                'metric: "metric" is required; "from" must be string, was integer',
            )
            expect(told.problems[1]).toBe('metric: no such metric')
            expect(told.html).toContain('<b data-info="now">HEY</b>')
            // THE REVERT: keep every member in `declaredOf`, and this is `a,b,pick`.
            expect(told.html).toEndWith('</pre>a')
            // 52.139 — a string holds no component.
            expect(told.html).toContain(
                '<code data-language="metric">{&quot;metric&quot;:&quot;steps&quot;,&quot;from&quot;:&quot;2026-01-01&quot;}</code>',
            )

            const page = await browser.newPage()
            const said: string[] = []
            page.on('pageerror', (thrown) => said.push(thrown.message))
            await page.goto(base)
            await page.waitForFunction(
                () => document.querySelector('b') !== null,
            )
            await page.click('#more')
            await page.waitForSelector('.timeline')
            await page.locator('.metric').first().click()
            expect(await page.locator('.metric').allTextContents()).toEqual([
                'pulse ever 1',
                'steps 2026-01-01 0',
            ])
            expect(await page.textContent('.timeline')).toBe('2020: *a*')
            expect(await page.locator('.problem').count()).toBe(2)
            expect(said).toEqual([])
        } finally {
            await browser.close()
            stop()
        }
    },
)

// THE REVERT: drop `renderComponent`'s `TAGGED` read, and the metric is the word `undefined`.
test.concurrent(
    'a component a .ts names is drawn by a tag, on the server and under mount — 34.16',
    async () => {
        const cwd = appFixture({
            ...LIB,
            'bunfig.toml':
                '[test]\npreload = ["@abide/harness/preload", "@abide/abide/test"]\n',
            'a.test.ts': `import { expect, test } from 'bun:test'
import { flushSync, reactive } from '@abide/abide'
import { render } from '@abide/abide/server'
import { mount } from '@abide/harness/abide'
import Answer from './lib/Answer.abide'
const one = '\`\`\`metric\\n{"metric":"pulse"}\\n\`\`\`'
test('server', async () => {
    expect(await new Response(await render(Answer({ text: one }))).text()).toMatch(/pulse/)
})
test('mounted', async () => {
    const text = reactive('hi')
    const mounted = await mount(Answer({ text }))
    text.set('hi\\n\\n' + one)
    flushSync()
    expect(document.querySelector('.metric')?.textContent).toBe('pulse ever 0')
    mounted.stop()
})`,
        })
        const ran = await bunTest(['a.test.ts'], { cwd })
        expect(ran.stderr).toContain(' 2 pass')
    },
)

const refused = async (files: Record<string, string>): Promise<string> => {
    const built = await buildApp(
        appFixture({
            'index.abide': `<script>\nimport { one } from './lib/one.ts'\nconst shown = String(one)\n</script>\n<p>{shown}</p>`,
            'lib/Metric.abide': METRIC,
            'lib/one.ts': `export const one = 1`,
            ...files,
        }),
    )
    expect(built.exitCode, JSON.stringify(files)).not.toBe(0)
    return built.stderr
}

const module = (draw: string, before = ''): Record<string, string> => ({
    'lib/one.ts': `import { markdown } from '@abide/abide'\n${before}\nexport const one = markdown.fence('one', { draw: ${draw} })`,
})

// THE REVERT, per line: answer the facts rather than the message in `factsOf`, and the app builds.
test.concurrent(
    'the build refuses a fence it cannot read, naming its line — 52.130, 52.132, 52.134',
    async () => {
        const importing = `import Metric from './Metric.abide'`
        const said = await Promise.all([
            refused(
                module(
                    '(input: { metric: string }) => Metric(input)',
                    importing,
                ),
            ),
            refused(module('async (source: string) => source')),
            refused(module('(input: unknown) => String(input)')),
            refused(module('(input: { at: Date }) => String(input.at)')),
            refused(module('(input: { pick: () => void }) => String(input)')),
            refused({
                'index.abide': `<script>\nimport { markdown } from '@abide/abide'\nconst one = markdown.fence('one', { draw: ({ a }: { a: number }) => String(a) })\n</script>\n<p>{one({ a: 1 })}</p>`,
            }),
        ])
        for (const [at, words] of [
            'Name a component itself',
            'without a promise',
            'Annotate its parameter',
            'a `Date` at `at`',
            'a function as `pick`',
            'declared in a module',
        ].entries())
            expect(said[at]).toContain(words)
        expect(said[0]).toContain('lib/one.ts:3')
        expect(said[5]).toContain('index.abide:3')
    },
)
