// 23.39, 16.137-16.139 — AN RPC FILE OF THE WEB BUILD, imported from the native tree or the shared one:
// the native build holds a stand-in reaching the web build at `ABIDE_URL`, from its server code and,
// relayed, from a page's call to its own origin; the web build holds the file itself. The web build is
// served by the CLI and the native build entered in a process of its own, as an author's two builds are.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { buildApp, lastLinePrinted, startApp } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const MULTIPART = Bun.fileURLToPath(
    new URL('../src/shared/multipartArgs.ts', import.meta.url),
)

// `build()` in each body says which build ran it: the web build's answers are only ever `web`.
const FILES = {
    'package.json': JSON.stringify({
        name: 'fixture',
        type: 'module',
        imports: { '#src/*': './src/*' },
    }),
    'src/index.abide': '<p>shared</p>',
    'src/web/notes/saveNote.rpc.ts': `import { build } from '@abide/abide'
import { refuse, rpc } from '@abide/abide/server'
export default rpc.POST(async ({ name, file }: { name: string; file?: File }) =>
    name === '' ? refuse(401, 'log in first') : { name, ran: build(), size: file === undefined ? null : (await file.text()).length },
)
`,
    'src/web/notes/countUp.rpc.ts': `import { rpc } from '@abide/abide/server'
export default rpc(async function* ({ to }: { to: number }) {
    for (let at = 1; at <= to; at += 1) yield at
})
`,
    'src/web/notes/events.rpc.ts': `import { ledger } from '@abide/abide'
import { rpc } from '@abide/abide/server'
export default rpc(ledger<string>())
`,
    'src/macos/notes/record.rpc.ts': `import { rpc } from '@abide/abide/server'
import events from '#src/web/notes/events.rpc.ts'
export default rpc.POST(async ({ entry }: { entry: string }) => [
    await events.append(entry, { key: entry }),
    await events.append(entry, { key: entry }),
    await events.append(4 as never).then(() => 'kept', (refusal) => (refusal as { status: number }).status),
])
`,
    'src/notes/share.rpc.ts': `import { build } from '@abide/abide'
import { rpc } from '@abide/abide/server'
import saveNote from '#src/web/notes/saveNote.rpc.ts'
export default rpc.POST(async ({ name }: { name: string }) => ({ here: build(), there: await saveNote({ name }) }))
`,
    'src/macos/count.abide': `<script>
import countUp from '#src/web/notes/countUp.rpc.ts'
</script>
<p>{countUp({ to: 2 })}</p>`,
    'src/macos/notes/publish.rpc.ts': `import { build } from '@abide/abide'
import { rpc } from '@abide/abide/server'
import saveNote from '#src/web/notes/saveNote.rpc.ts'
export default rpc.POST(async ({ name }: { name: string }) => ({
    here: build(),
    there: await saveNote({ name, file: new File(['four'], 'note.txt') }),
}))
`,
    'host.ts': `import { createApp } from '@abide/abide/server'
import { multipartArgs } from ${JSON.stringify(MULTIPART)}

const app = await createApp({ build: 'macos' })
const post = (path: string, body: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    app.fetch(new Request('http://127.0.0.1' + path, { method: 'POST', body, headers }))
const published = await post('/notes/publish', JSON.stringify({ name: 'a' }))
const shared = await post('/notes/share', JSON.stringify({ name: 'c' }))
const relayed = await post('/notes/saveNote', multipartArgs({ name: 'b', file: new File(['seven!!'], 'b.txt') }) as FormData, {})
const refused = await post('/notes/saveNote', JSON.stringify({ name: '' }))
const streamed = await app.fetch(new Request('http://127.0.0.1/notes/countUp?to=3', { headers: { accept: 'application/jsonl' } }))
const report = {
    published: [published.status, await published.json()],
    shared: [shared.status, await shared.json()],
    relayed: [relayed.status, await relayed.json()],
    refused: [refused.status, (await refused.json()).detail],
    recorded: await (await post('/notes/record', JSON.stringify({ entry: 'a' }))).json(),
    appended: [
        await (await post('/notes/events', JSON.stringify({ given: ['b'] }), { 'content-type': 'application/json', 'idempotency-key': 'q' })).json(),
        await (await post('/notes/events', JSON.stringify({ given: ['b'] }), { 'content-type': 'application/json', 'idempotency-key': 'q' })).json(),
    ],
    streamed: [streamed.status, (await streamed.text()).trim().split('\\n').map((line) => JSON.parse(line))],
}
await app.stop()
console.log(JSON.stringify(report))
`,
}

let app: string
let web: { base: string; stop: () => void }

beforeAll(async () => {
    app = temporaryModule(FILES)
    const built = await buildApp(`${app}/src`)
    if (built.exitCode !== 0)
        throw new Error(`abide build --web failed: ${built.stderr}`)
    web = await startApp(`${app}/src`, process.env, undefined, ['--web'])
})

