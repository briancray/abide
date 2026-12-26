// 16.18, 19.7, 19.9, 38.61 — WHAT A CALL'S ARGS ARE BEFORE ITS HANDLER SEES THEM, asked without a
// request or a scope: name and value pairs collapsed (a name given twice a list, for a query, a form
// and `abide call` alike), text coerced to the declared types, and the result held to the annotation.

import { expect, test } from 'bun:test'

import { rpc } from '#server'
import { argsFor, derivedArgs } from '#server/argsContract.ts'
import { type Mounted, mountHandlers } from '#server/mountHandlers.ts'
import { rpcFileMount } from '#server/rpcFileMount.ts'
import { coerceArgs } from '#shared/coerceArgs.ts'
import { datedArgs } from '#shared/datedArgs.ts'
import { isFailed } from '#shared/Failed.ts'
import { HandlerRoute } from '#shared/HandlerRoute.ts'
import { collapsed, queryText } from '#shared/queryText.ts'

const SCHEMA = {
    type: 'object',
    properties: {
        id: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' } },
    },
    required: ['id'],
}

// The handler as the module it is loaded through leaves it: held to the schema its annotation
// derives, which its text args are then coerced by too.
function heldTo(schema: typeof SCHEMA): Mounted['handler'] {
    const handler = rpc(
        (_args: { id: number; tags?: string[] }) => 1,
    ) as unknown as Mounted['handler']
    derivedArgs(handler, schema)
    return handler
}

const found = heldTo(SCHEMA)

// 16.18, 38.61 — THE REVERT: keep only the last value of a repeated name in `collapsed`; `tags` reads
// 'b' and the CLI's `tag=a tag=b` sends one.
test('a name given twice is a list, given once its text — 16.18, 38.61', () => {
    expect(collapsed(new URLSearchParams('id=4&tags=a&tags=b'))).toEqual({
        id: '4',
        tags: ['a', 'b'],
    })
})

// 19.7 — THE TEXT A URL CARRIED, AS THE DECLARED TYPES, and a body's JSON as it was sent. THE REVERT:
// coerce only where the query is non-empty; a form's `''` reads as JSON and `id` stays '4'.
test('text args are coerced and JSON args are not — 19.7', () => {
    expect(argsFor(found, { id: '4', tags: 'a' }, '?id=4&tags=a')).toEqual({
        id: 4,
        tags: ['a'],
    })
    expect(argsFor(found, { id: '4' }, '')).toEqual({ id: 4 })
    expect(argsFor(found, { id: 4 }, undefined)).toEqual({ id: 4 })
})

// 19.27 — A RECORD, OR A LIST OF RECORDS, IS READ FROM ITS JSON TEXT where the schema declares one,
// and a text member that looks like JSON stays text. THE REVERT: drop the JSON arm from
// `coerceMember`; `filter` reaches the schema as text and is refused.
test('a declared record or list of records is read from its JSON text — 19.27', () => {
    const search = rpc(
        (_args: {
            filter: { stage: string }
            picks: { id: number }[]
            note: string
        }) => 1,
    ) as unknown as Mounted['handler']
    derivedArgs(search, {
        type: 'object',
        properties: {
            filter: {
                type: 'object',
                properties: { stage: { type: 'string' } },
            },
            picks: { type: 'array', items: { type: 'object' } },
            note: { type: 'string' },
        },
    })
    const query = new URLSearchParams({
        filter: '{"stage":"won"}',
        picks: '[{"id":1}]',
        note: '{"not":"parsed"}',
    })
    expect(argsFor(search, collapsed(query), `?${query}`)).toEqual({
        filter: { stage: 'won' },
        picks: [{ id: 1 }],
        note: '{"not":"parsed"}',
    })
})

