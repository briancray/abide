// 16.124 — AN `Rpc` A FACTORY RETURNED, OR A MEMBER OF ONE'S FACE, IS REFUSED AT BUILD. The build
// mounts a server file's `rpc` by reading the call that declares it (16.73), so one a function of the
// app's built has no verb, address or options the build can read: before this clause it answered
// nowhere, both verbs a 404, and the browser's import of it was refused as though it were no `rpc`
// at all. A member of a face answers at its `rpc`'s address (16.117), and exported alone at none.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'

import { appFixture, buildApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const FACTORY = `import { rpc } from '@abide/abide/server'

export function saving<T>(save: (args: { n: number }) => Promise<T>) {
    return rpc.POST(save)
}

export function handler() {
    return async ({ n }: { n: number }) => ({ got: n })
}
`

const STORE = `import { saving } from './lib/saving.ts'

export default saving(async ({ n }) => ({ got: n }))
`

const DIRECT = `import { rpc } from '@abide/abide/server'

export default rpc.POST(async ({ n }: { n: number }) => ({ got: n }))
`

const WRAPPED = `import { rpc } from '@abide/abide/server'

import { handler } from './lib/saving.ts'

export default rpc.POST(handler())
`

const NAMED = `import { rpc } from '@abide/abide/server'

const direct = rpc.POST(async ({ n }: { n: number }) => ({ got: n }))
export default direct
`

const BOARD = `import { memo } from '@abide/abide'
import { rpc } from '@abide/abide/server'

const kept = rpc(memo(() => ({ n: 0 }), { global: true }), {
    methods: ['GET', 'PUT'],
})
export default kept.set
`

let app = ''
const found = new Map<string, Diagnosis>()

beforeAll(async () => {
    app = appFixture({
        'lib/saving.ts': FACTORY,
        'store.rpc.ts': STORE,
        'direct.rpc.ts': DIRECT,
        'wrapped.rpc.ts': WRAPPED,
        'named.rpc.ts': NAMED,
        'board.rpc.ts': BOARD,
    })
    for (const diagnosis of await checkApp(app))
        if (diagnosis.message.includes('16.124'))
            found.set(diagnosis.path.slice(app.length + 1), diagnosis)
}, 60_000)

afterAll(removeTemporaryModules)

// THE REVERT: drop the `undeclaredRpc` throws from `handlersUnder`; the build exits 0 with `store`
// and `board` mounted nowhere, and `abide check` finds nothing where two errors are due — dropping the
// member's alone loses `board.rpc.ts`. The near misses — `rpc.POST` at the export, over a factory's
// handler, and a name bound to one — are not refused.
test('an Rpc a factory returned, or a member of a face, is refused naming the export and the fix — 16.124', async () => {
    expect([...found.keys()].sort()).toEqual(['board.rpc.ts', 'store.rpc.ts'])
    for (const diagnosis of found.values())
        expect(diagnosis.category).toBe('error')
    expect(found.get('store.rpc.ts')?.message).toContain('export default rpc(')
    expect(found.get('board.rpc.ts')?.message).toContain(
        '`default` is a member of an `Rpc`',
    )
    expect(found.get('board.rpc.ts')?.message).toContain(
        'Export the `rpc` over the source',
    )
    const built = await buildApp(app)
    expect(built.exitCode).not.toBe(0)
    expect(built.stderr).toContain('16.124')
}, 60_000)
