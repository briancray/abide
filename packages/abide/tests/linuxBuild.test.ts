// 38.354, 23.34, 38.270 — THE LINUX BUILD, a build beside the web and Mac ones whose executable, under
// `--headless`, opens no window: made where `src/linux/` holds a file, carrying that directory alone of
// the three, and reaching the web build at `ABIDE_URL` as the Mac build does.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { buildsOf, defaultBuild, platformsOf } from '#server/buildsOf.ts'
import { executableTargets } from '#server/executableTargets.ts'

import {
    addressOf,
    appFixture,
    BIN,
    buildApp,
    lastLinePrinted,
    startApp,
} from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const FILES = {
    'package.json': JSON.stringify({
        name: 'fixture',
        type: 'module',
        imports: { '#src/*': './src/*' },
    }),
    '.env.linux': 'LABEL=nas\n',
    'src/index.abide': `<script>
import { build } from '@abide/abide'
</script>
<p>made for {build()}</p>`,
    'src/web/keep.rpc.ts': `import { build } from '@abide/abide'
import { rpc } from '@abide/abide/server'
export default rpc.POST(({ name }: { name: string }) => ({ name, ran: build() }))
`,
    'src/share.rpc.ts': `import { build } from '@abide/abide'
import { rpc } from '@abide/abide/server'
import keep from '#src/web/keep.rpc.ts'
export default rpc.POST(async () => ({ here: build(), there: await keep({ name: 'a' }) }))
`,
    'src/macos/desk.abide': '<p>desk</p>',
    'src/linux/rack.abide': '<p>rack</p>',
    'host.ts': `import { createApp } from '@abide/abide/server'
const app = await createApp({ build: 'linux' })
const asked = (path: string, init?: RequestInit) => app.fetch(new Request('http://192.168.1.50:3000' + path, init))
const report = {
    page: /made for (\\w+)/.exec(await (await asked('/')).text())?.[1],
    rack: (await asked('/rack')).status,
    desk: (await asked('/desk')).status,
    label: process.env.LABEL,
    health: (await (await asked('/__abide/health')).json()).build,
    shared: await (await asked('/share', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).json(),
}
await app.stop()
console.log(JSON.stringify(report))
`,
}

let app: string
let web: { base: string; stop: () => void }

beforeAll(async () => {
    app = temporaryModule(FILES)
    const built = await buildApp(`${app}/src`, undefined, ['--web'])
    if (built.exitCode !== 0)
        throw new Error(`abide build --web failed: ${built.stderr}`)
    web = await startApp(`${app}/src`, process.env, undefined, ['--web'])
})

afterAll(() => {
    web?.stop()
    removeTemporaryModules()
})

// 23.34, 23.39, 27.17, 38.274 — ITS OWN FILES, THE SHARED ONES, AND THE WEB BUILD'S HANDLER REACHED: the
// shared handler's import of `keep` is a call to the web build, whose body answers `web`. THE REVERT:
// answer `made === 'macos' ? made : 'web'` in `build()`; the page and the health account say `web`.
test('the Linux build carries src/linux and calls the web build at ABIDE_URL — 23.34, 23.39, 27.17, 38.274', async () => {
    expect(
        await lastLinePrinted<unknown>(['bun', `${app}/host.ts`], {
            cwd: app,
            env: {
                ...process.env,
                NODE_ENV: 'production',
                ABIDE_URL: web.base,
            },
        }),
    ).toEqual({
        page: 'linux',
        rack: 200,
        desk: 404,
        label: 'nas',
        health: 'linux',
        shared: { here: 'linux', there: { name: 'a', ran: 'web' } },
    })
})

// 38.270, 42.23 — WHICH BUILDS AN APP HAS, AND WHICH ONE A READER NAMING NONE MEANS. THE REVERT: skip only
// `macos/` in `isWebs`; an app holding `src/linux/` alone is made for the web too.
test('an app has the Linux build where src/linux holds a file — 38.270, 42.23', () => {
    const read = (...paths: string[]) => {
        const files: Record<string, string> = {}
        for (const path of paths) files[path] = '<p>x</p>'
        const root = temporaryModule(files)
        return [...buildsOf(root), `default ${defaultBuild(root)}`]
    }
    expect(read('index.abide')).toEqual(['web', 'default web'])
    expect(read('linux/a.abide')).toEqual(['linux', 'default linux'])
    expect(read('macos/a.abide', 'linux/a.abide')).toEqual([
        'macos',
        'linux',
        'default macos',
    ])
    expect(read('web/a.abide', 'linux/a.abide')).toEqual([
        'web',
        'linux',
        'default linux',
    ])
    const shell = temporaryModule({
        'linux/a.abide': '<p>x</p>',
        'visionos/lib/Info.plist': '<plist/>',
    })
    expect(platformsOf(shell)).toEqual(['web', 'linux', 'visionos'])
})