// 19.31 — A VALUE DECLARED BESIDE A LIST, GIVEN ONCE, IS THE VALUE, the args a call sending it would
// carry, and repeated it is the list; a list declared alone given once is still a list. THE REVERT:
// drop the scalar arm from `coerceMember`; `stage` reads `[2]` where `2` is due.
test('a value declared beside a list is one value when given once — 19.31', () => {
    const pick = rpc(
        (_args: { stage: number | number[]; tags: string[] }) => 1,
    ) as unknown as Mounted['handler']
    derivedArgs(pick, {
        type: 'object',
        properties: {
            stage: { type: ['number', 'array'], items: { type: 'number' } },
            tags: { type: 'array', items: { type: 'string' } },
        },
    })
    const once = new URLSearchParams('stage=2&tags=a')
    const twice = new URLSearchParams('stage=2&stage=3')
    expect([
        argsFor(pick, collapsed(once), `?${once}`),
        argsFor(pick, collapsed(twice), `?${twice}`),
    ]).toEqual([{ stage: 2, tags: ['a'] }, { stage: [2, 3] }])
})

// 19.9 — ARGS THAT DO NOT HOLD TO THE ANNOTATION ARE REFUSED, thrown as the refusal answered. THE
// REVERT: drop the `DERIVED_ARGS` check; the text id is handed to the handler.
test('args that do not hold to the annotation are refused — 19.9', () => {
    let refused: unknown
    try {
        argsFor(found, { id: 'four' }, '?id=four')
    } catch (thrown) {
        refused = thrown
    }
    expect(isFailed(refused) && refused.status).toBe(422)
})

// 19.9 — NO ARGS AT ALL ARE AN EMPTY RECORD, held to the same annotation: a required member missing is
// refused rather than handed to a handler that destructures nothing. Args with nothing required
// still arrive as none. THE REVERT: skip validation where nothing was sent; the call is let through.
test('a call that sends no args is held to the annotation — 19.9', () => {
    let refused: unknown
    try {
        argsFor(found, undefined, '')
    } catch (thrown) {
        refused = thrown
    }
    expect(isFailed(refused) && refused.status).toBe(422)
    expect(
        argsFor(heldTo({ ...SCHEMA, required: [] }), undefined, ''),
    ).toBeUndefined()
})

// 16.65, 16.66, 19.7 — A PATH'S PARAMETERS ARE ARGS TOO, coerced to the declared types where the rest
// of the args are a JSON body, and refused where the request names one as well. THE REVERT: lay the
// path's text in uncoerced; `id` reaches the annotation as '4' and is refused.
test("a path's parameters join the args, coerced, and are never named twice — 16.65, 16.66", () => {
    expect(argsFor(found, { tags: ['a'] }, undefined, { id: '4' })).toEqual({
        tags: ['a'],
        id: 4,
    })
    expect(argsFor(found, undefined, '', { id: '4' })).toEqual({ id: 4 })
    let refused: unknown
    try {
        argsFor(found, { id: 4 }, undefined, { id: '4' })
    } catch (thrown) {
        refused = thrown
    }
    expect(isFailed(refused) && refused.status).toBe(400)
})

// 16.66 — WHAT NO PARAMETER TOOK IS KEPT AS GIVEN, a member the caller named `__proto__` included:
// args an MCP tool call or a JSON body carries are keyed by the input (`putOwn`). THE REVERT: assign
// `rest[name]` where `split` calls `putOwn`; the member re-parents `rest` and is gone from its body.
test('a member no parameter takes is kept as an own member, `__proto__` included — 16.66', () => {
    const { path, rest } = new HandlerRoute('/deals/[id]').split(
        JSON.parse('{"id":"7","note":"a","__proto__":{"admin":true}}'),
    )
    expect(path).toBe('/deals/7')
    expect(JSON.stringify(rest)).toBe('{"note":"a","__proto__":{"admin":true}}')
    expect((rest as { admin?: boolean }).admin).toBeUndefined()
})

