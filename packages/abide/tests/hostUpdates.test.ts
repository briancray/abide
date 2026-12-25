// 38.363-38.369 — A HEADLESS HOST UPDATING ITSELF, end to end: executables `abide build --publish` made and
// sent, a web build keeping them, and a host on the first of them that changes places with the next. The
// host is the headless Mac build or the Linux one, whichever this machine runs.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import {
    newUpdateKey,
    publicKeyOf,
    signedFeed,
    verifiedFeed,
} from '#server/updateFeed.ts'

import { BIN, serveApp } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const MADE = process.platform === 'darwin' ? 'macos' : 'linux'
const BUILD_FLAGS = MADE === 'macos' ? ['--macos', '--headless'] : ['--linux']
const TARGET = `${process.platform}-${process.arch}`
const PRIVATE_KEY = await newUpdateKey()
const work = `${tmpdir()}/abide-host-updates-${crypto.randomUUID()}`
const installed = `${work}/host/ledger`

const LAYOUT = `<script server>
import { onRelease } from '@abide/abide/server'
onRelease(() => true)
</script>

<slot />
`
// Theo is the one caller `onUpdate` refuses. 1.2.0 is a build that stops as it boots.
const files = (version: string) => ({
    'package.json': JSON.stringify({
        name: 'ledger',
        version,
        type: 'module',
        imports: { '#src/*': './src/*' },
    }),
    'src/layout.abide': `<script server>
import { onStart, onUpdate, request } from '@abide/abide/server'
onUpdate(() => request().headers.get('x-name') !== 'theo')
onStart(async (start) => {
    if (${JSON.stringify(version)} === '1.2.0') process.exit(3)
    await start()
})
</script>

<slot />
`,
    'src/index.abide': `<p>ledger ${version}</p>`,
    [`src/${MADE}/only.abide`]: '<p>here</p>',
})

let web: { base: string; stop: () => void }
let host: Bun.Subprocess | undefined
let base = ''

async function published(version: string): Promise<void> {
    const app = temporaryModule(files(version))
    const { exitCode, stdout, stderr } = await spawned(
        [
            process.execPath,
            BIN,
            'build',
            ...BUILD_FLAGS,
            '--publish',
            '--root',
            `${app}/src`,
            '--out',
            `${work}/${version}`,
        ],
        {
            cwd: app,
            env: {
                ...process.env,
                ABIDE_URL: web.base,
                ABIDE_UPDATE_KEY: PRIVATE_KEY,
            },
        },
    )
    if (exitCode !== 0) throw new Error(`${stdout}\n${stderr}`)
}

function started(): void {
    const port = new URL(base).port
    host = Bun.spawn([installed, 'start', '--port', port], {
        env: {
            ...process.env,
            ABIDE_URL: web.base,
            ABIDE_DATA_DIR: `${work}/data`,
        },
        stdout: 'ignore',
        stderr: 'ignore',
    })
}

type Account = {
    staged: { version: string } | null
    refused: string | null
}

/** The host's account once `ready` says so of it. */
async function account(ready: (told: Account) => boolean): Promise<Account> {
    const until = Date.now() + HANG_MILLISECONDS
    for (;;) {
        const told = await fetch(`${base}/__abide/update`)
            .then((answer) => (answer.ok ? answer.json() : undefined))
            .catch(() => undefined)
        if (told !== undefined && ready(told as Account)) return told as Account
        if (Date.now() > until)
            throw new Error(`the host last answered ${JSON.stringify(told)}`)
        await Bun.sleep(50)
    }
}

async function page(): Promise<string | undefined> {
    const until = Date.now() + HANG_MILLISECONDS
    while (Date.now() < until) {
        const text = await fetch(base)
            .then((answer) => answer.text())
            .catch(() => '')
        const shown = /ledger ([\d.]+)/.exec(text)?.[1]
        if (shown !== undefined) return shown
        await Bun.sleep(50)
    }
    return undefined
}

const install = (name = 'mira') =>
    fetch(`${base}/__abide/update/install`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-name': name },
        body: '{}',
    })

