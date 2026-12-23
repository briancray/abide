// SECTION 48 — A PROBLEM REPORT, on the server: which lines a draft is handed and to whom, what is
// taken out of it, and that every `onReport` hears it. The browser's half is `reportDialog.test.ts`.

import { afterEach, beforeAll, expect, test } from 'bun:test'

import { log, onReport, type Report, report, rpc, trace } from '#server'
import { serveLocally } from '#server/bridgeRelay.ts'
import { refuse } from '#shared'
import { writeSpan } from '#shared/log.ts'

import { inMemoryApp } from './inMemoryApp.ts'

const WINDOW = 'abide-native-credential=window-secret'
const SECRET = 'sealing-secret-1234'
const WEB_SEAL = 'issued-seal-5678'
const saved = process.env.ABIDE_PRINCIPAL_SECRET
const unfile: (() => void)[] = []

beforeAll(async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = SECRET
    process.env.ABIDE_WEB_SEAL = WEB_SEAL
    await serveLocally('window-secret')
})

afterEach(() => {
    for (const stop of unfile.splice(0)) stop()
})

process.on('exit', () => {
    delete process.env.ABIDE_WEB_SEAL
    if (saved === undefined) delete process.env.ABIDE_PRINCIPAL_SECRET
    else process.env.ABIDE_PRINCIPAL_SECRET = saved
})

/** Every report the app's `onReport` is handed while the test runs. */
function received(): Report[] {
    const reports: Report[] = []
    unfile.push(onReport((sent) => void reports.push(sent)))
    return reports
}

const sync = {
    'probe/sync.rpc.ts': {
        default: rpc(() => {
            log(`contact loaded with key ${SECRET}`)
            log.error('billing refused the key')
            return trace()
        }),
    },
}

async function failedSync(
    app: Awaited<ReturnType<typeof inMemoryApp>>,
): Promise<string> {
    return (
        await app.fetch(new Request('http://app.test/probe/sync'))
    ).json() as Promise<string>
}

// THE REVERT: drop `fromNativeWindow()` from `linesHandler` — the stranger reads both lines too.
test('the server hands its lines for a trace to the native app’s window alone — 48.4, 48.5', async () => {
    await using app = await inMemoryApp(sync)
    const traced = await failedSync(app)
    const lines = async (cookie: string): Promise<{ message: string }[]> =>
        (
            await app.fetch(
                new Request(
                    `http://app.test/__abide/report/lines?traces=${traced}`,
                    {
                        headers: { cookie },
                    },
                ),
            )
        ).json()
    expect((await lines(WINDOW)).map((line) => line.message)).toEqual([
        'contact loaded with key [redacted ABIDE_PRINCIPAL_SECRET]',
        'billing refused the key',
    ])
    expect(await lines('abide-native-credential=guessed')).toEqual([])
    expect(await lines('')).toEqual([])
})

// THE REVERT: drop `redactedLine` from `deliver` — the page's line reaches `onReport` holding the secret.
test('a sent report reaches every onReport with its secrets taken out, and the window’s gains the server’s lines — 48.4, 48.6, 48.10, 48.11', async () => {
    const reports = received()
    const also = received()
    await using app = await inMemoryApp(sync)
    const traced = await failedSync(app)
    const send = (cookie: string) =>
        app.fetch(
            new Request('http://app.test/__abide/report', {
                method: 'POST',
                headers: {
                    cookie,
                    'content-type': 'application/json',
                    'user-agent': 'abide-native/1.4.0',
                },
                body: JSON.stringify({
                    summary: 'Sync fails',
                    description: `I pasted ${SECRET} and ${WEB_SEAL} into the form`,
                    route: '/ops',
                    traces: [traced],
                    lines: [
                        {
                            time: '2026-01-01T00:00:00.000Z',
                            level: 'warning',
                            namespace: 'app',
                            message: `clicked sync after pasting ${SECRET}`,
                            trace: traced,
                        },
                    ],
                }),
            }),
        )
    expect((await send(WINDOW)).status).toBe(200)
    expect((await send('')).status).toBe(200)
    expect(also).toHaveLength(2)
    const [window, stranger] = reports as [Report, Report]
    expect(window.description).toBe(
        'I pasted [redacted ABIDE_PRINCIPAL_SECRET] and [redacted ABIDE_WEB_SEAL] into the form',
    )
    expect(window.platform).toBe('abide-native/1.4.0')
    expect(window.lines.map((line) => line.message)).toEqual([
        'clicked sync after pasting [redacted ABIDE_PRINCIPAL_SECRET]',
        'contact loaded with key [redacted ABIDE_PRINCIPAL_SECRET]',
        'billing refused the key',
    ])
    // A page's line claims no trace of its own.
    expect(window.lines[0]?.trace).toBe('')
    expect(stranger.lines.map((line) => line.message)).toEqual([
        'clicked sync after pasting [redacted ABIDE_PRINCIPAL_SECRET]',
    ])
    expect(window.markdown).toContain('## Sync fails')
    expect(window.markdown).not.toContain(SECRET)
})

