// 41.37 — A VALUE A MIDDLEWARE READ IS SEEDED AS ONE THE PAGE READ FIRST, over a served app. A value's
// body runs once a request, so a read ahead of the render made its call with no page to record it: the
// document started nothing, and the browser fetched after it had hydrated.
//
// THE REVERT, for every case but the last: drop the `keepEarlier` arm of `recordInRender` in
// `#server/PageRender.ts`; each page's early calls are `[]`.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const PRINCIPAL = 'GET /__abide/principal '

// `?first=` is what the middleware does ahead of the page, in order.
const LAYOUT = `<script server>
import { middleware, principal } from '@abide/abide/server'
import { labeled, readClock, title } from '#src/lib/values.ts'

middleware(async (next, { request }) => {
    for (const step of new URL(request.url).searchParams.getAll('first')) {
        if (step === 'principal') await principal.resolved
        if (step === 'presume') await principal.presume({ name: 'grace' })
        if (step === 'clear') principal.clear()
        if (step === 'title') await title
        if (step === 'clock') await readClock()
        if (step === 'labeled') await labeled('a')
    }
    return next()
})
</script>
`

const VALUES = `import { memo, principal, reactive } from '@abide/abide'
import getClock from '#src/getClock.rpc.ts'
import getLabel from '#src/getLabel.rpc.ts'

export const title = reactive(() => 'for ' + (principal.resolved.get().name ?? 'nobody'))
export const labeled = memo(async (id: string) => (await getLabel({ id })) + '!')
const clock = memo(async () => await getClock())
export const readClock = () => clock()
`

let base = ''
let stop = (): void => {}

beforeAll(async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = 'secret'
    ;({ base, stop } = await serveApp({
        'layout.abide': LAYOUT,
        'lib/values.ts': VALUES,
        'getClock.rpc.ts': `import { rpc } from '@abide/abide/server'\n\nexport default rpc(async () => 'noon')\n`,
        'getLabel.rpc.ts': `import { rpc } from '@abide/abide/server'\n\nexport default rpc(async ({ id }: { id: string }) => 'label ' + id)\n`,
        'index.abide': `<script>\nimport { principal } from '@abide/abide'\n</script>\n\n<main>{principal.resolved.name ?? 'nobody'}</main>`,
        'title.abide': `<script>\nimport { title } from '#src/lib/values.ts'\n</script>\n\n<main>{title}</main>`,
        'clock.abide': `<script>\nimport { reactive } from '@abide/abide'\nimport { readClock } from '#src/lib/values.ts'\n\nconst shown = reactive(() => readClock())\n</script>\n\n<main>{shown}</main>`,
        'label.abide': `<script>\nimport { reactive } from '@abide/abide'\nimport { labeled } from '#src/lib/values.ts'\n\nconst shown = reactive(() => labeled('a'))\n</script>\n\n<main>{shown}</main>`,
        'plain.abide': '<main>plain</main>',
    }))
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

/** The page at `path`: what it says, the calls its head starts, and whose browser it was rendered for. */
async function page(path: string): Promise<{
    said: string | undefined
    calls: string[]
    painted: boolean
    caller: string
}> {
    const answer = await Bun.fetch(base + path)
    const html = await answer.text()
    expect(answer.status).toBe(200)
    const rows = JSON.parse(
        /<script type="application\/json">(.*?)<\/script>/s.exec(html)?.[1] ??
            '[]',
    ) as unknown[][]
    let caller = ''
    for (const line of answer.headers.getSetCookie())
        if (line.startsWith('abide-caller='))
            caller = line.slice(0, line.indexOf(';'))
    return {
        said: /<main>(.*?)<\/main>/s.exec(html)?.[1],
        calls: rows.map((row) => row[0] as string),
        painted: rows.every((row) => row[3] === 1),
        caller,
    }
}

/** What the browser rendered for as `caller` is answered when it asks who it is. */
async function asked(
    caller: string,
): Promise<{ from: string | undefined; name: unknown }> {
    const answer = await Bun.fetch(`${base}/__abide/principal`, {
        headers: { cookie: caller },
    })
    return {
        from: answer.headers.get('server-timing')?.split(';')[0],
        name: ((await answer.json()) as { name?: string }).name,
    }
}

test('a principal a middleware read is seeded by the page that reads it — 41.37, 26.17', async () => {
    const { calls, painted, caller } = await page('/?first=principal')
    expect(calls).toEqual([PRINCIPAL])
    // 41.25 — it had landed, so hydration waits for its answer rather than reading it in flight.
    expect(painted).toBe(true)
    expect((await asked(caller)).from).toBe('Seeded')
})

// THE REVERT: drop `principalDocument.refresh()` from `presumed` in `#server/principal.ts`; the page
// says `grace` and its seed answers nobody, the document the first read resolved to.
test('a sign-in presumed after a read is the one seeded — 41.37, 26.27', async () => {
    const { said, calls, caller } = await page(
        '/?first=principal&first=presume',
    )
    expect(said).toBe('grace')
    expect(calls).toEqual([PRINCIPAL])
    expect(await asked(caller)).toEqual({ from: 'Seeded', name: 'grace' })
})

// THE REVERT: drop `principalDocument.refresh()` from `clear`; the seed answers `grace`.
test('a sign-out after a read is what is seeded — 41.37, 26.9', async () => {
    const { said, caller } = await page(
        '/?first=presume&first=principal&first=clear',
    )
    expect(said).toBe('nobody')
    expect(await asked(caller)).toEqual({ from: 'Seeded', name: undefined })
})

// THE REVERT: drop the walk over `cell.sources` from `rereading`; `calls` is `[]`.
test('a value derived from one a middleware read reports what it was built from — 41.37', async () => {
    const { said, calls } = await page('/title?first=presume&first=title')
    expect(said).toBe('for grace')
    expect(calls).toEqual([PRINCIPAL])
})

// THE REVERT: drop `rereadIn` from the keyed face in `scoped.ts`; both read `[]`.
test("an app's own value a middleware read is seeded, by its args — 41.37", async () => {
    expect((await page('/clock?first=clock')).calls).toEqual(['GET /getClock '])
    expect((await page('/label?first=labeled')).calls).toEqual(
        (await page('/label')).calls,
    )
    expect((await page('/label?first=labeled')).calls).toHaveLength(1)
})

// THE REVERT: record every earlier call as the page begins; both are started for a page with no use
// for them.
test('a page that reads none of what a middleware read starts nothing — 41.37', async () => {
    expect((await page('/plain?first=principal&first=labeled')).calls).toEqual(
        [],
    )
})
