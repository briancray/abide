// 38.10 — `abide build --web`: the web build as ONE executable, named after the app, in the output's
// `web` directory (38.271) — and holding everything it serves. The app's source and its build are deleted before
// the executable starts, so every answer below came out of the executable itself.
//
// THE REVERT: hand `runCompiled` the build's paths on disk rather than the entry's imports; every
// answer after the delete is then a 404 or a failed boot. And the identity — boot a compiled app with
// `APP_PACKAGE` left as the empty default and `name` answers `app`.
//
// THE SERVED EXECUTABLE IS STARTED WITH NO COMMAND AND NO INPUT, so every answer below is also 38.55's
// half of the shell: input that ends leaves the app serving.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readdirSync, rmSync } from 'node:fs' // bun has no sync listing or recursive removal of its own

import { spawned } from '@abide/harness/gate'

import { DISCLAIMED_VARIABLE } from '../../bridge/src/DISCLAIMED_VARIABLE.ts'
import { addressOf, appFixture, BIN } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const NAME = `import { config, rpc } from '@abide/abide/server'

export default rpc(() => config.get().ABIDE_APP_NAME)
`

const FAIL = `import { rpc } from '@abide/abide/server'

export default rpc(() => {
    throw new Error('failed in the handler')
})
`

// A handler module no script below imports: its top level speaks on stderr if it ever runs.
const UNTOUCHED = `import { rpc } from '@abide/abide/server'

console.error('untouched handler module ran')
export default rpc(() => 'untouched')
`

const HOOKS = `import { middleware, onStart } from '@abide/abide/server'

let started = false
onStart(async (start) => {
    await start()
    started = true
})

middleware((next, { request: asked }) =>
    new URL(asked.url).pathname === '/own' ? new Response(\`own route, started \${started}\`) : next(),
)
`

// 11.66 — A MODULE ONLY A PAGE IMPORTS is first evaluated when a request renders that page.
const VISITS = `import { reactive } from '@abide/abide'

export const visits = reactive(0)
`

const COUNTED = `<script>
import { visits } from '#src/lib/visits.ts'

visits.set(visits + 1)
</script>

<main id="visits">{visits}</main>`

// 55.1 — a worker file, run from the executable with no source on disk: its thread is an entry the
// executable holds. THE REVERT: drop the threads' outputs from the executable's entrypoints; the
// thread's file is not in it, and the call fails naming the module it could not find.
const THREAD = `export async function* onThread(): AsyncGenerator<boolean> {
    yield Bun.isMainThread
}
`

const ON_THREAD = `import { rpc } from '@abide/abide/server'

import { onThread } from '#src/lib/thread.worker.ts'

export default rpc(async () => {
    for await (const main of onThread()) return main ? 'main' : 'thread'
})
`

let base = ''
let stop = (): void => {}
let listed: string[] = []
let where = ''

