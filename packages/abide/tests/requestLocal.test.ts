// 11.32 THROUGH A SERVED APP. `scope.test.ts` gates the mechanism in one process; this is the
// claim a host depends on: a value an app's module builds at import is one value per REQUEST, so
// what one reader's page wrote is not what the next reader's page renders. Spawned rather than
// served in here for `serve.test.ts`'s reason — happy-dom's preload clobbers `Response`.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

// THE PAGE WRITES DURING ITS OWN RENDER, which is the one write a request makes that nothing else
// can explain: with the value process-wide, the second request starts from the first one's count.
const PAGE = `<script>
import { visits } from '#src/lib/visits.ts'

visits += 1
</script>

<main><p id="visits">{visits}</p></main>`

const TRAIL = `import { rpc } from '@abide/abide/server'
import { nested, promised, trail } from './lib/trail.ts'

export default rpc.POST(async ({ who }: { who: string }) => {
    await promised
    trail.patch((names) => { names.push(who) })
    nested.patch((held) => { held.people.get('all')?.push(who) })
    promised.patch((names) => { names.push(who) })
    return {
        trail: trail.get().join(),
        nested: (nested.get().people.get('all') ?? []).join(),
        promised: promised.get().join(),
        ran: nested.get().run(),
    }
})
`

let stop = (): void => {}
let base = ''

beforeAll(async () => {
    ;({ base, stop } = await serveApp({
        'index.abide': PAGE,
        'lib/visits.ts': `import { reactive } from '@abide/abide'\n\nexport const visits = reactive(0)\n`,
        'trail.rpc.ts': TRAIL,
        'lib/trail.ts': `import { reactive } from '@abide/abide'

export const trail = reactive<string[]>([])
export const nested = reactive({ people: new Map([['all', [] as string[]]]), run: () => 1 })
export const promised = reactive(Promise.resolve([] as string[]))\n`,
    }))
}, 30_000)

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// THE REVERT: render with `render(bound, …)` in `answerRequest` rather than through
// `inScopeEachPull`; the page runs in no request, reaches the value built at import, and the
// third request renders 3 where 1 is due.
test('a module-level value is one value per request, on the served app — 11.32', async () => {
    const rendered: string[] = []
    for (let visit = 0; visit < 3; visit += 1) {
        const html = await (await Bun.fetch(`${base}/`)).text()
        rendered.push(/<p id="visits">(\d+)<\/p>/.exec(html)?.[1] ?? html)
    }
    expect(rendered).toEqual(['1', '1', '1'])
})

// 11.90 — A PATCH IS ITS REQUEST'S ALONE: it mutates in place, and what a module's value opens at is
// one object every request opens at. THE REVERT: drop `ownedOpening` from `patchCell`; the second
// caller is answered the first one's name — `ada,bob` where `bob` is due.
test('a patch in one request reaches no other, on the served app — 11.90', async () => {
    const answered: unknown[] = []
    for (const who of ['ada', 'bob']) {
        const answer = await Bun.fetch(`${base}/trail`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ who }),
        })
        answered.push(await answer.json())
    }
    expect(answered).toEqual([
        { trail: 'ada', nested: 'ada', promised: 'ada', ran: 1 },
        { trail: 'bob', nested: 'bob', promised: 'bob', ran: 1 },
    ])
})