// 19.9 — A ROW'S DERIVED SCHEMA REACHES A HANDLER ITS MODULE NEVER HELD TO IT: a bundled
// executable's handler faces file no `derivedArgs`, so the row the build wrote is what the mount
// holds it to. THE REVERT: drop the `derivedArgs` call from `mountHandlers`; `id` arrives as '42'.
test('a mounted row holds its handler to the schema the build derived — 19.9', async () => {
    const loose = rpc((_args: { id: number }) => 1)
    const handlers = await mountHandlers([
        {
            ...rpcFileMount(
                {
                    address: '/bundled',
                    source: 'bundled.ts',
                    scope: '/',
                    matchers: {},
                },
                {
                    method: 'GET',
                    cli: false,
                    mcp: false,
                    description: undefined,
                    middleware: [],
                    copy: undefined,
                    defaults: undefined,
                    takesRecord: false,
                    args: SCHEMA,
                    result: undefined,
                    chunk: undefined,
                },
            ),
            load: async () => ({ default: loose }),
        },
    ])
    const mounted = handlers.get('GET /bundled') as Mounted
    expect(argsFor(mounted.handler, { id: '42' }, '?id=42')).toEqual({ id: 42 })
})

// 19.7 — a name the request chose is an own member, never the args' prototype.
// THE REVERT: with `args[name] =` for `putOwn`, `__proto__=x&__proto__=y` read back with no own
// member at all and an array as the record's prototype — `Object.keys` ['n'], `.length` 2.
test('a query or form member named __proto__ is an own member of the args — 19.7', () => {
    const args = collapsed(new URLSearchParams('__proto__=x&__proto__=y&n=1'))
    expect(Object.getPrototypeOf(args)).toBe(Object.prototype)
    expect(Object.keys(args)).toEqual(['__proto__', 'n'])
    expect(Object.getOwnPropertyDescriptor(args, '__proto__')?.value).toEqual([
        'x',
        'y',
    ])
    const single = collapsed(new URLSearchParams('__proto__=x'))
    expect(Object.getOwnPropertyDescriptor(single, '__proto__')?.value).toBe(
        'x',
    )
})

// 19.32 — IN PROCESS AS OVER THE WIRE: a `Date` is its own text to the schema, and one naming no moment is
// refused. THE REVERT: drop the `Date` arm in `validateJson`'s `check`; the in-process call is refused.
test('a Date given in process is accepted, and an invalid one refused — 19.32', async () => {
    const handler = rpc((args: { at: Date }) => args.at.getTime())
    derivedArgs(handler as never, {
        type: 'object',
        properties: { at: { type: 'string', format: 'date-time' } },
        required: ['at'],
        additionalProperties: false,
    })
    expect(await handler({ at: new Date(5) })).toBe(5)
    expect(await handler({ at: '1970-01-01T00:00:00.005Z' } as never)).toBe(5)
    const refused = await Promise.resolve()
        .then(() => handler({ at: new Date(Number.NaN) }))
        .catch((thrown: unknown) => thrown)
    expect(isFailed(refused)).toBe(true)
})

// 19.32 — WHAT STANDS AT THE TEXT IS WHAT IS ASKED, through every union above it. THE REVERTS: compare the
// arms' records whole; `nested` is text. Pass over an arm that says nothing of its items, or of a member; the
// text of `widened` and of `open` is made a Date no type there says it is.
test('a Date is made where every arm that takes the text is one — 19.32', () => {
    const date = { type: 'string', format: 'date-time' }
    const text = '2026-12-01'
    const on = (more: object) => ({
        type: 'object',
        properties: {
            m: { type: 'object', properties: { on: date, ...more } },
        },
    })
    const of = (document: object, value: unknown): string =>
        JSON.stringify(
            datedArgs(document as never, value),
            function (key, held) {
                return (this as Record<string, unknown>)[key] instanceof Date
                    ? 'DATE'
                    : held
            },
        )
    expect(
        of(
            { anyOf: [on({}), on({ x: { type: 'number' } })] },
            { m: { on: text } },
        ),
    ).toBe('{"m":{"on":"DATE"}}')
    expect(
        of({ anyOf: [{ type: 'array', items: date }, { type: 'array' }] }, [
            text,
            5,
        ]),
    ).toBe('["2026-12-01",5]')
    const open = { type: 'object', properties: {}, additionalProperties: true }
    const closed = {
        type: 'object',
        properties: { at: date },
        additionalProperties: false,
    }
    expect(of({ anyOf: [closed, open] }, { at: text })).toBe(
        '{"at":"2026-12-01"}',
    )
    expect(
        of(
            { anyOf: [closed, { ...open, additionalProperties: false }] },
            { at: text },
        ),
    ).toBe('{"at":"DATE"}')
    expect(
        of(
            {
                anyOf: [
                    date,
                    {
                        anyOf: [
                            { type: 'null' },
                            { type: 'string', const: 'now' },
                        ],
                    },
                ],
            },
            text,
        ),
    ).toBe('"DATE"')
})