// 48.10 — A SPAN SAYS AGAIN WHAT ITS LINE DOES, its name and its attributes among them, and the
// route is the page's to name. THE REVERTS: hand on `line.span`, and the report holds the secret 2
// times in its lines, or its `attributes` alone, and 1; hand on `given.route`, and its route and its markdown hold it.
test('a span and a route a report carries hold no secret — 48.10', async () => {
    const reports = received()
    await using app = await inMemoryApp({
        'probe/sync.rpc.ts': {
            default: rpc(async () => {
                await trace.span(`billing ${SECRET}`, () => 1)
                // As `abide:request` writes one, open under DEBUG.
                writeSpan(new Date().toISOString(), 'GET /', {
                    id: 'a',
                    parent: '',
                    name: 'GET',
                    kind: 'server',
                    duration: 1,
                    status: 'ok',
                    attributes: { 'url.path': `/${SECRET}` },
                })
                return trace()
            }),
        },
    })
    const traced = await failedSync(app)
    await app.fetch(
        new Request('http://app.test/__abide/report', {
            method: 'POST',
            headers: { cookie: WINDOW, 'content-type': 'application/json' },
            body: JSON.stringify({
                summary: 's',
                description: '',
                route: `/ops/${SECRET}`,
                traces: [traced],
                lines: [],
            }),
        }),
    )
    const [sent] = reports as [Report]
    expect(
        sent.lines.some(
            (line) => typeof line.span?.attributes['url.path'] === 'string',
        ),
    ).toBe(true)
    expect(JSON.stringify(sent.lines).split(SECRET).length - 1).toBe(0)
    expect(sent.route).toBe('/ops/[redacted ABIDE_PRINCIPAL_SECRET]')
    expect(sent.markdown).not.toContain(SECRET)
})

test('a report with no onReport filed is refused, and one an onReport threw on is refused after every other ran — 48.6, 48.8', async () => {
    await using app = await inMemoryApp(sync)
    const send = () =>
        app.fetch(
            new Request('http://app.test/__abide/report', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    summary: 's',
                    description: '',
                    route: '/',
                    traces: [],
                    lines: [],
                }),
            }),
        )
    expect((await send()).status).toBe(501)
    unfile.push(
        onReport(() => {
            throw new Error('the tracker is down')
        }),
    )
    const reports = received()
    expect((await send()).status).toBe(502)
    expect(reports).toHaveLength(1)
})

// 48.8, 48.10 — A `Failed` AN `onReport` THREW IS WHAT THE SENDER READS, its secrets taken out, and any
// other throw reads as the report not delivered. THE REVERT: refuse with the fixed message whatever
// was thrown; both details read `the report was not delivered`.
test('a Failed an onReport threw is what the refusal says, and any other throw is not — 48.8, 48.10', async () => {
    await using app = await inMemoryApp(sync)
    let thrown: unknown
    unfile.push(
        onReport(() => {
            throw thrown
        }),
    )
    const detail = async (): Promise<string> => {
        const answered = await app.fetch(
            new Request('http://app.test/__abide/report', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    summary: 's',
                    description: '',
                    route: '/',
                    traces: [],
                    lines: [],
                }),
            }),
        )
        return `${answered.status} ${((await answered.json()) as { detail: string }).detail}`
    }
    thrown = refuse(503, `the tracker refused key ${SECRET}`)
    const failed = await detail()
    thrown = new Error(`the tracker refused key ${SECRET}`)
    const other = await detail()
    expect({ failed, other }).toEqual({
        failed: '502 the tracker refused key [redacted ABIDE_PRINCIPAL_SECRET]',
        other: '502 the report was not delivered',
    })
})