beforeAll(async () => {
    web = await serveApp(
        { 'layout.abide': LAYOUT, 'index.abide': '<main>home</main>' },
        {
            ...process.env,
            ABIDE_DATA_DIR: `${work}/releases`,
            ABIDE_UPDATE_PUBLIC_KEY: await publicKeyOf(PRIVATE_KEY),
        },
        ['--hostname', '127.0.0.1'],
    )
    await published('1.0.0')
    await mkdir(`${work}/host`, { recursive: true })
    await Bun.write(installed, Bun.file(`${work}/1.0.0/${MADE}/ledger`))
    await spawned(['chmod', '755', installed])
    const free = Bun.serve({ port: 0, fetch: () => new Response() })
    base = `http://127.0.0.1:${free.port}`
    await free.stop(true)
    started()
})

afterAll(async () => {
    host?.kill(9)
    web?.stop()
    removeTemporaryModules()
    await rm(work, { recursive: true, force: true })
})

// THE REVERTS: `verifiedFeed` answering `feed` for any target, and `target` dropped from `signedText`; the
// other target's feed verifies, and so does one renamed for this one.
test('a feed is taken for the target it was signed for alone — 38.364', async () => {
    const publicKey = await publicKeyOf(PRIVATE_KEY)
    const feed = await signedFeed(
        {
            version: '1.0.0',
            file: 'ledger-1.0.0.zst',
            sha256: '',
            required: false,
            notes: null,
            target: 'linux-x64',
        },
        PRIVATE_KEY,
    )
    const read = async (given: unknown, target?: string) => {
        const told = await verifiedFeed(given, publicKey, target)
        return typeof told === 'string' ? told : 'taken'
    }
    expect(await read(feed, 'linux-x64')).toBe('taken')
    expect(await read(feed, 'linux-x64-baseline')).toContain('is for linux-x64')
    expect(await read(feed)).toContain('is for linux-x64')
    expect(
        await read({ ...feed, target: 'linux-arm64' }, 'linux-arm64'),
    ).toContain('not signed by the key')
})

// THE REVERT: `keptFeed()` read with no target; the feed at the target's address is a 404.
test('a release is kept and answered under the target it was built for — 38.363, 38.364', async () => {
    const at = (path: string) => fetch(`${web.base}/__abide/releases${path}`)
    const feed = await (await at(`/${TARGET}/latest.json`)).json()
    expect(`${feed.version} for ${feed.target}`).toBe(`1.0.0 for ${TARGET}`)
    expect((await at(`/${TARGET}/${feed.file}`)).status).toBe(200)
    expect((await at('/latest.json')).status).toBe(404)
    expect((await at('/linux-riscv/latest.json')).status).toBe(404)
    expect((await at(`/..%2f${TARGET}/latest.json`)).status).toBe(404)
    expect((await fetch(`${web.base}/__abide/install`)).status).toBe(404)
    const health = await (await fetch(`${web.base}/__abide/health`)).json()
    expect(health.releases).toBe(true)
})

// THE REVERTS: `becomeReplaced` answering without `execv` ends the process, so the pid is not answered
// for; `allowedBy(HOOKS.update)` dropped answers Theo 200.
test('a host stages a newer release and becomes it, in the same process, for a caller onUpdate lets — 38.365, 38.366, 38.367, 38.369', async () => {
    expect((await account(() => true)).staged).toBeNull()
    await published('1.1.0')
    // The next read is an hour away: a host started now reads as it starts.
    host?.kill('SIGTERM')
    await host?.exited
    started()
    const told = await account(({ staged }) => staged !== null)
    expect(told.staged?.version).toBe('1.1.0')
    expect(await page()).toBe('1.0.0')
    expect((await install('theo')).status).toBe(404)
    const { pid } = host as Bun.Subprocess
    expect((await install()).status).toBe(200)
    await account(({ staged }) => staged === null)
    expect(await page()).toBe('1.1.0')
    expect(host?.exitCode).toBeNull()
    process.kill(pid, 0)
    expect(await Bun.file(`${installed}.replaced`).exists()).toBe(false)
})

// THE REVERT: drop `putBack()` from `replacedExecutable.ts`; the host started again is 1.2.0 again, and
// exits 3 again.
test('a version that stops before it serves is put back at the next start, and not staged again — 38.368', async () => {
    await published('1.2.0')
    host?.kill('SIGTERM')
    await host?.exited
    started()
    await account(({ staged }) => staged?.version === '1.2.0')
    await install()
    expect(await host?.exited).toBe(3)
    started()
    const told = await account(({ refused }) => refused !== null)
    expect(told.refused).toContain('1.2.0 stopped before it served')
    expect(told.staged).toBeNull()
    expect(await page()).toBe('1.1.0')
})
