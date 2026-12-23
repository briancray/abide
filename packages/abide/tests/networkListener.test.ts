// 38.340-38.344, 42.26, 42.27, 44.127 — THE NATIVE APP ON THE NETWORK: a listener of its own beside
// the window's, https from the files `APP_TLS_CERT` and `APP_TLS_KEY` name, and its guard. The guard is
// checked here in process; anything that binds a socket is a script spawned, for `serve.test.ts`'s
// reason — the DOM preload's `Response` is one `Bun.serve` refuses.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rm } from 'node:fs/promises' // bun exposes no directory removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { config } from '#server/config.ts'
import { launcherOf } from '#server/launcherOptions.ts'
import { networkGuard } from '#server/networkGuard.ts'

import { appFixture, buildApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const SOURCE = Bun.fileURLToPath(new URL('../src/server', import.meta.url))

let app = ''
let certificates = ''

beforeAll(async () => {
    app = appFixture({ 'index.abide': '<main>home</main>' })
    certificates = `${tmpdir()}/abide-tls-${crypto.randomUUID()}`
    await Bun.write(`${certificates}/.keep`, '')
    // two certificates for this machine's loopback, each its own authority
    for (const name of ['first', 'second']) {
        const made = await spawned(
            [
                'openssl',
                'req',
                '-x509',
                '-newkey',
                'ec',
                '-pkeyopt',
                'ec_paramgen_curve:prime256v1',
                '-nodes',
                '-keyout',
                `${certificates}/${name}.key`,
                '-out',
                `${certificates}/${name}.crt`,
                '-days',
                '1',
                '-subj',
                `/CN=${name}`,
                '-addext',
                'subjectAltName=IP:127.0.0.1',
            ],
            { deadline: 10_000 },
        )
        if (made.exitCode !== 0)
            throw new Error(`openssl refused: ${made.stderr}`)
    }
    const built = await buildApp(app)
    if (built.exitCode !== 0)
        throw new Error(`abide build failed: ${built.stderr}`)
})

afterAll(async () => {
    removeTemporaryModules()
    await rm(certificates, { recursive: true, force: true })
})

const OWN = 'http://127.0.0.1/'

// 38.344 — A HOST THIS MACHINE DOES NOT ANSWER TO IS REFUSED, so a page of another site that has
// pointed its own name at this machine's address reads nothing through it. THE REVERT: answer
// `undefined` ahead of the host check in `networkGuard`'s `admit`; the foreign host is passed on.
test('the network listener refuses a host this machine does not answer to — 38.344', () => {
    const guard = networkGuard('http')
    expect(
        guard.admit(
            new Request(OWN, { headers: { host: 'evil.example' } }),
            false,
        )?.status,
    ).toBe(421)
    expect(
        guard.admit(
            new Request(OWN, { headers: { host: '127.0.0.1:4100' } }),
            false,
        ),
    ).toBeUndefined()
})

// 38.344, 36.27 — A HOST LISTED AS HTTPS IS ONE THE APP ANSWERS TO when a proxy hands it over as plain
// http. THE REVERT: drop the `secured` arm of `listedOrigin`; the proxied host is refused 421.
test('the network listener answers a host listed as https that a proxy hands over as http — 38.344, 36.27', () => {
    const before = process.env.APP_ORIGINS
    process.env.APP_ORIGINS = 'https://proxied.example'
    config.invalidate()
    try {
        const asked = new Request(OWN, { headers: { host: 'proxied.example' } })
        expect(networkGuard('http').admit(asked, false)).toBeUndefined()
    } finally {
        if (before === undefined) delete process.env.APP_ORIGINS
        else process.env.APP_ORIGINS = before
        config.invalidate()
    }
})

// 44.127 — THE WINDOW'S CREDENTIAL NEVER CROSSES THE NETWORK LISTENER, and the cookies beside it
// do. THE REVERT: drop the `dropWindowCredential` call from `networkGuard`'s `admit`; the cookie reads
// `abide-native-credential=secret; theme=dark` and the request would read as the window's.
test('a request the network listener receives drops the window credential — 44.127', () => {
    const received = new Request(OWN, {
        headers: {
            host: '127.0.0.1',
            cookie: 'abide-native-credential=secret; theme=dark',
        },
    })
    expect(networkGuard('http').admit(received, false)).toBeUndefined()
    expect(received.headers.get('cookie')).toBe('theme=dark')
})

// 38.342 — NO LOGIN ARRIVES IN THE CLEAR under `network: true`: a seal over plain http is refused,
// over https it passes, and `network: 'http'` lets it through. THE REVERT: drop the seal branch from
// `admit`; the sealed request over plain http is answered `undefined` where 403 is due.
test('under network: true a seal over plain http is refused — 38.342', () => {
    const sealed = (): Request =>
        new Request(OWN, {
            headers: { host: '127.0.0.1', cookie: 'abide-principal=seal' },
        })
    expect(networkGuard(true).admit(sealed(), false)?.status).toBe(403)
    expect(networkGuard(true).admit(sealed(), true)).toBeUndefined()
    expect(networkGuard('http').admit(sealed(), false)).toBeUndefined()
    const bearer = new Request(OWN, {
        headers: { host: '127.0.0.1', authorization: 'Bearer seal' },
    })
    expect(networkGuard(true).admit(bearer, false)?.status).toBe(403)
})

// 38.343 — NO SEAL IS HANDED OUT IN THE CLEAR either, and a cookie of any other name still is. THE
// REVERT: answer `response` as it came from `answered`; the seal's cookie is still in the answer.
test('under network: true no seal cookie is set over plain http — 38.343', () => {
    const answer = (): Response => {
        const headers = new Headers()
        headers.append('set-cookie', 'abide-principal=seal; Path=/; HttpOnly')
        headers.append('set-cookie', 'theme=dark; Path=/')
        return new Response('signed in', { headers })
    }
    expect(
        networkGuard(true).answered(answer(), false).headers.getSetCookie(),
    ).toEqual(['theme=dark; Path=/'])
    expect(
        networkGuard(true).answered(answer(), true).headers.getSetCookie(),
    ).toHaveLength(2)
    expect(
        networkGuard('http').answered(answer(), false).headers.getSetCookie(),
    ).toHaveLength(2)
})

// 38.340 — `network` IS A LAUNCHER OPTION: off by default, `true` or `'http'`, and nothing else.
test('onLauncher takes network as true, false or http — 38.340', () => {
    expect(launcherOf({})).toMatchObject({ network: false })
    expect(launcherOf({ network: true })).toMatchObject({ network: true })
    expect(launcherOf({ network: 'http' })).toMatchObject({ network: 'http' })
    expect(launcherOf({ network: 'https' })).toBeTypeOf('string')
    expect(launcherOf({})).toMatchObject({ networkPort: 0 })
    expect(launcherOf({ networkPort: 8443 })).toMatchObject({
        networkPort: 8443,
    })
    for (const networkPort of [0, -1, 1.5, 65536, '8443'])
        expect(launcherOf({ networkPort })).toBeTypeOf('string')
})

// 38.340 — THE PORT `onLauncher` NAMES is the one the network listener binds, over the port it served
// at the last launch, so the address a visitor was handed is the app's to choose. THE REVERT: listen on
// `this.remembered.networkPort` alone in `NativeSession.start`; the second start binds the port the
// first one was handed, and `named` reads false.
test('a launcher naming networkPort binds the network listener there — 38.340', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    await Bun.write(
        `${app}/lib/networkPort.ts`,
        `import { createApp } from '@abide/abide/server'
import { NativeSession } from '${SOURCE}/NativeSession.ts'

const directory = process.env.DIRECTORY as string
const first = await NativeSession.open(directory, () => createApp(), false, true)
if ((await first.start({})) !== undefined) throw new Error('first start refused')
const remembered = first.remembered.networkPort
await first.disconnect()
// a port free a moment ago, as a person picking one would
const probe = Bun.serve({ port: 0, fetch: () => new Response() })
const port = probe.port as number
await probe.stop(true)
const second = await NativeSession.open(directory, () => createApp(), false, true, port)
const refused = await second.start({})
if (refused !== undefined) throw new Error(refused.message)
console.log(JSON.stringify({
    named: second.remembered.networkPort === port && port !== remembered,
    served: await fetch('http://127.0.0.1:' + port + '/').then((answer) => answer.status, () => 'unreached'),
}))
await second.disconnect()
process.exit(0)
`,
    )
    try {
        const ran = await spawned(['bun', `${app}/lib/networkPort.ts`], {
            cwd: app,
            env: { ...process.env, DIRECTORY: directory },
            deadline: 20_000,
        })
        expect(JSON.parse(ran.stdout.trim())).toEqual({
            named: true,
            served: 200,
        })
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 38.340, 38.342, 38.344 — A START OPENS BOTH LISTENERS, the window's on loopback and the network's on
// a port of its own behind the guard. THE REVERT: drop the `if (this.network !== false)` block from
// `NativeSession.start`; no network port is remembered and every request to it is refused.
test('a start with network serves a guarded listener beside the window’s — 38.340', async () => {
    const directory = `${tmpdir()}/abide-native-${crypto.randomUUID()}`
    await Bun.write(
        `${app}/lib/network.ts`,
        `import { createApp } from '@abide/abide/server'
import { NativeSession } from '${SOURCE}/NativeSession.ts'

const session = await NativeSession.open(process.env.DIRECTORY as string, () => createApp(), false, true)
const refused = await session.start({})
if (refused !== undefined) throw new Error(refused.message)
const port = session.remembered.networkPort
const status = (headers: Record<string, string>) =>
    fetch('http://127.0.0.1:' + port + '/', { headers }).then((answer) => answer.status, () => 'unreached')
console.log(JSON.stringify({
    window: await fetch(session.shown as string).then((answer) => answer.status),
    apart: port !== 0 && port !== session.remembered.port,
    own: await status({}),
    foreign: await status({ host: 'evil.example' }),
    sealed: await status({ cookie: 'abide-principal=seal' }),
}))
await session.disconnect()
console.log(await status({}))
process.exit(0)
`,
    )
    try {
        const ran = await spawned(['bun', `${app}/lib/network.ts`], {
            cwd: app,
            env: { ...process.env, DIRECTORY: directory },
            deadline: 20_000,
        })
        const [first, last] = ran.stdout.trim().split('\n')
        expect(JSON.parse(first as string)).toEqual({
            window: 200,
            apart: true,
            own: 200,
            foreign: 421,
            sealed: 403,
        })
        // 42.27 — the stop stops both.
        expect(last).toBe('unreached')
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

// 42.26 — A RENEWED CERTIFICATE IS SERVED without a restart, and a file that holds no certificate
// leaves the last one serving. THE REVERT: drop the `watchFiles` call from `bind` in `createApp.ts`;
// the listener goes on serving the first certificate, and the second authority is refused.
test('App.listen serves https from tls, and a renewed certificate — 42.26, 42.27', async () => {
    const live = `${certificates}/live`
    await Bun.write(`${live}/cert.pem`, Bun.file(`${certificates}/first.crt`))
    await Bun.write(`${live}/key.pem`, Bun.file(`${certificates}/first.key`))
    await Bun.write(
        `${app}/lib/tls.ts`,
        `import { createApp } from '@abide/abide/server'
import { listenGuarded } from '${SOURCE}/createApp.ts'

const certificates = '${certificates}'
const live = '${live}'
const app = await createApp()
const passing = { admit: () => undefined, answered: (answer: Response) => answer }
const plain = await listenGuarded(app, { hostname: '127.0.0.1', port: 0 }, passing)
const secure = await listenGuarded(app, { hostname: '127.0.0.1', port: 0, tls: { cert: live + '/cert.pem', key: live + '/key.pem' } }, passing)
const trusting = (name: string) =>
    fetch('https://127.0.0.1:' + secure + '/', { tls: { ca: Bun.file(certificates + '/' + name + '.crt') } })
        .then((answer) => answer.status, () => 'refused')
const reach = async () => [await trusting('first'), await trusting('second')]
const seen: unknown[] = [await reach()]
// renewed as a certificate tool renews one: written beside, then moved over the old
await Bun.write(live + '/cert.next', Bun.file(certificates + '/second.crt'))
await Bun.write(live + '/key.next', Bun.file(certificates + '/second.key'))
const { rename } = await import('node:fs/promises') // bun exposes no rename of its own
await rename(live + '/cert.next', live + '/cert.pem')
await rename(live + '/key.next', live + '/key.pem')
await Bun.sleep(800)
seen.push(await reach())
await Bun.write(live + '/cert.pem', 'not a certificate')
await Bun.sleep(800)
seen.push(await reach())
seen.push(await fetch('http://127.0.0.1:' + plain + '/').then((answer) => answer.status))
await app.stop()
seen.push(await reach())
console.log(JSON.stringify(seen))
process.exit(0)
`,
    )
    const ran = await spawned(['bun', `${app}/lib/tls.ts`], {
        cwd: app,
        deadline: 20_000,
    })
    expect(JSON.parse(ran.stdout.trim())).toEqual([
        [200, 'refused'],
        ['refused', 200],
        ['refused', 200],
        200,
        ['refused', 'refused'],
    ])
})