// THE REVERT: `REPORTING.lines` left unfilled — a draft made on a server holds nothing.
test('a draft made on a server holds its lines and sends in process — 48.3, 48.6', async () => {
    const reports = received()
    await using app = await inMemoryApp(sync)
    const traced = await failedSync(app)
    const draft = await app.run(() => report({ trace: traced }))
    expect((await draft.lines).map((line) => line.message)).toEqual([
        'contact loaded with key [redacted ABIDE_PRINCIPAL_SECRET]',
        'billing refused the key',
    ])
    draft.summary.set('Sync fails')
    expect(draft.markdown.get()).toContain(`- traces: ${traced}`)
    await draft.send()
    expect(reports[0]?.markdown).toBe(draft.markdown.get())
})

// A PAGE SERVED OVER PLAIN HTTP HAS NO `crypto.randomUUID`, and a draft is still minted an id there.
// THE REVERT: mint the id with `crypto.randomUUID()` — this throws `randomUUID is not a function`.
test('a draft is minted an id where crypto.randomUUID is missing — 48.12', () => {
    const randomUUID = crypto.randomUUID
    ;(crypto as { randomUUID?: unknown }).randomUUID = undefined
    try {
        expect(report().id).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    } finally {
        crypto.randomUUID = randomUUID
    }
})

// 36.5 — A ROTATED SECRET IS A LIST, and each of its secrets is taken out on its own. THE REVERT:
// redact `ABIDE_PRINCIPAL_SECRET` as one value — a line holding just one of the two keeps it.
test('each secret of a rotated ABIDE_PRINCIPAL_SECRET is taken out of a draft — 48.10, 36.5', async () => {
    process.env.ABIDE_PRINCIPAL_SECRET = `rotated-in-5678,${SECRET}`
    try {
        await using app = await inMemoryApp(sync)
        const traced = await failedSync(app)
        const draft = await app.run(() => report({ trace: traced }))
        expect((await draft.lines)[0]?.message).toBe(
            'contact loaded with key [redacted ABIDE_PRINCIPAL_SECRET]',
        )
    } finally {
        process.env.ABIDE_PRINCIPAL_SECRET = SECRET
    }
})

// THE REVERT: drop the `#sent` check from `ReportDraft.send` — the second send reaches `onReport`
// again, and the tracker files the one problem three times (3 reports, not 1).
test('a draft is sent once under its id, and sent again after a refusal under the same one — 48.8, 48.12, 48.13', async () => {
    await using app = await inMemoryApp(sync)
    const draft = await app.run(() => report())
    let down = true
    const reports: Report[] = []
    unfile.push(
        onReport((sent) => {
            if (down) throw new Error('the tracker is down')
            reports.push(sent)
        }),
    )
    await expect(draft.send()).rejects.toMatchObject({ status: 502 })
    down = false
    const [first, second] = await Promise.all([draft.send(), draft.send()])
    expect(first).toBe(draft.id)
    expect(second).toBe(draft.id)
    expect(await draft.send()).toBe(draft.id)
    expect(reports.map((sent) => sent.id)).toEqual([draft.id])
})

// THE REVERT: hand `deliver` `textOf(body.id)` — the report with no id reaches `onReport` under ''.
test('a browser’s report keeps the id its draft named, and one naming none is given one — 48.12', async () => {
    const reports = received()
    await using app = await inMemoryApp(sync)
    const send = async (id: unknown): Promise<string> =>
        (
            await app.fetch(
                new Request('http://app.test/__abide/report', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        id,
                        summary: 's',
                        traces: [],
                        lines: [],
                    }),
                }),
            )
        ).json() as Promise<string>
    expect(await send('draft-7f3a')).toBe('draft-7f3a')
    const minted = await send(undefined)
    const refused = await send('not an id\n')
    expect(minted).toMatch(/^[\w-]{1,64}$/)
    expect(refused).not.toBe('not an id\n')
    expect(reports.map((sent) => sent.id)).toEqual([
        'draft-7f3a',
        minted,
        refused,
    ])
})
