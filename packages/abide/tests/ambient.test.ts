// 11.37 — A `global` BODY READING A REQUEST'S AMBIENT IS A BUILD ERROR NAMING IT, found by the
// checker's own symbols: abide's under another name is caught, an app's own of the same spelling is
// not, and neither is a request-local body or a `csp` read for anything but its `nonce`.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'
import { compileApp } from '#compiler/compileApp.ts'
import type { Diagnosis } from '#compiler/Diagnostics.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'
import { refusal } from './typed.ts'

const SESSION = `import { cookies as jar, memo, principal, reactive } from '@abide/abide'
import { csp, request, response, rpc } from '@abide/abide/server'

export const who = memo(() => principal, { global: true })
export const crumbs = memo(() => jar(), { global: true })
export const nonce = memo(() => csp.nonce, { global: true })
export const policy = memo(() => csp, { global: true })
export const local = reactive(() => request().url)
export const viewer = rpc(() => principal.authenticated, { global: true })
export const framed = rpc(() => response.json(request.ip()), { global: true })
export const boxed = memo(() => ({ principal }), { global: true })
`

const PAGE = `<script>
import { memo } from '@abide/abide'

const route = { x: 1 }
const mine = memo(() => route.x, { global: true })
</script>

<p>{mine}</p>`

let app = ''
let found: Diagnosis[] = []

beforeAll(async () => {
    app = appFixture({
        'package.json': JSON.stringify({
            name: 'ambient-fixture',
            type: 'module',
            imports: { '#src/*': './*' },
        }),
        'index.abide': PAGE,
        'lib/session.ts': SESSION,
    })
    found = (await checkApp(app)).filter((diagnosis) =>
        diagnosis.message.includes('11.37'),
    )
}, 60_000)

afterAll(removeTemporaryModules)

function place(text: string, needle: string): { line: number; column: number } {
    const at = text.indexOf(needle)
    const before = text.slice(0, at)
    return {
        line: before.split('\n').length,
        column: at - before.lastIndexOf('\n'),
    }
}

// THE REVERTS: match the name as spelled rather than the symbol's own and the aliased `jar()` goes
// unfound (3 against 4); drop `readsNonce` and the bare `csp` is found (5 against 4); read
// `reactive(…)` alone in `reactiveOptions` and the `GET`'s global body goes unfound (3 against 4).
// The page's own `route` is the near miss the declaration's path keeps out. A namespace member is a
// read of the ambient that holds it: point `response`'s path in `AMBIENTS` at the module that
// declared it before `response.ts` and `response.json` goes unfound (5 against 6).
test('a global body reading an ambient is found at the read — 11.37', () => {
    expect(
        found.map(({ path, line, column }) => ({
            file: path.slice(app.length + 1),
            line,
            column,
        })),
    ).toEqual([
        { file: 'lib/session.ts', ...place(SESSION, 'principal, {') },
        { file: 'lib/session.ts', ...place(SESSION, 'jar()') },
        { file: 'lib/session.ts', ...place(SESSION, 'csp.nonce') },
        {
            file: 'lib/session.ts',
            ...place(SESSION, 'principal.authenticated'),
        },
        { file: 'lib/session.ts', ...place(SESSION, 'response.json') },
        { file: 'lib/session.ts', ...place(SESSION, 'request.ip') },
        { file: 'lib/session.ts', ...place(SESSION, 'principal }),') },
    ])
    expect(found[1]?.message).toContain('`cookies`')
    expect(found[4]?.message).toContain('`response`')
    expect(found[5]?.message).toContain('`request`')
    expect(found[2]?.message).toContain('`csp.nonce`')
})

// THE BUILD REFUSES, every read named. THE REVERT: drop the `ambient` throw in `compileApp`;
// the compile succeeds.
test('a build refuses a global body reading an ambient — 11.37', async () => {
    const refused = await refusal(compileApp(app))
    expect(refused).toContain('RULEBOOK 11.37')
    expect(refused).toContain('`principal`')
    expect(refused).toContain('`csp.nonce`')
}, 60_000)
