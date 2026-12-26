// 38.297, 38.299, 38.300 — `/__abide/snapshot` OVER A SERVED APP, and `abide data` pulling it: the
// app's data folder, to a caller the app's `allowSnapshot` lets have it. Every folder is this test's.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rm } from 'node:fs/promises' // bun exposes no recursive removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { BIN, serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const ROOT = `${tmpdir()}/abide-snapshot-${Bun.randomUUIDv7()}`
const SERVED_DATA = `${ROOT}/served`

// Theo, named by the proxy in front, is the one caller it refuses.
const LAYOUT = `<script server>
import { middleware, allowSnapshot, trustedIdentity } from '@abide/abide/server'

middleware(
    trustedIdentity({
        header: 'x-forwarded-user',
        proxies: ['127.0.0.0/8', '::1'],
        claims: (name) => ({ name }),
    }),
)
allowSnapshot((caller) => caller.name !== 'theo')
</script>

<slot />
`

let app = ''
let base = ''
let stop = (): void => {}

beforeAll(async () => {
    await Bun.write(`${SERVED_DATA}/notes/kept.txt`, 'from the server')
    ;({ app, base, stop } = await serveApp(
        { 'layout.abide': LAYOUT, 'index.abide': '<main>home</main>' },
        {
            ...process.env,
            ABIDE_DATA_DIR: SERVED_DATA,
            ABIDE_PRINCIPAL_SECRET: 'snapshot-secret',
        },
        ['--hostname', '127.0.0.1'],
    ))
})

afterAll(async () => {
    stop()
    removeTemporaryModules()
    await rm(ROOT, { recursive: true, force: true })
})

// THE REVERT: answer the snapshot whatever `allowSnapshot` says; Theo is handed the folder.
test('the snapshot is answered to whom allowSnapshot lets have it, naming its build — 38.297, 38.300', async () => {
    const answer = await Bun.fetch(`${base}/__abide/snapshot`)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('abide-build')).toBe('web')
    const form = await answer.formData()
    expect(await (form.get('notes/kept.txt') as File).text()).toBe(
        'from the server',
    )
    const refused = await Bun.fetch(`${base}/__abide/snapshot`, {
        headers: { 'x-forwarded-user': 'theo' },
    })
    expect(refused.status).toBe(404)
})

// THE REVERT: drop `keepSnapshot` from `data`; the folder still holds what it held before.
test('abide data pull --from replaces the folder with the server’s snapshot, and clear empties it — 38.296, 38.299', async () => {
    const local = `${ROOT}/local`
    await Bun.write(`${local}/before.txt`, 'before')
    const env = { ...process.env, ABIDE_DATA_DIR: local }
    const pulled = await spawned(
        ['bun', BIN, 'data', 'pull', '--from', base, '--root', app, '--web'],
        { env },
    )
    expect(pulled.stderr).toBe('')
    expect(pulled.exitCode).toBe(0)
    expect(await Bun.file(`${local}/notes/kept.txt`).text()).toBe(
        'from the server',
    )
    expect(await Bun.file(`${local}.backup/before.txt`).text()).toBe('before')
    const cleared = await spawned(
        ['bun', BIN, 'data', 'clear', '--root', app, '--web'],
        { env },
    )
    expect(cleared.exitCode).toBe(0)
    expect(await Bun.file(`${local}/notes/kept.txt`).exists()).toBe(false)
})