beforeAll(async () => {
    // UNDER `src/`, so the build lands beside it in `app/.abide` and is deleted with the source.
    const app = temporaryModule({
        'package.json': JSON.stringify({
            name: '@acme/ledger',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'src/index.abide':
            '<main><h1>compiled</h1></main>\n\n<style>\n    h1 { color: rebeccapurple; }\n</style>',
        'src/public/robots.txt': 'User-agent: *\n',
        'src/identity/name.rpc.ts': NAME,
        'src/identity/fail.rpc.ts': FAIL,
        'src/untouched/untouched.rpc.ts': UNTOUCHED,
        'src/layout.abide': `<script server>\n${HOOKS}</script>\n`,
        'src/lib/visits.ts': VISITS,
        'src/visits/index.abide': COUNTED,
        'src/lib/thread.worker.ts': THREAD,
        'src/identity/thread.rpc.ts': ON_THREAD,
        // A native build too, which `--web` leaves unmade.
        'src/macos/settings.abide': '<main>settings</main>',
    })
    const out = temporaryModule({})
    const compiled = await spawned(
        ['bun', BIN, 'build', '--web', '--root', `${app}/src`, '--out', out],
        { cwd: out, env: process.env },
    )
    if (compiled.exitCode !== 0)
        throw new Error(`abide build failed: ${compiled.stderr}`)
    listed = (readdirSync(out, { recursive: true }) as string[]).sort()
    where = `${out}/web`
    rmSync(app, { recursive: true, force: true })

    const served = Bun.spawn([`${where}/ledger`, '--port', '0'], {
        cwd: where,
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
        env: process.env,
    })
    stop = () => served.kill('SIGKILL')
    base = await addressOf(served)
})

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// 38.271 — THE WEB BUILD ALONE, in its own directory: `--web` names one build of an app that has
// two. THE REVERT: make every build the app has whatever is named; `native` is listed beside `web`.
test('--web writes one file, named after the app without its scope, in the output web directory — 38.10, 38.46, 38.271', () => {
    expect(listed).toEqual(['web', 'web/ledger'])
})

// 38.67 — THE EXECUTABLE'S `start` ONLY SERVES: the `exit` piped to it is never read, and the process
// is still serving when the bound runs out. THE REVERT: open the shell from `start` too, and the
// `exit` stops the app with 0.
test('the executable serves a page through start, and start reads no input — 38.49, 38.67', async () => {
    const started = Bun.spawn([`${where}/ledger`, 'start', '--port', '0'], {
        cwd: where,
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        env: process.env,
    })
    started.stdin.write('exit\n')
    started.stdin.end()
    try {
        const served = await addressOf(started)
        const exited = await Promise.race([
            started.exited,
            Bun.sleep(1_000).then(() => 'still serving'),
        ])
        expect(exited).toBe('still serving')
        expect(await (await Bun.fetch(`${served}/`)).text()).toContain(
            '>compiled</h1>',
        )
    } finally {
        started.kill('SIGKILL')
    }
})

test('the executable serves its pages, bundle and public files with no build on disk — 38.10', async () => {
    const page = await Bun.fetch(`${base}/`)
    expect(page.status).toBe(200)
    const document = await page.text()
    expect(document).toContain('>compiled</h1>')

    const entry = /src="(\/__abide\/client\/entry-[^"]+\.js)"/.exec(document)
    expect(entry).not.toBeNull()
    const script = await Bun.fetch(`${base}${entry?.[1]}`, {
        headers: { 'accept-encoding': 'br' },
    })
    expect(script.status).toBe(200)
    expect(script.headers.get('content-encoding')).toBe('br')
    expect(script.headers.get('content-type')).toStartWith('text/javascript')

    // THE STYLESHEET AS WELL, to a request taking no encoding: the copy served as is. THE REVERT:
    // load every `.css` the executable's server imports as nothing (`serverStylesheets`); the
    // embedded file is no path, and this answers 500.
    const sheet = /href="(\/__abide\/client\/[^"]+\.css)"/.exec(document)
    expect(sheet).not.toBeNull()
    const style = await Bun.fetch(`${base}${sheet?.[1]}`, {
        headers: { 'accept-encoding': 'identity' },
    })
    expect(style.status).toBe(200)
    expect(await style.text()).toContain('color:')

    const robots = await Bun.fetch(`${base}/robots.txt`)
    expect(robots.headers.get('content-type')).toStartWith('text/plain')
    expect(await robots.text()).toBe('User-agent: *\n')
})

test('the executable runs the app hooks and handlers it was compiled with — 38.10, 37.1, 27.3', async () => {
    expect(await (await Bun.fetch(`${base}/own`)).text()).toBe(
        'own route, started true',
    )
    const name = await Bun.fetch(`${base}/identity/name`)
    expect(await name.json()).toBe('@acme/ledger')
})

test('the executable runs a worker file in a thread of its own — 55.1', async () => {
    const answered = await Bun.fetch(`${base}/identity/thread`)
    expect(await answered.json()).toBe('thread')
})

// 11.66 — A MODULE'S `reactive` IS BUILT AFRESH IN EVERY REQUEST, even where the first request to
// reach the page is what evaluated the module: an executable's `import()` carries the request's
// async context into the evaluation, where the unbundled build's plugin-loaded module happened to
// lose it.
// THE REVERT: in `render.ts`'s `boundPage`, call `loadedModules(page)` without `runInScope`; the
// value is built as the first request's own and the counts read 1, 2, 3 — a refusal one signed-out
// render left stood for every caller after it.
test("a module's reactive is built afresh in each request that renders it — 11.66", async () => {
    const counts: string[] = []
    for (let visit = 0; visit < 3; visit += 1) {
        const page = await (await Bun.fetch(`${base}/visits/`)).text()
        counts.push(/<main id="visits">(\d+)/.exec(page)?.[1] ?? page)
    }
    expect(counts).toEqual(['1', '1', '1'])
})

