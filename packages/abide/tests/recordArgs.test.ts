// 11.86 — ABSENT ARGS ARE `{}` TO A HANDLER WHOSE ARGS ARE A RECORD. `({ a }: { a?: string })` is
// called with no less than `{}` by its type, and an empty query or body carries nothing: handed on as
// nothing, the body destructures it and the call answers 500. One whose args may be `undefined` is
// handed that, since its body is written to tell the two apart.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const handler = (
    body: string,
    declared = 'rpc',
): string => `import { jsonSchema, memo, rpc } from '@abide/abide/server'

export default ${declared}(${body})
`
const TELLS = `args === undefined ? 'absent' : JSON.stringify(args)`
const SCHEMA = `{ args: jsonSchema<{ a?: string }>({ type: 'object', properties: { a: { type: 'string' } } }) }`

// Called absent first: the two share a key (11.24), so a `{}` after a failed absent call joined it.
const PAGE = `<script server>
export const mine = ({ a }: { a?: string }) => 'a=' + a
</script>

<script>
import { reactive } from '@abide/abide'
import pattern from '#src/pattern.server.ts'

const absent = reactive(() => (pattern as (args?: object) => Promise<string>)())
const empty = reactive(() => pattern({}))
const own = reactive(() => (mine as (args?: object) => Promise<string>)())
</script>

<p>{absent} {empty} {own}</p>`

let stop = (): void => {}
let base = ''

beforeAll(async () => {
    ;({ base, stop } = await serveApp({
        'index.abide': PAGE,
        'pattern.server.ts': handler(`({ a }: { a?: string }) => 'a=' + a`),
        'named.server.ts': handler(`(args: { a?: string }) => ${TELLS}`),
        'either.server.ts': handler(
            `(args: { a?: string } | { b?: number }) => ${TELLS}`,
        ),
        'kept.server.ts': handler(`memo(({ a }: { a?: string }) => 'a=' + a)`),
        'gated.server.ts': handler(
            `({ a }: { a?: string }) => 'a=' + a, ${SCHEMA}`,
        ),
        'optional.server.ts': handler(`(args?: { a?: string }) => ${TELLS}`),
        'possibly.server.ts': handler(
            `(args: { a?: string } | undefined) => ${TELLS}`,
        ),
        'defaulted.server.ts': handler(
            `({ a }: { a?: string } = { a: 'whole' }) => 'a=' + a`,
        ),
        'needed.server.ts': handler(`({ a }: { a: string }) => 'a=' + a`),
        'write.server.ts': handler(
            `({ a, ...rest }: { a?: string; b?: string }) => 'a=' + a + Object.keys(rest).length`,
            'rpc.POST',
        ),
    }))
}, 30_000)

afterAll(() => {
    stop()
    removeTemporaryModules()
})

async function answered(path: string, method = 'GET'): Promise<string> {
    const answer = await Bun.fetch(`${base}/${path}`, { method })
    return answer.ok ? String(await answer.json()) : `refused ${answer.status}`
}

// THE REVERT: empty `recordArgs`; `pattern`, `kept` and `write` read `refused 500`, `gated`
// `refused 422`, and `named` and `either` `absent`.
test('a call sending nothing hands a required record {} — 11.86', async () => {
    expect({
        pattern: await answered('pattern'),
        named: await answered('named'),
        either: await answered('either'),
        kept: await answered('kept'),
        gated: await answered('gated'),
        write: await answered('write', 'POST'),
        needed: await answered('needed'),
    }).toEqual({
        pattern: 'a=undefined',
        named: '{}',
        either: '{}',
        kept: 'a=undefined',
        gated: 'a=undefined',
        write: 'a=undefined0',
        needed: 'refused 422',
    })
})

// THE REVERT: answer `true` from `argsTakeRecord` whatever the members; the first two read `{}` and
// the third `a=undefined`.
test('args that may be undefined arrive absent — 11.87', async () => {
    expect([
        await answered('optional'),
        await answered('possibly'),
        await answered('defaulted'),
    ]).toEqual(['absent', 'absent', 'a=whole'])
})

// THE REVERT: empty `recordArgs`; every call in the page fails and it answers 500, the `{}` one joining the absent one.
test('an in-process call is handed {} too, a private handler included — 11.86', async () => {
    const page = await Bun.fetch(base)
    const text = (await page.text()).replace(/<!--.*?-->/g, '')
    expect(page.status).toBe(200)
    expect(text).toContain('<p>a=undefined a=undefined a=undefined</p>')
})

test('an MCP call is handed {} with empty arguments and with none — 11.86', async () => {
    const said: string[] = []
    for (const name of ['get_pattern', 'post_write'])
        for (const given of [{ arguments: {} }, {}]) {
            const answer = await Bun.fetch(`${base}/__abide/mcp`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'tools/call',
                    params: { name, ...given },
                }),
            })
            const { result } = (await answer.json()) as {
                result: { content: { text: string }[] }
            }
            said.push(result.content[0]?.text as string)
        }
    expect(said).toEqual([
        '"a=undefined"',
        '"a=undefined"',
        '"a=undefined0"',
        '"a=undefined0"',
    ])
})
