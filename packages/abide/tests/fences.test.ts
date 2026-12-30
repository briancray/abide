// 52.130-52.139, 32.36 — A FENCE DECLARED ONCE, in an app built and served by the CLI: its fields read off
// the type of what draws it, told to an agent, held on every read, and drawn on the server and under
// `mount` — by a component only a `.ts` names, which a tag there chooses by its value. The browser is `e2e/fences.spec.ts`'s.

import { afterAll, expect, test } from 'bun:test'

import { appFixture, buildApp, bunTest, startApp } from './builtApp.ts'
import { fenceApp } from './fixtures/fenceApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

// THE REVERT: drop the module's rewriting (`modules: {}` from `emitApp`), and the fence throws as it is
// declared.
test.concurrent(
    'a fence is read, told of and checked as its module declares it — 52.131, 52.133, 52.134',
    async () => {
        const app = appFixture({
            ...fenceApp.lib,
            'index.abide': fenceApp.page,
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
        try {
            const told = (await (
                await fetch(
                    `${base}/told?text=${encodeURIComponent(fenceApp.written)}`,
                )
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
        } finally {
            stop()
        }
    },
)

// THE REVERT: drop `renderComponent`'s `TAGGED` read, and the metric is the word `undefined`.
test.concurrent(
    'a component a .ts names is drawn by a tag, on the server and under mount — 34.16',
    async () => {
        const cwd = appFixture({
            ...fenceApp.lib,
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
            'lib/Metric.abide': fenceApp.lib['lib/Metric.abide'],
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
