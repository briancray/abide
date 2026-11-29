// 16.124 — AN `Rpc` A FACTORY RETURNED IS REFUSED AT BUILD. The build mounts a server file's `rpc`
// by reading the call that declares it (16.73), so one a function of the app's built has no verb,
// address or options the build can read: before this clause it answered nowhere, both verbs a 404,
// and the browser's import of it was refused as though it were no `rpc` at all.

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

const HANDLERS = `import { rpc } from '@abide/abide/server'

import { handler, saving } from './lib/saving.ts'

export const store = saving(async ({ n }) => ({ got: n }))
export const direct = rpc.POST(async ({ n }: { n: number }) => ({ got: n }))
export const wrapped = rpc.POST(handler())
export const named = direct
`

let app = ''
let found: Diagnosis[] = []

beforeAll(async () => {
    app = appFixture({
        'lib/saving.ts': FACTORY,
        'save.server.ts': HANDLERS,
    })
    found = (await checkApp(app)).filter((diagnosis) =>
        diagnosis.message.includes('16.124'),
    )
}, 60_000)

afterAll(removeTemporaryModules)

// THE REVERT: drop the `undeclaredRpc` throw from `handlersUnder`; the build exits 0 with `store`
// mounted nowhere, and `abide check` finds nothing — `[]` where one error is due. The near misses —
// `rpc.POST` at the export, over a factory's handler, and a name bound to one — are not refused.
test('an Rpc a factory returned is refused, naming the export and the fix — 16.124', async () => {
    expect(
        found.map(({ path, category }) => [
            path.slice(app.length + 1),
            category,
        ]),
    ).toEqual([['save.server.ts', 'error']])
    expect(found[0]?.message).toContain('`store`')
    expect(found[0]?.message).toContain('export const store = rpc(')
    const built = await buildApp(app)
    expect(built.exitCode).not.toBe(0)
    expect(built.stderr).toContain('16.124')
}, 60_000)