// 19.27 — THE REVERT: ask a list's items alone in `holdsStructure`; the one JSON text is wrapped, not parsed.
test('a list of a union holding a record is read from its JSON text — 19.27', () => {
    const picks = rpc((_args: { p: ({ a: number } | string)[] }) => 1)
    derivedArgs(picks as never, {
        type: 'object',
        properties: {
            p: {
                type: 'array',
                items: {
                    anyOf: [
                        { type: 'string' },
                        {
                            type: 'object',
                            properties: { a: { type: 'number' } },
                        },
                    ],
                },
            },
        },
    })
    const query = queryText({ p: [{ a: 1 }, 'x'] })
    expect(
        argsFor(
            picks as never,
            collapsed(new URLSearchParams(query)),
            `?${query}`,
        ),
    ).toEqual({ p: [{ a: 1 }, 'x'] })
})

// 19.7, 19.30 — A UNION IS COERCED AS EACH OF ITS ARMS. THE REVERT: read a union as declaring no type; a record or
// `null` beside it stays text, and the schema refuses it.
test('a member that is a union is coerced as the kinds its arms declare — 19.7, 19.30', () => {
    const record = { type: 'object', properties: { id: { type: 'string' } } }
    const document = {
        properties: {
            deal: { anyOf: [record, { type: 'null' }] },
            at: {
                anyOf: [
                    { type: 'string', format: 'date-time' },
                    { type: 'number' },
                ],
            },
        },
    }
    expect(
        coerceArgs({ deal: '{"id":"a"}', at: '5' }, document as never, '?'),
    ).toEqual({ deal: { id: 'a' }, at: 5 })
    expect(coerceArgs({ deal: 'null' }, document as never, '?')).toEqual({
        deal: null,
    })
})

// 19.7, 19.27 — ARGS WHOSE DOCUMENT IS A UNION ARE COERCED AS ITS ARMS DECLARE EACH MEMBER: a member
// one arm declares is read as that arm reads it, and one several declare as the union of theirs.
// THE REVERT: return the args as they came where the document holds no `properties`; `mediaId` stays
// the text '7' and `parsed` the JSON text, and the schema refuses the call.
test('args whose document is a union are coerced as its arms declare each member — 19.7, 19.27', () => {
    const parsed = {
        type: 'object',
        properties: { season: { type: 'number' }, type: { type: 'string' } },
    }
    const document = {
        anyOf: [
            {
                type: 'object',
                properties: {
                    mediaId: { type: 'number' },
                    tmdbId: { type: 'number' },
                    parsed,
                },
            },
            {
                anyOf: [
                    {
                        type: 'object',
                        properties: {
                            fileIds: {
                                type: 'array',
                                items: { type: 'number' },
                            },
                            tmdbId: { type: 'number' },
                            parsed,
                        },
                    },
                ],
            },
        ],
    }
    expect(
        coerceArgs(
            { mediaId: '7', tmdbId: '12', parsed: '{"season":2,"type":"tv"}' },
            document as never,
            '?',
        ),
    ).toEqual({ mediaId: 7, tmdbId: 12, parsed: { season: 2, type: 'tv' } })
    expect(
        coerceArgs(
            { fileIds: ['1', '2'], tmdbId: '3' },
            document as never,
            '?fileIds=1&fileIds=2',
        ),
    ).toEqual({ fileIds: [1, 2], tmdbId: 3 })
})