// 38.48 — `--platforms` IS `--target` NOW, which takes several platforms comma-separated: the old
// spelling is refused naming the new one rather than read as an unknown option. THE REVERT: drop the
// refusal from `build`; the flag is passed over and the build exits 0.
test('--platforms is refused, naming --target — 38.48', async () => {
    const refused = await spawned([
        'bun',
        BIN,
        'build',
        '--web',
        '--root',
        appFixture({}),
        '--platforms',
        'linux-x64,darwin-arm64',
    ])
    expect(refused.exitCode).toBe(1)
    expect(refused.stderr).toContain('--platforms is --target now')
})

// 38.272 — THE `.app` IS BUILT FOR THIS MAC: a platform named for it is refused before anything is
// built. THE REVERT: drop the refusal from `build`; the `.app` is written and the exit is 0.
test('--target is refused where the Mac app is built — 38.272', async () => {
    const refused = await spawned([
        'bun',
        BIN,
        'build',
        '--macos',
        '--root',
        appFixture({ 'index.abide': '<main>board</main>' }),
        '--target',
        'linux-x64',
    ])
    expect(refused.exitCode).toBe(1)
    expect(refused.stderr).toContain("--target is the executables'")
})

// 38.77 — OFF macOS THE MAC'S NATIVE APP IS REFUSED, NAMING `--headless`: the platform is the one bun
// reports, set to Linux ahead of the command. THE REVERT: drop the platform check from `build`; the
// build goes on as on a Mac until the Linux it is told it runs on fails it, and nothing names it.
test('off macOS the Mac native app is refused, naming --macos --headless — 38.77', async () => {
    const linux = temporaryModule({
        'linux.ts':
            "Object.defineProperty(process, 'platform', { value: 'linux' })\n",
    })
    const refused = await spawned([
        'bun',
        '--preload',
        `${linux}/linux.ts`,
        BIN,
        'build',
        '--macos',
        '--root',
        appFixture({ 'index.abide': '<main>board</main>' }),
        '--out',
        temporaryModule({}),
    ])
    expect(refused.exitCode).toBe(1)
    expect(refused.stderr).toContain(
        '`--macos --headless` makes its executable',
    )
    expect(refused.stderr).toContain('this is Linux')
})

// 38.50 — THE EXECUTABLE'S COMMAND LINE IS `abide`'s, spoken under its own name.
test('the executable prints usage of what it runs, and refuses a command it does not know — 38.50, 38.52, 38.12', async () => {
    const helped = await spawned([`${where}/ledger`, '--help'], { cwd: where })
    expect(helped.exitCode).toBe(0)
    const usage = helped.stdout
    expect(usage).toStartWith('ledger <command>')
    for (const command of [
        'start',
        'run <file>',
        'call <address>',
        'watch <address>',
    ])
        expect(usage).toContain(`  ${command}`)
    // 38.52 — nothing listed that the executable only refuses.
    for (const command of ['dev', 'build', 'check', 'lsp', 'scaffold'])
        expect(usage).not.toContain(`  ${command}`)
    for (const flag of ['--root', '--target', '--visionos'])
        expect(usage).not.toContain(flag)

    const unknown = await spawned([`${where}/ledger`, 'frobnicate'], {
        cwd: where,
    })
    expect(unknown.exitCode).toBe(1)
    expect(unknown.stderr).toContain("ledger: unknown command 'frobnicate'")
})

test('a command that needs the source is refused, naming abide — 38.51', async () => {
    const build = await spawned([`${where}/ledger`, 'build'], { cwd: where })
    expect(build.exitCode).toBe(1)
    expect(build.stderr).toContain('Run `abide build`')
})

// 38.53, 38.54 — THE EXECUTABLE ALONE OPENS THE SHELL ON THE APP IT SERVES, and `exit` in it stops
// the app and ends the process with 0. THE REVERT: serve without the shell, as `start` does; nothing
// reads the input and the process is `still serving` when the bound runs out. 38.326 — ITS BANNER
// NAMES IT AS IT WAS RUN, with no command. THE REVERT: announce `served` as `'start'` again; the
// banner reads `ledger start`.
// 38.349 — THE REVERT: drop `trim` from the build, and the executable answers as bun when asked to,
// printing `bun build`'s usage.
test('the executable carries none of bun’s own command line — 38.349', async () => {
    const asked = await spawned([`${where}/ledger`, 'build', '--help'], {
        cwd: where,
        env: { ...Bun.env, BUN_BE_BUN: '1' },
    })
    expect(`${asked.stdout}${asked.stderr}`).toContain(
        "doesn't include the Bun command line",
    )
})

