// 18.52 — THE MUX SIGNED IN AS ITS UPGRADE WAS ADMITTED, over a real listener, since a sign-in a
// proxy names is presumed for the upgrade alone and sealed in no cookie the connection could read
// again. What shows it is a pairing (44.75): filed under whoever is signed in, so a connection
// signed in as nobody is never told that its bridge paired.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { addressOf, appFixture, BIN, serveApp } from './builtApp.ts'
import { muxClient } from './muxClient.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const FILES = {
    'index.abide': '<main>home</main>',
    'books/list.rpc.ts': `import { rpc } from '@abide/abide/server'

export default rpc(() => ['dune'])
`,
    'layout.abide': `<script server>
import { middleware, trustedIdentity } from '@abide/abide/server'

middleware(
    trustedIdentity({
        header: 'x-forwarded-user',
        proxies: ['127.0.0.0/8', '::1'],
        claims: (login) => ({ login }),
    }),
)
</script>

<slot />
`,
}

let served = ''
let developed = ''
let stop = (): void => {}
let dev: Bun.Subprocess | undefined

beforeAll(async () => {
    const env = {
        ...process.env,
        ABIDE_PRINCIPAL_SECRET: 'a secret of 32 bytes, for the tests',
    }
    ;({ base: served, stop } = await serveApp(FILES, env))
    const developing = Bun.spawn(
        ['bun', BIN, 'dev', '--root', appFixture(FILES), '--port', '0'],
        { stdin: 'ignore', stdout: 'pipe', stderr: 'inherit', env },
    )
    dev = developing
    developed = await addressOf(developing)
    // The mux is refused until the first compile lands, which this waits for.
    await Bun.fetch(`${developed}/books/list`)
})

afterAll(() => {
    stop()
    dev?.kill()
    removeTemporaryModules()
})

/** How many refreshes a browser `grace` is signed in at by the proxy is sent, following its pairing as a bridge pairs. */
async function refreshes(base: string): Promise<number> {
    const signedIn = {
        cookie: 'abide-caller=alpha',
        'x-forwarded-user': 'grace',
    }
    const frames = await muxClient(
        base,
        'books',
        `const pairing = await (await fetch(base + '/__abide/pairing', { headers: ${JSON.stringify(signedIn)} })).json()
send({ op: 'sub', id: 1, address: '/__abide/pairing' })
await settled()
const code = new URL(pairing.link).searchParams.get('code')
const bridge = await fetch(base + '/__abide/bridge?code=' + code)
await bridge.body!.getReader().read()
`,
        signedIn,
    )
    return frames.filter((frame) => frame.op === 'refresh').length
}

// THE REVERT: leave `scope.opened` unset in `MuxConnection`; the follow is filed under nobody, and 0
// refreshes are sent where 1 is due.
test('a page signed in by a proxy hears its bridge pair — 18.52, 44.75', async () => {
    expect(await refreshes(served)).toBe(1)
})

// THE REVERT: drop `signedIn` from the `socket-open` the listener sends its worker; 0 where 1 is due.
test('and under abide dev, whose listener opens the connection in another process — 18.52', async () => {
    expect(await refreshes(developed)).toBe(1)
})