// 38.354 — FOR LINUX WHEREVER IT IS MADE. THE REVERT: answer `[undefined]` for every build; made on a Mac,
// the Linux executable is a Mac one.
test('the Linux executable is for Linux on any machine — 38.354', () => {
    expect(executableTargets('linux', undefined, 'darwin', 'arm64')).toEqual([
        'linux-arm64',
    ])
    expect(executableTargets('linux', undefined, 'linux', 'x64')).toEqual([
        undefined,
    ])
    expect(executableTargets('web', undefined, 'darwin', 'arm64')).toEqual([
        undefined,
    ])
    expect(
        executableTargets('linux', 'linux-x64,linux-arm64', 'darwin', 'arm64'),
    ).toEqual(['linux-x64', 'linux-arm64'])
})

// 38.354 — THE REVERT: drop the `--target` prefix check of `unmakeable`; a Mac executable is written
// into `linux/`.
test('--target naming another platform is refused for the Linux build — 38.354', async () => {
    const refused = await spawned([
        'bun',
        BIN,
        'build',
        '--linux',
        '--headless',
        '--root',
        appFixture({ 'linux/index.abide': '<main>rack</main>' }),
        '--target',
        'linux-x64,darwin-arm64',
    ])
    expect(refused.exitCode).toBe(1)
    expect(refused.stderr).toContain('--target names darwin-arm64')
    expect(refused.stderr).toContain('RULEBOOK 38.354')
})

// 38.271, 38.354 — THE EXECUTABLE, SERVING ITS BUILD, at `linux/<name>`. On Linux alone, where what
// `--linux` writes runs. THE REVERT: hand `writtenEntry` `'web'` in `executables`; `/rack` is 404 and the
// health account says `web`.
test.skipIf(process.platform !== 'linux')(
    'abide build --linux --headless writes one executable that serves the Linux build — 38.271, 38.354',
    async () => {
        const out = temporaryModule({})
        const built = await spawned([
            'bun',
            BIN,
            'build',
            '--linux',
            '--headless',
            '--root',
            `${app}/src`,
            '--out',
            out,
        ])
        expect(`${built.exitCode} ${built.stderr}`).toBe('0 ')
        const served = Bun.spawn(
            [`${out}/linux/fixture`, 'start', '--port', '0'],
            {
                cwd: out,
                stdin: 'ignore',
                stdout: 'pipe',
                stderr: 'pipe',
                env: { ...process.env, ABIDE_URL: web.base },
            },
        )
        try {
            const base = await addressOf(served)
            const health = await (
                await Bun.fetch(`${base}/__abide/health`)
            ).json()
            expect({
                build: health.build,
                rack: (await Bun.fetch(`${base}/rack`)).status,
                desk: (await Bun.fetch(`${base}/desk`)).status,
            }).toEqual({ build: 'linux', rack: 200, desk: 404 })
        } finally {
            served.kill('SIGKILL')
        }
    },
)

// 38.381 — AN APP FILING `allowUpdate` IS REFUSED THE LINUX WINDOW, whose app never reads it, so a build
// that meant the headless host is not quietly made into one. On Linux alone: anywhere else 38.77
// refuses the window first. THE REVERT: drop the `filesUpdate` check in `nativeApp`; the build
// writes the windowed app and exits 0.
test.skipIf(process.platform !== 'linux')(
    'abide build --linux is refused for an app that files allowUpdate, naming --headless — 38.381',
    async () => {
        const refused = await spawned([
            'bun',
            BIN,
            'build',
            '--linux',
            '--root',
            appFixture({
                'layout.abide': `<script server>
import { allowUpdate } from '@abide/abide/server'
allowUpdate(() => true)
</script>

<slot />
`,
                'linux/index.abide': '<main>rack</main>',
            }),
            '--out',
            temporaryModule({}),
        ])
        expect(refused.exitCode).toBe(1)
        expect(refused.stderr).toContain('--headless')
        expect(refused.stderr).toContain('RULEBOOK 38.381')
    },
)
