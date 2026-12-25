// 42.24 — BOTH BUILDS OF AN APP BOOTED IN ONE PROCESS, the first still answering as itself once the
// second has booted: its build, its own `onConfig`, its own `onPrincipal` and its own mount. Spawned,
// for `serve.test.ts`'s reason: happy-dom's preload clobbers `Response`.

import { afterAll, expect, test } from 'bun:test'

import { lastLinePrinted } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const layout = (build: string, login: string) => `<script server>
import { onConfig, onPrincipal, onStop } from '@abide/abide/server'
onConfig(() => ({ MARK: '${build}'${login} }))
onPrincipal((claims) => ({ ...claims, via: '${build}' }))
onStop(async (stop) => {
    globalThis.stopped = [...(globalThis.stopped ?? []), '${build}']
    await stop()
})
</script>
<slot />`

const SPLIT = {
    'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
    'src/index.abide': '<p>shared</p>',
    'src/macos/layout.abide': layout('macos', ''),
    'src/web/layout.abide': layout('web', `, ABIDE_LOGIN_URL: '/signIn'`),
    'src/who.rpc.ts': `import { config, principal, rpc } from '@abide/abide/server'
export default rpc(async () => ({ mark: config.get().MARK, via: (await principal.resolved).via }))
`,
    'host.ts': `import { createApp } from '@abide/abide/server'

// The web build is mounted at ABIDE_URL's path; the Mac build reads ABIDE_URL as the web build's (36.25).
const BASE = { web: '/sub', macos: '' }
const read = async (app, build) => {
    const health = await app.fetch(new Request(\`http://app.test\${BASE[build]}/__abide/health\`))
    const who = await app.fetch(new Request(\`http://app.test\${BASE[build]}/who\`), { principal: { name: 'ada' } })
    const account = health.status === 200 ? await health.json() : {}
    return {
        health: health.status,
        build: account.build,
        login: account.login,
        who: who.status === 200 ? await who.json() : who.status,
    }
}
const [first, second] = process.argv.slice(2)
const one = await createApp({ build: first })
const two = await createApp({ build: second })
const answers = { [first]: await read(one, first), [second]: await read(two, second) }
await one.stop()
await two.stop()
console.log(JSON.stringify({ ...answers, stopped: globalThis.stopped }))
`,
}

const ANSWERS = {
    web: {
        health: 200,
        build: 'web',
        login: true,
        who: { mark: 'web', via: 'web' },
    },
    macos: {
        health: 200,
        build: 'macos',
        login: false,
        who: { mark: 'macos', via: 'macos' },
    },
}

// 42.24 — THE FIRST BUILD BOOTED ANSWERS AS ITSELF ONCE THE OTHER HAS: the build its health reports,
// its own layout's `onConfig` (`login`, `mark`), `onPrincipal` (`via`) and `onStop` (`stopped`), and
// the mount its ABIDE_URL names (`/sub`, the web build's alone). Both orders, since each build's own
// state is what the other overwrote.
// THE REVERT: have `build()` read `process.env.ABIDE_BUILD` alone, the build entered last; booted
// web then Mac, the web build reports `build: 'macos'`, `login: false` and `who` `{ mark: 'macos',
// via: 'macos' }`, and the other order the mirror of it. Resolve `config` through one value for both
// builds (`processWide(() => resolve(build()))`); the first build's `mark` is the second's. Read the
// mount in `App.fetch` with no build named (`configuredMount()`); booted web then Mac, the web
// build's health and `who` are 404 under `/sub`. Drop `booting` from `onStop`'s `inOrder`; `stopped`
// is the second build twice. Drop the `./requestScope.ts` import heading `installServer.ts`; `health`
// is one value for the process, and the second build reports the first's `build` and `login`.
for (const [first, second] of [
    ['web', 'macos'],
    ['macos', 'web'],
] as const)
    test(`the ${first} build booted ahead of the ${second} one still answers as itself — 42.24`, async () => {
        const split = temporaryModule(SPLIT)
        expect(
            await lastLinePrinted<unknown>(
                ['bun', `${split}/host.ts`, first, second],
                {
                    cwd: split,
                    env: {
                        ...process.env,
                        NODE_ENV: 'production',
                        ABIDE_URL: 'http://app.test/sub',
                    },
                },
            ),
        ).toEqual({ ...ANSWERS, stopped: [first, second] })
    })