afterAll(() => {
    web?.stop()
    removeTemporaryModules()
})

const native = (env: Record<string, string | undefined>) =>
    lastLinePrinted<{
        published: [number, unknown]
        shared: [number, unknown]
        relayed: [number, unknown]
        refused: [number, string]
        recorded: unknown
        appended: unknown
        streamed: [number, unknown]
    }>(['bun', `${app}/host.ts`], {
        cwd: app,
        env: { ...process.env, NODE_ENV: 'production', ...env },
    })

// 16.137 — THE NATIVE BUILD REACHES THE WEB BUILD'S HANDLER: its server code through the stand-in,
// an upload among its args, and a call to its own origin relayed — a refusal, a streamed answer and
// an upload passed through as the web build answered them. Every body that answered says `web`. A page
// importing one is what has its address relayed.
//
// THE REVERT: have `elsewhere` load the file's own text in `abideModules` (drop the `face.elsewhere`
// branch); the native build runs the body itself, and `published.there.ran` and `relayed` say `native`.
// THE REVERT: drop the relayed mounts from `emitApp`; the native build is refused, the page's import
// of `countUp` reaching a file no address directory holds (16.29).
test('the native build reaches an rpc file of src/web at ABIDE_URL, from its server and relayed — 23.39, 16.137', async () => {
    const seen = await native({ ABIDE_URL: web.base })
    expect(seen.published).toEqual([
        200,
        { here: 'macos', there: { name: 'a', ran: 'web', size: 4 } },
    ])
    expect(seen.relayed).toEqual([200, { name: 'b', ran: 'web', size: 7 }])
    expect(seen.refused).toEqual([401, 'log in first'])
    expect(seen.streamed).toEqual([200, [1, 2, 3]])
})

// 16.137, 16.117 — AND EACH WRITE OF A SOURCE'S FACE, called on the native build's server and relayed
// from its page, an append's key with it. THE REVERT: hand `remoteCopy` no members; the native build
// refuses to boot, `events.rpc.ts` answering no POST.
test("a stand-in of src/web writes by a source's members — 16.137, 46.23", async () => {
    const seen = await native({ ABIDE_URL: web.base })
    expect(seen.recorded).toEqual([1, 1, 422])
    expect(seen.appended).toEqual([2, 2])
})

// 16.138 — WITH NO `ABIDE_URL` THERE IS NO WEB BUILD TO REACH, and the call is refused naming it.
// THE REVERT: have the stand-in's send go on to `sendTo('')`; the call reaches no server and is
// answered as one that got no answer, naming nothing.
test('a stand-in of src/web refuses where no ABIDE_URL is set — 16.138', async () => {
    const seen = await native({ ABIDE_URL: '' })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('RULEBOOK 16.138')
})

// 16.139 — UNDER `bun test` A STAND-IN REACHES NO SERVER OFF THIS MACHINE: an `ABIDE_URL` the app
// defaults to its deployed web build is refused rather than called. THE REVERT: drop the test arm
// from `elsewhere`'s send; the call goes out to the unreachable address and fails naming nothing.
test('under bun test a stand-in of src/web refuses an ABIDE_URL off this machine — 16.139', async () => {
    const seen = await native({
        ABIDE_URL: 'https://web.invalid',
        NODE_ENV: 'test',
    })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('RULEBOOK 16.139')
})

// 16.139 — AND UNDER `abide dev` SERVING NO WEB BUILD (`--macos` alone): no web build of its own to
// reach, a dev session refuses the deployed one rather than writing to it. THE REVERT: drop the
// `isDev()` arm from `elsewhere`'s session; the call goes out to the unreachable address and is
// answered "Service Unavailable", naming nothing.
test('under abide dev with no web build a stand-in of src/web refuses an ABIDE_URL off this machine — 16.139', async () => {
    const seen = await native({
        ABIDE_URL: 'https://web.invalid',
        ABIDE_DEV: '1',
    })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('under abide dev')
    expect(seen.refused[1]).toContain('RULEBOOK 16.139')
})

// 23.39 — A SHARED FILE'S IMPORT OF A WEB RPC FILE IS THE FILE ITSELF IN THE WEB BUILD, and a stand-in
// in the native one: both answer `web` for the body that ran, and each says which build it is.
// THE REVERT: drop the `isRpcFile` arm of `refuseCrossBuildImports`; neither build is made, the
// shared file's import refused naming 23.38.
test('a shared rpc file reaches a web rpc file in both builds — 23.39', async () => {
    const seen = await native({ ABIDE_URL: web.base })
    expect(seen.shared).toEqual([
        200,
        { here: 'macos', there: { name: 'c', ran: 'web', size: null } },
    ])
    const asked = await fetch(`${web.base}/notes/share`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'd' }),
    })
    expect(await asked.json()).toEqual({
        here: 'web',
        there: { name: 'd', ran: 'web', size: null },
    })
})
