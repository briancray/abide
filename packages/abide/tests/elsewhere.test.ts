// 23.39, 16.137-16.139 — AN RPC FILE OF THE OTHER BUILD, imported from a build directory: the native
// build holds a stand-in reaching the web build at `APP_URL`, from its server code and, relayed, from a
// page's call to its own origin; the web build holds one that refuses. The web build is served by the
// CLI and the native build entered in a process of its own, as an author's two builds are.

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
    'src/web/ask.rpc.ts': `import { rpc } from '@abide/abide/server'
import localNote from '#src/macos/notes/localNote.rpc.ts'
export default rpc.POST(() => localNote({}))
`,
    'src/macos/count.abide': `<script>
import countUp from '#src/web/notes/countUp.rpc.ts'
</script>
<p>{countUp({ to: 2 })}</p>`,
    'src/macos/notes/localNote.rpc.ts': `import { rpc } from '@abide/abide/server'
export default rpc.POST(() => 'native only')
`,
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
const relayed = await post('/notes/saveNote', multipartArgs({ name: 'b', file: new File(['seven!!'], 'b.txt') }) as FormData, {})
const refused = await post('/notes/saveNote', JSON.stringify({ name: '' }))
const streamed = await app.fetch(new Request('http://127.0.0.1/notes/countUp?to=3', { headers: { accept: 'application/jsonl' } }))
const report = {
    published: [published.status, await published.json()],
    relayed: [relayed.status, await relayed.json()],
    refused: [refused.status, (await refused.json()).detail],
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
}, 90_000)

afterAll(() => {
    web?.stop()
    removeTemporaryModules()
})

const native = (env: Record<string, string | undefined>) =>
    lastLinePrinted<{
        published: [number, unknown]
        relayed: [number, unknown]
        refused: [number, string]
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
test('the native build reaches an rpc file of src/web at APP_URL, from its server and relayed — 23.39, 16.137', async () => {
    const seen = await native({ APP_URL: web.base })
    expect(seen.published).toEqual([
        200,
        { here: 'macos', there: { name: 'a', ran: 'web', size: 4 } },
    ])
    expect(seen.relayed).toEqual([200, { name: 'b', ran: 'web', size: 7 }])
    expect(seen.refused).toEqual([401, 'log in first'])
    expect(seen.streamed).toEqual([200, [1, 2, 3]])
}, 90_000)

// 16.138 — WITH NO `APP_URL` THERE IS NO WEB BUILD TO REACH, and the call is refused naming it.
// THE REVERT: have the stand-in's send go on to `sendTo('')`; the call reaches no server and is
// answered as one that got no answer, naming nothing.
test('a stand-in of src/web refuses where no APP_URL is set — 16.138', async () => {
    const seen = await native({ APP_URL: '' })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('RULEBOOK 16.138')
}, 90_000)

// 16.140 — UNDER `bun test` A STAND-IN REACHES NO SERVER OFF THIS MACHINE: an `APP_URL` the app
// defaults to its deployed web build is refused rather than called. THE REVERT: drop the test arm
// from `elsewhere`'s send; the call goes out to the unreachable address and fails naming nothing.
test('under bun test a stand-in of src/web refuses an APP_URL off this machine — 16.140', async () => {
    const seen = await native({
        APP_URL: 'https://web.invalid',
        NODE_ENV: 'test',
    })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('RULEBOOK 16.140')
}, 90_000)

// 16.140 — AND UNDER `abide dev` SERVING NO WEB BUILD (`--macos` alone): no web build of its own to
// reach, a dev session refuses the deployed one rather than writing to it. THE REVERT: drop the
// `dev()` arm from `elsewhere`'s session; the call goes out to the unreachable address and is
// answered "Service Unavailable", naming nothing.
test('under abide dev with no web build a stand-in of src/web refuses an APP_URL off this machine — 16.140', async () => {
    const seen = await native({
        APP_URL: 'https://web.invalid',
        ABIDE_DEV: '1',
    })
    expect(seen.refused[0]).toBe(503)
    expect(seen.refused[1]).toContain('under abide dev')
    expect(seen.refused[1]).toContain('RULEBOOK 16.140')
}, 90_000)

// 16.139 — THE WEB BUILD CANNOT REACH THE NATIVE ONE, so its stand-in of a native rpc file refuses at
// each call, naming the clause, and the native body never runs. THE REVERT: drop the `native` arm of
// `refusing`; the call is sent to the app's own `APP_URL`, none, and answered 503 naming 16.138.
test('a stand-in of src/macos in the web build refuses at its call — 16.139', async () => {
    const asked = await fetch(`${web.base}/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
    })
    expect(asked.status).toBe(501)
    expect((await asked.json()).detail).toContain('RULEBOOK 16.139')
}, 90_000)