// 44.125 — THE REVERT: drop the entry's first import; the executable reads the command as one of its
// own and refuses it.
test.skipIf(process.platform !== 'darwin')(
    'the executable becomes the agent a bridge in it starts — 44.125',
    async () => {
        const asked = await spawned(
            [`${where}/ledger`, process.execPath, '-e', 'console.log("agent")'],
            {
                cwd: where,
                env: { ...process.env, [DISCLAIMED_VARIABLE]: '1' },
            },
        )
        expect(asked).toMatchObject({ exitCode: 0, stdout: 'agent\n' })
    },
)

test('the executable alone opens a shell on the app it serves, and exit stops it — 38.53, 38.54, 38.326', async () => {
    const started = Bun.spawn([`${where}/ledger`, '--port', '0'], {
        cwd: where,
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
        env: process.env,
    })
    started.stdin.write('call identity/name\nexit\n')
    started.stdin.end()
    // BOUNDED, so a shell that never opens fails here rather than hanging the suite.
    const exited = await Promise.race([
        started.exited,
        Bun.sleep(HANG_MILLISECONDS).then(() => 'still serving'),
    ])
    started.kill('SIGKILL')
    expect(exited).toBe(0)
    const printed = await Bun.readableStreamToText(started.stdout)
    expect(printed).toContain('"@acme/ledger"')
    expect(printed.split('\n')[1]).toBe('  ledger  @acme/ledger')
})

// 38.56, 38.57 — A SCRIPT RUN BY THE EXECUTABLE imports abide and the app's handlers out of it, and
// reads the configuration as the app it holds. THE REVERT: drop `config.invalidate()` from `run`;
// the name the script reads is `app`. And a handler module the script does not import never runs:
// load every specifier as the plugin is registered, and stderr reads `untouched handler module ran`.
test('run takes abide and the handlers from the executable, under its identity — 38.56, 38.57', async () => {
    await Bun.write(
        `${where}/script.ts`,
        `import { config } from '@abide/abide/server'
import name from '#src/identity/name.rpc.ts'
console.log(JSON.stringify({ configured: config.get().ABIDE_APP_NAME, handler: await name(), args: process.argv.slice(2) }))
`,
    )
    const ran = await spawned([`${where}/ledger`, 'run', 'script.ts', 'one'], {
        cwd: where,
    })
    expect(ran.stderr).toBe('')
    expect(JSON.parse(ran.stdout.trim())).toEqual({
        configured: '@acme/ledger',
        handler: '@acme/ledger',
        args: ['one'],
    })
})

// 38.181 — THE EXECUTABLE TRUSTS THIS MACHINE'S AUTHORITIES, as the browser does, however it was
// started: a host an organization's authority signed is reached with no `NODE_EXTRA_CA_CERTS`. The
// flag is read as well as the roots, since a machine whose own roots are all bun's cannot tell the
// two apart. THE REVERT: drop `execArgv` from `compileExecutable`; `execArgv` reads `[]`, and on a
// machine with a root of its own, `default` lacks it.
test("the executable trusts this machine's authorities as well as bun's — 38.181", async () => {
    await Bun.write(
        `${where}/authorities.ts`,
        `import { getCACertificates } from 'node:tls'
const trusted = getCACertificates('default')
console.log(JSON.stringify({ execArgv: process.execArgv, system: getCACertificates('system').every((root) => trusted.includes(root)) }))
`,
    )
    const { NODE_EXTRA_CA_CERTS, NODE_USE_SYSTEM_CA, ...finder } = process.env
    const ran = await spawned([`${where}/ledger`, 'run', 'authorities.ts'], {
        cwd: where,
        env: finder,
    })
    expect(JSON.parse(ran.stdout.trim())).toEqual({
        execArgv: ['--use-system-ca'],
        system: true,
    })
})

// 38.93 — BYTECODE KEEPS THE SOURCE LINE: the executable carries its code compiled, and an error
// thrown in a handler still names the rpc file it was written in, at its line. THE REVERT:
// `sourcemap: 'none'` in `compileExecutable`, and the frame reads `/$bunfs/root/ledger:10603`.
test('an error thrown in the executable reports its source line — 38.93', async () => {
    await Bun.write(
        `${where}/failing.ts`,
        `import fail from '#src/identity/fail.rpc.ts'
try {
    await fail()
} catch (error) {
    console.log((error as Error).stack)
}
`,
    )
    const ran = await spawned([`${where}/ledger`, 'run', 'failing.ts'], {
        cwd: where,
    })
    expect(ran.stdout).toContain('failed in the handler')
    // The line the `throw` is written on, in the file it is written in — the frame may carry the
    // suffix of the namespace the file was loaded through.
    expect(ran.stdout).toMatch(/identity\/fail\.rpc\.ts:4:/)
})