// 19.32 — THE ARM A VALUE IS, BY ITS CONST MEMBERS. THE REVERT: let every arm speak; the other's text stops `at`.
test('a Date is made by the arm the record is, told by its const members — 19.32', () => {
    const document = {
        anyOf: [
            {
                type: 'object',
                properties: {
                    kind: { type: 'string', const: 'a' },
                    at: { type: 'string', format: 'date-time' },
                },
            },
            {
                type: 'object',
                properties: {
                    kind: { type: 'string', const: 'b' },
                    at: { type: 'string' },
                },
            },
        ],
    }
    const made = datedArgs(document as never, {
        kind: 'a',
        at: '2020-01-01T00:00:00Z',
    }) as { at: unknown }
    expect(made.at instanceof Date).toBe(true)
})

// 19.7, 19.31 — A LIST BESIDE `null` IS STILL A LIST. THE REVERTS: read a union's items off the member alone; the
// numbers stay text, and are refused. Read one given once as the value whatever it spells; `a` is no `null`, refused.
test('a list a union declares beside null is coerced as the list — 19.7, 19.31', () => {
    const document = {
        properties: {
            ids: {
                anyOf: [
                    { type: 'array', items: { type: 'number' } },
                    { type: 'null' },
                ],
            },
            tags: {
                anyOf: [
                    { type: 'array', items: { type: 'string' } },
                    { type: 'null' },
                ],
            },
        },
    }
    expect(
        coerceArgs({ ids: ['1', '2'] }, document as never, '?ids=1&ids=2'),
    ).toEqual({ ids: [1, 2] })
    expect(
        coerceArgs(
            { tags: 'a', ids: 'null' },
            document as never,
            '?tags=a&ids=null',
        ),
    ).toEqual({ tags: ['a'], ids: null })
})

// 19.32 — THE REVERT: tell arms apart by `const` alone; the arm naming two kinds blocks the Date.
test('a Date is made by the arm the record is, told by its enum members too — 19.32', () => {
    const made = datedArgs(
        {
            anyOf: [
                {
                    type: 'object',
                    properties: {
                        kind: { type: 'string', enum: ['b', 'c'] },
                        at: { type: 'string' },
                    },
                },
                {
                    type: 'object',
                    properties: {
                        kind: { type: 'string', const: 'a' },
                        at: { type: 'string', format: 'date-time' },
                    },
                },
            ],
        } as never,
        { kind: 'a', at: '2020-01-01T00:00:00Z' },
    ) as { at: unknown }
    expect(made.at instanceof Date).toBe(true)
})

// 19.30, 19.32 — A BLANK IS NO DATE wherever the `Date` is the one arm taking that text, read by the arms `datedArgs`
// reads. THE REVERT: know a `Date` only alone or beside `null` and nothing else; `when` and `at` keep `''`, refused.
test('a blank beside a Date is absent, or null, whatever else the union holds — 19.30, 19.32', () => {
    const date = { type: 'string', format: 'date-time' }
    const document = {
        properties: {
            when: {
                anyOf: [
                    { type: 'string', const: 'now' },
                    date,
                    { type: 'null' },
                ],
            },
            at: { anyOf: [{ anyOf: [date, { type: 'number' }] }] },
            note: { anyOf: [date, { type: 'string' }] },
        },
    }
    expect(
        coerceArgs({ when: '', at: '', note: '' }, document as never, '?'),
    ).toEqual({ when: null, note: '' })
    expect(
        coerceArgs({ when: 'now', at: '5' }, document as never, '?'),
    ).toEqual({ when: 'now', at: 5 })
})
