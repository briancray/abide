// 44.108-44.116 — `provider.claudeCode.connect` over a served app, through a real `abide-bridge` paired
// with it: the calls of one connection on one server (`fixtures/assistant/fakeMcpServer.ts`), and what
// ends it.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { mkdir, readdir, rm } from 'node:fs/promises' // bun has no directory listing or recursive remove of its own

import { spawned } from '@abide/harness/gate'

import { rpcFiles, serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const FIXTURES = Bun.fileURLToPath(
    new URL('./fixtures/assistant/', import.meta.url),
)
const FAKE_MCP = `${FIXTURES}fakeMcpServer.ts`
const BRIDGE = Bun.fileURLToPath(new URL('../../bridge/', import.meta.url))
// A scripted Claude Code that records each run to `RECORD`: a call runs none.
const FAKE_CLAUDE = `${FIXTURES}fakeClaudeCode.ts`
const RECORD = `${Bun.env.TMPDIR ?? '/tmp'}/abide-bridge-connect-${process.pid}.json`
const SCRATCH: string[] = []

const HANDLERS = `import { provider, rpc } from '@abide/abide/server'

const HIDDEN = { clients: { mcp: false } }

export const command = rpc(() => (async (o) => { for await (const status of provider.claudeCode.bridge(o)) return status })(), HIDDEN)

const open = new Map<string, ReturnType<typeof provider.claudeCode.connect>>()

export const call = rpc.POST(({ on, server, tool, input }: { on: string; server: string; tool: string; input: unknown }) => {
    const held = open.get(on) ?? provider.claudeCode.connect(server)
    open.set(on, held)
    return held.callTool(tool, input)
}, { ...HIDDEN })

export const dispose = rpc.POST(async ({ on }: { on: string }) => {
    await open.get(on)?.[Symbol.asyncDispose]()
    return 'done'
}, { ...HIDDEN })
`

let app = ''
let base = ''
let stop = (): void => {}
const bridges: Bun.Subprocess[] = []
let environment: Record<string, string | undefined> = process.env

beforeAll(async () => {
    environment = {
        ...process.env,
        ABIDE_PRINCIPAL_SECRET: 'bridge-connect-test-secret',
        FAKE_RECORD: RECORD,
    }
    ;({ app, base, stop } = await serveApp(
        {
            'index.abide': '<main>home</main>',
            ...rpcFiles('', HANDLERS),
        },
        environment,
    ))
}, 30_000)

afterEach(() => {
    for (const running of bridges.splice(0)) running.kill()
})

afterAll(async () => {
    for (const directory of SCRATCH)
        await rm(directory, { recursive: true, force: true })
    stop()
    removeTemporaryModules()
})

function asPage(caller: string): Record<string, string> {
    return { cookie: `abide-caller=${caller}` }
}

async function pairingCode(caller: string): Promise<string> {
    const answer = await Bun.fetch(`${base}/command`, {
        headers: asPage(caller),
    })
    const { command } = (await answer.json()) as { command: string }
    return command.split(' ').at(-1) as string
}

/** A bridge paired with `caller`, run with `claudeArgs` after its `--`, once it has said it connected. */
async function pairBridge(
    caller: string,
    claudeArgs: string[],
): Promise<Bun.Subprocess> {
    const running = Bun.spawn(
        [
            'bun',
            `${BRIDGE}bin/abideBridge.ts`,
            base,
            await pairingCode(caller),
            '--claude',
            FAKE_CLAUDE,
            '--',
            ...claudeArgs,
        ],
        { stderr: 'pipe', env: environment },
    )
    bridges.push(running)
    const reader = (running.stderr as ReadableStream<Uint8Array>).getReader()
    const said = new TextDecoder().decode((await reader.read()).value)
    reader.releaseLock()
    if (!said.startsWith('Connected'))
        throw new Error(`the bridge did not connect: ${said}`)
    return running
}

/**
 * A directory the visitor's servers record their starts in, and an `--mcp-config` beside it holding
 * `calendar` — the fake server over stdio — and whatever `others` adds.
 */
async function visitorServers(
    others: Record<string, unknown> = {},
): Promise<{ directory: string; config: string }> {
    const directory = `${Bun.env.TMPDIR ?? '/tmp'}/abide-bridge-connect-${process.pid}-${crypto.randomUUID()}`
    await mkdir(`${directory}/started`, { recursive: true })
    SCRATCH.push(directory)
    const config = `${directory}/servers.json`
    await Bun.write(
        config,
        JSON.stringify({
            mcpServers: {
                calendar: {
                    command: 'bun',
                    args: [FAKE_MCP],
                    env: { FAKE_MCP_DIR: `${directory}/started` },
                },
                ...others,
            },
        }),
    )
    return { directory, config }
}

function call(
    caller: string,
    on: string,
    input: unknown,
    {
        signal,
        server = 'calendar',
    }: { signal?: AbortSignal; server?: string } = {},
): Promise<Response> {
    return Bun.fetch(`${base}/call`, {
        method: 'POST',
        headers: { ...asPage(caller), 'content-type': 'application/json' },
        body: JSON.stringify({ on, server, tool: 'meetings', input }),
        signal: signal ?? null,
    })
}

async function dispose(caller: string, on: string): Promise<void> {
    const answer = await Bun.fetch(`${base}/dispose`, {
        method: 'POST',
        headers: { ...asPage(caller), 'content-type': 'application/json' },
        body: JSON.stringify({ on }),
    })
    await answer.text()
}

/** What the fake `meetings` tool answered. */
async function meetings(
    answering: Response | Promise<Response>,
): Promise<{ pid: number; cwd: string; input: unknown }> {
    const answer = await answering
    const text = await answer.text()
    if (answer.status !== 200) throw new Error(`${answer.status}: ${text}`)
    return JSON.parse(JSON.parse(text).content[0].text)
}

async function statusOf(answering: Promise<Response>): Promise<number> {
    const answer = await answering
    await answer.text()
    return answer.status
}

/** Whether `holds` came to, within 5 seconds. */
async function becomes(
    holds: () => boolean | Promise<boolean>,
): Promise<boolean> {
    for (let tries = 0; tries < 100; tries++) {
        if (await holds()) return true
        await Bun.sleep(50)
    }
    return false
}

function gone(pid: number): boolean {
    try {
        process.kill(pid, 0)
        return false
    } catch {
        return true
    }
}

const isThere = (directory: string): Promise<boolean> =>
    readdir(directory).then(
        () => true,
        () => false,
    )

/** A visitor's servers, and a bridge paired with `caller` given every one `others` adds. */
async function paired(
    caller: string,
    others: Record<string, unknown> = {},
): Promise<{
    directory: string
    config: string
    running: Bun.Subprocess
    started: () => Promise<string[]>
}> {
    const { directory, config } = await visitorServers(others)
    const tools = ['calendar', ...Object.keys(others)].map((s) => `mcp__${s}`)
    const running = await pairBridge(caller, [
        '--mcp-config',
        config,
        '--tools',
        tools.join(','),
    ])
    return {
        directory,
        config,
        running,
        started: () => readdir(`${directory}/started`),
    }
}

// THE REVERT: in `connections.call`, drop `open.set`, and the second call's pid is another's.
test('every call is made on the server the first started — 44.108', async () => {
    const { started } = await paired('kept')
    const first = await meetings(call('kept', 'kept', { day: 'monday' }))
    const second = await meetings(call('kept', 'kept', { day: 'tuesday' }))
    expect(second.input).toEqual({ day: 'tuesday' })
    expect(second.pid).toBe(first.pid)
    // Another connection to the same server shares nothing with it.
    const other = await meetings(call('kept', 'kept-other', {}))
    expect(other.pid).not.toBe(first.pid)
    expect((await started()).length).toBe(2)
}, 30_000)

// THE REVERT: drop `disconnect` from the dispose, and the server's pid still answers a signal 0.
test('disposing a connection ends its server, and no other — 44.108', async () => {
    await paired('disposed')
    const held = await meetings(call('disposed', 'disposed', {}))
    const other = await meetings(call('disposed', 'disposed-other', {}))
    await dispose('disposed', 'disposed')
    expect(await becomes(() => gone(held.pid))).toBe(true)
    expect(await isThere(held.cwd)).toBe(false)
    expect(gone(other.pid)).toBe(false)
    expect(await statusOf(call('disposed', 'disposed', {}))).toBe(499)
}, 30_000)

// THE REVERT: drop `kept.endAll()` from `cancelAll`, and the server outlives its bridge's signal; make
// the directory's removal awaited, and the directory does.
test('a bridge stopped by a signal ends what it keeps open — 44.30', async () => {
    const { running } = await paired('stopped')
    const held = await meetings(call('stopped', 'stopped', {}))
    running.kill('SIGTERM')
    await running.exited
    expect(await becomes(() => gone(held.pid))).toBe(true)
    expect(await isThere(held.cwd)).toBe(false)
}, 30_000)

// THE REVERT: drop the `connection.bridge === bridge` check, and the second browser's bridge answers.
test('a connection is refused on any bridge but its first — 44.109', async () => {
    await paired('first')
    await paired('second')
    await meetings(call('first', 'bound', {}))
    expect(await statusOf(call('second', 'bound', {}))).toBe(409)
    await meetings(call('first', 'bound', {}))
}, 30_000)

// A call that never answers holds up no other, and ends alone when its caller hangs up. THE REVERT:
// drop the `notifications/cancelled`, and no server is told.
test('calls on a connection neither wait on nor end each other — 44.110', async () => {
    const { started } = await paired('beside')
    const { pid } = await meetings(call('beside', 'beside', {}))
    const hangUp = new AbortController()
    const hung = call(
        'beside',
        'beside',
        { hang: true },
        { signal: hangUp.signal },
    ).catch(() => undefined)
    await Bun.sleep(200)
    expect((await meetings(call('beside', 'beside', {}))).pid).toBe(pid)
    hangUp.abort()
    await hung
    expect(
        await becomes(async () =>
            (await started()).includes(`${pid}.cancelled`),
        ),
    ).toBe(true)
    expect((await meetings(call('beside', 'beside', {}))).pid).toBe(pid)
}, 30_000)

// THE REVERT: have `connections.call` open again where its server is lost, and the third call is
// answered by a second server.
test('a connection whose server exited is refused, and starts no other — 44.114', async () => {
    const { started } = await paired('lost')
    await meetings(call('lost', 'lost', {}))
    expect(await statusOf(call('lost', 'lost', { die: true }))).toBe(502)
    expect(await statusOf(call('lost', 'lost', {}))).toBe(502)
    expect((await started()).length).toBe(1)
    expect(await Bun.file(RECORD).exists()).toBe(false)
}, 30_000)

// THE REVERT: drop the configuration's comparison, and the second call is answered as the first was.
test('a connection whose server is configured otherwise is lost — 44.114', async () => {
    const { config } = await paired('changed')
    const held = await meetings(call('changed', 'changed', {}))
    const written = await Bun.file(config).json()
    written.mcpServers.calendar.env.ADDED = '1'
    await Bun.write(config, JSON.stringify(written))
    expect(await statusOf(call('changed', 'changed', {}))).toBe(502)
    expect(await becomes(() => gone(held.pid))).toBe(true)
}, 30_000)

// THE REVERT: let `runCall` answer `undefined` for a connection, and no 502 is answered.
test('a connection that cannot be opened is made by no turn — 44.115', async () => {
    await paired('broken', { broken: { command: '/nonexistent/server' } })
    expect(
        await statusOf(call('broken', 'broken', {}, { server: 'broken' })),
    ).toBe(502)
    expect(
        await statusOf(call('broken', 'ungranted', {}, { server: 'mail' })),
    ).toBe(403)
    expect(await Bun.file(RECORD).exists()).toBe(false)
}, 30_000)

// The helper runs as the connection opens and once more for calls refused together; a helper whose
// headers are refused again is not run a third time. THE REVERT: drop the 401 branch of `post`, and
// the calls after the token expires are refused 502; drop `sent === used`, and it runs 3 times.
test('a headersHelper runs once as a connection opens, and again on a 401 — 44.111', async () => {
    let wanted = '1'
    let initialized = 0
    let refused = 0
    let release = (): void => {}
    const bothRefused = new Promise<void>((resolve) => {
        release = resolve
    })
    const server = Bun.serve({
        port: 0,
        async fetch(request) {
            const message =
                request.method === 'POST'
                    ? ((await request.json()) as {
                          id?: number
                          method: string
                      })
                    : undefined
            if (request.headers.get('x-token') !== wanted) {
                // Answered together, so both were sent with the same headers.
                if (++refused === 2) release()
                if (refused <= 2) await bothRefused
                return new Response(null, { status: 401 })
            }
            if (message?.id === undefined)
                return new Response(null, { status: 202 })
            if (message.method === 'initialize') initialized++
            return Response.json({
                jsonrpc: '2.0',
                id: message.id,
                result: { content: [{ type: 'text', text: '{}' }] },
            })
        },
    })
    try {
        const { directory } = await visitorServers()
        const count = `${directory}/runs`
        const runs = async (): Promise<number> =>
            (await Bun.file(count).text()).length
        await paired('helped', {
            helped: {
                type: 'http',
                url: `http://127.0.0.1:${server.port}/mcp`,
                headersHelper: `printf x >> '${count}'; printf '{"x-token":"%s"}' "$(wc -c < '${count}' | tr -d ' ')"`,
            },
        })
        const one = (): Promise<number> =>
            statusOf(call('helped', 'helped', {}, { server: 'helped' }))
        expect([await one(), await one()]).toEqual([200, 200])
        expect(await runs()).toBe(1)
        wanted = '2'
        expect(await Promise.all([one(), one()])).toEqual([200, 200])
        expect(await runs()).toBe(2)
        wanted = 'never'
        expect(await one()).toBe(502)
        expect(await runs()).toBe(3)
        expect(initialized).toBe(1)
    } finally {
        server.stop(true)
    }
}, 30_000)

// THE REVERT: drop the `lost` a session's 404 sets, and the third call is answered 200.
test('a connection whose http session is over is refused — 44.114', async () => {
    let calls = 0
    let ended = 0
    const server = Bun.serve({
        port: 0,
        async fetch(request) {
            if (request.method === 'DELETE') {
                ended++
                return new Response(null)
            }
            const message = (await request.json()) as {
                id?: number
                method: string
            }
            if (message.id === undefined)
                return new Response(null, { status: 202 })
            if (message.method === 'tools/call' && ++calls === 2)
                return new Response('session over', { status: 404 })
            return Response.json(
                {
                    jsonrpc: '2.0',
                    id: message.id,
                    result: { content: [{ type: 'text', text: '{}' }] },
                },
                { headers: { 'mcp-session-id': 'one' } },
            )
        },
    })
    try {
        await paired('over', {
            board: { type: 'http', url: `http://127.0.0.1:${server.port}/` },
        })
        const on = (id: string): Promise<number> =>
            statusOf(call('over', id, {}, { server: 'board' }))
        expect([await on('over'), await on('over'), await on('over')]).toEqual([
            200, 502, 502,
        ])
        expect(calls).toBe(2)
        // 44.108 — one disposed tells the server its session is over.
        expect(await on('again')).toBe(200)
        await dispose('over', 'again')
        expect(await becomes(() => ended === 1)).toBe(true)
    } finally {
        server.stop(true)
    }
}, 30_000)

// THE REVERT: drop the `connects` check from `bind`, and the old bridge is sent a call it would never
// keep, and this waits on it.
test('a bridge that never said it keeps a connection is refused 409 — 44.112', async () => {
    const stream = await Bun.fetch(
        `${base}/__abide/bridge?code=${await pairingCode('older')}&calls=1`,
        { headers: { accept: 'text/event-stream' } },
    )
    expect(await statusOf(call('older', 'older', {}))).toBe(409)
    await stream.body?.cancel()
}, 30_000)

// OUTSIDE A REQUEST, in the native app: a connection at the module's top is called from no request,
// and `callTool` with it; its server ends as the process does. THE REVERT: call `asker()` without
// `asAsker`'s scope, and both throw outside a request; drop `cancelAll` from `core.stop`, and the
// server outlives the app.
test('a connection outside a request calls as the native app’s window — 44.113, 44.116', async () => {
    const SERVER = Bun.fileURLToPath(new URL('../src/server', import.meta.url))
    const { directory, config } = await visitorServers()
    await Bun.write(`${directory}/.claude.json`, await Bun.file(config).text())
    await Bun.write(`${directory}/bin/claude`, '#!/bin/sh\nexit 1\n')
    await spawned(['chmod', '+x', `${directory}/bin/claude`])
    await Bun.write(
        `${directory}/unasked.ts`,
        `import { servedBuild } from '${SERVER}/appBuild.ts'
import { bootApp } from '${SERVER}/createApp.ts'
import { serveLocally } from '${SERVER}/bridgeRelay.ts'
import { provider } from '${SERVER}/provider.ts'

const calendar = provider.claudeCode.connect('calendar')
const refused = await calendar.callTool('meetings', {}).then(() => 'called', (thrown: Error) => thrown.message)
process.env.PATH = '${directory}/bin:' + process.env.PATH
const served = await servedBuild('${app}', '${app}/.abide', undefined)
await bootApp(served.origin, served.load)
await serveLocally('window-secret')
const read = (answer: { content: unknown[] }) => JSON.parse((answer.content[0] as { text: string }).text)
const first = read(await calendar.callTool('meetings', {}))
const second = read(await calendar.callTool('meetings', {}))
const alone = read(await provider.claudeCode.callTool('mcp__calendar__meetings', {}))
const hung = await calendar.callTool('meetings', { hang: true }, { signal: AbortSignal.timeout(100) }).then(() => 0, (thrown: { status?: number }) => thrown.status)
console.log('\\n' + JSON.stringify({ refused, first, second, alone, hung }))
process.exit(0)
`,
    )
    const ran = await spawned(['bun', `${directory}/unasked.ts`], {
        cwd: app,
        env: { ...environment, CLAUDE_CONFIG_DIR: directory },
    })
    if (ran.exitCode !== 0) throw new Error(ran.stderr.toString())
    const said = ran.stdout.toString().trim().split('\n').at(-1) as string
    const { refused, first, second, alone, hung } = JSON.parse(said)
    expect(refused).toContain('44.113')
    expect(second.pid).toBe(first.pid)
    expect(alone.pid).not.toBe(first.pid)
    expect(hung).toBe(499)
    expect(await becomes(() => gone(first.pid))).toBe(true)
    expect(await isThere(first.cwd)).toBe(false)
}, 30_000)
