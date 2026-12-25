// SECTION 38 — THE COMMANDS BESIDE build, start AND dev, run as an author runs them: the CLI spawned,
// against a scaffolded tree or a served app.

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { buildFiles } from '#server/appBuild.ts'

import {
    BIN,
    builtStylesheet,
    rpcFiles,
    serveApp,
    UNBUNDLED_BUILD,
} from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const HANDLERS = `import { jsonSchema, memo, refuse, rpc } from '@abide/abide/server'

export const echo = rpc((args: { id: string }) => ({ id: args.id }))

export const add = rpc.POST(({ a, b }: { a: number; b: number }) => a + b)

export const refused = rpc.POST(() => refuse(409, 'taken'))

export const faulted = rpc((): string => {
    throw new Error('the database is on fire')
})

// A gate whose schema declares what the annotation leaves open.
export const kindOf = rpc.POST((args: { n: unknown }) => typeof args.n, { args: jsonSchema({ type: 'object', properties: { n: { type: 'number' } } }) })
`

let base = ''
let stop = (): void => {}

beforeAll(async () => {
    ;({ base, stop } = await serveApp({
        'index.abide': '<main>home</main>',
        ...rpcFiles('things', HANDLERS),
    }))
})

// THE APP `--root` NAMES, UNDER `src/`, so the build it gets with no `--out` lands beside that `src/`
// in this fixture's own directory (38.25). `serveApp`'s fixture sits directly under `.test-modules/`, where every
// test file's fixture would build into the one `.test-modules/.abide` under `--parallel`.
function rootedApp(): string {
    const files: Record<string, string> = {
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        'src/index.abide': '<main>home</main>',
    }
    for (const [name, text] of Object.entries(rpcFiles('things', HANDLERS)))
        files[`src/${name}`] = text
    return `${temporaryModule(files)}/src`
}

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// 38.1 — THE LAYOUT, WRITTEN, and a step already done is skipped rather than overwritten. The
// scaffolded app then builds, which is what "a starter project" has to mean. `--todo` writes the
// fullest starter, the one 38.112 holds to its handlers and their tests.
test('scaffold --todo writes a starter project, skips what is there, builds and passes its tests — 38.1, 38.42, 38.103, 38.104, 38.112, 38.119, 38.122, 38.131, 38.132, 38.348', async () => {
    const into = temporaryModule({ 'readme.md': 'here\n' })
    const first = await spawned(['bun', BIN, 'scaffold', 'ledger', '--todo'], {
        cwd: into,
    })
    expect(first.exitCode).toBe(0)
    const app = `${into}/ledger`
    for (const path of [
        'src/index.abide',
        'src/layout.abide',
        'src/error.abide',
        'src/admin/layout.abide',
        'src/admin/index.abide',
        'src/todos/[id].abide',
        'src/todos/addTodo.rpc.ts',
        'src/todos/addTodo.test.ts',
        'src/todos/clearDone.rpc.ts',
        'src/todos/deleteTodo.rpc.ts',
        'src/todos/listTodos.rpc.ts',
        'src/todos/reorderTodos.rpc.ts',
        'src/todos/updateTodo.rpc.ts',
        'src/todos/lib/todos.server.ts',
        'src/todos/lib/TodoRow.abide',
        'src/index.test.ts',
        'src/lib/app.css',
        'package.json',
        'tsconfig.json',
        'AGENTS.md',
        'CLAUDE.md',
        // Written rather than copied: a packer drops both from the tarball.
        'bunfig.toml',
        '.gitignore',
        'Dockerfile',
        '.dockerignore',
    ])
        expect(`${path} ${Bun.file(`${app}/${path}`).size > 0}`).toBe(
            `${path} true`,
        )

    // A dependency that installs: this checkout's own path, since no registry carries its version,
    // and the runtime's types beside it. THE REVERT: `^0.0.0` fails `bun install`, and without
    // `@types/bun` `abide check` reports `Bun` untyped in the starter's own root layout.
    const manifest = await Bun.file(`${app}/package.json`).json()
    expect(manifest.dependencies['@abide/abide']).toBe(
        `file:${Bun.fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')}`,
    )
    expect(Object.keys(manifest.devDependencies)).toEqual([
        '@abide/harness',
        '@types/bun',
        'bun-plugin-tailwind',
        'tailwindcss',
    ])
    // 38.119 — the harness the starter's mounted test measures with, from this checkout too.
    expect(manifest.devDependencies['@abide/harness']).toBe(
        `file:${Bun.fileURLToPath(new URL('../../harness', import.meta.url))}`,
    )
    // 38.103, 38.104 — the checker `tsc` cannot stand in for, and an agent handed the instructions
    // the package installs with, which name its docs. THE REVERT: drop `check` from the scripts, the
    // import from CLAUDE.md, or the paths from the package's ABIDE.md.
    expect(manifest.scripts.check).toBe('abide check')
    // 38.124 — THE REVERT: drop `bench` from the scripts.
    expect(manifest.scripts.bench).toBe('harness-bench')
    expect(await Bun.file(`${app}/CLAUDE.md`).text()).toBe(
        '@node_modules/@abide/abide/ABIDE.md\n@AGENTS.md\n',
    )
    expect(await Bun.file(`${app}/AGENTS.md`).text()).toContain(
        'node_modules/@abide/abide/ABIDE.md',
    )
    const instructions = await Bun.file(
        new URL('../ABIDE.md', import.meta.url),
    ).text()
    for (const shipped of ['abide.md', 'REGISTRY.md', 'RULEBOOK.md'])
        expect(instructions).toContain(
            `node_modules/@abide/abide/docs/${shipped}`,
        )
    // 38.132 — the last stage starts from nothing of the build and takes the executable alone.
    // THE REVERT: serve with `bun run start` on the build stage, and no stage copies an executable.
    const dockerfile = await Bun.file(`${app}/Dockerfile`).text()
    expect(dockerfile).toContain('RUN bun x abide build --web\n')
    const image = dockerfile.slice(dockerfile.lastIndexOf('FROM '))
    expect(image.match(/^(COPY|ADD) .*$/gm)).toEqual([
        `COPY --from=build /app/dist/web/${manifest.name} /server`,
    ])
    expect(image).toContain('CMD ["/server", "start"]')
    // 38.122 — THE REVERT: drop `[install]` from the bunfig, and `peer` is undefined.
    expect(
        Bun.TOML.parse(await Bun.file(`${app}/bunfig.toml`).text()),
    ).toMatchObject({ install: { peer: false } })
    expect(
        (await Bun.file(`${app}/tsconfig.json`).json()).compilerOptions.types,
    ).toEqual(['bun'])

    const scaffolded = await Bun.file(`${app}/src/index.abide`).text()
    const edited = 'edited by the author\n'
    await Bun.write(`${app}/src/index.abide`, edited)
    const again = await spawned(['bun', BIN, 'scaffold', 'ledger', '--todo'], {
        cwd: into,
    })
    expect(again.exitCode).toBe(0)
    expect(again.stdout).toContain('kept    src/index.abide')
    expect(await Bun.file(`${app}/src/index.abide`).text()).toBe(edited)

    await Bun.write(`${app}/src/index.abide`, scaffolded)
    // 34.36 — a class named only by a `class:` directive, which tailwind's scan cannot read.
    await Bun.write(
        `${app}/src/lib/Struck.abide`,
        '<p class:line-through={true}>struck</p>\n',
    )
    // The unbundled build, which the stylesheet and the tests read; the executable is compile.test's.
    const built = await spawned(
        [
            'bun',
            UNBUNDLED_BUILD,
            '--root',
            `${app}/src`,
            '--out',
            `${app}/.abide`,
        ],
        { cwd: app },
    )
    expect(built.stderr).toBe('')
    expect(built.exitCode).toBe(0)
    // 38.131 — THE TAILWIND THE STARTER INSTALLS IS THE ONE THE DOCS APP IS BUILT WITH, the only
    // place this repository runs it. THE REVERT: bump either range alone; the two disagree here.
    const dogfood = await Bun.file(
        new URL('../../dogfood/package.json', import.meta.url),
    ).json()
    for (const name of ['bun-plugin-tailwind', 'tailwindcss'])
        expect(manifest.devDependencies[name]).toBe(
            dogfood.devDependencies[name] ?? dogfood.dependencies[name],
        )
    // 38.131 — the starter's page styled by tailwind: a utility it writes is a rule in the built
    // stylesheet. THE REVERT: drop the plugin from the bunfig, and bun's own CSS parser refuses the
    // stylesheet's `source(…)`; drop the layout's import, and no stylesheet is built at all.
    const stylesheet = await builtStylesheet(app)
    expect(stylesheet).toContain('.bg-indigo-500')
    // 34.36 — and the class the build listed at `.abide/classes.txt` for it. THE REVERT: drop the
    // starter stylesheet's `@source "../../.abide/classes.txt"`, and `.line-through` is not built.
    expect(stylesheet).toContain('.line-through')

    // 38.112, 38.119 — the starter's tests, run as its own script runs them: the handler called, and
    // the page mounted and a click measured. THE REVERT: drop `test` from the scripts, and
    // `bun run test` exits 1 with `Script not found "test"`.
    expect(manifest.scripts.test).toBe('bun test')
    const tested = await spawned(['bun', 'run', 'test', '--timeout=100000'], {
        cwd: app,
        deadline: 110_000,
    })
    expect(
        `${tested.exitCode} ${tested.stderr.includes(' 0 fail')}`,
        tested.stderr,
    ).toBe('0 true')

    // 38.348 — and stock TypeScript over the starter, its pages through abide's content mapper:
    // clean, with every page among the files it read. THE REVERT: drop `contentMappers` from
    // `tsconfig.json`, and `tsc` reads no `.abide` at all — clean all the same, which is why the
    // files it read are asked for.
    const typed = await spawned(['bun', 'run', 'typecheck', '--listFiles'], {
        cwd: app,
    })
    expect(typed.stdout).not.toContain('error TS')
    expect(typed.exitCode).toBe(0)
    for (const page of ['src/index.abide', 'src/todos/[id].abide'])
        expect(typed.stdout).toContain(`${app}/${page}`)
})

// 38.220 — THE LEAST AN APP IS, by default: a root layout, a page, its stylesheet and the test that
// mounts it, in the project 38.1's writes — and no handler. THE REVERT: write `scaffold-todo/` whatever
// `--todo` says, and the todo app's rpc files are in the project. 27.16 — and a tsconfig that includes
// what `abide check` writes of `Config`; THE REVERT: drop `.abide/types` from its `include`.
test('scaffold writes a layout, a page and its test by default, builds and passes them — 38.220, 27.16, 38.348', async () => {
    const into = temporaryModule({ 'readme.md': 'here\n' })
    const written = await spawned(['bun', BIN, 'scaffold', 'hello'], {
        cwd: into,
    })
    expect(written.exitCode).toBe(0)
    const app = `${into}/hello`
    const files: string[] = []
    for (const path of new Bun.Glob('src/**/*').scanSync({ cwd: app }))
        files.push(path)
    expect(files.sort()).toEqual([
        'src/index.abide',
        'src/index.test.ts',
        'src/layout.abide',
        'src/lib/app.css',
    ])
    expect(Bun.file(`${app}/package.json`).size).toBeGreaterThan(0)
    const { include } = await Bun.file(`${app}/tsconfig.json`).json()
    expect(include).toContain('.abide/types')
    // The unbundled build, which the stylesheet and the tests read; the executable is compile.test's.
    const built = await spawned(
        [
            'bun',
            UNBUNDLED_BUILD,
            '--root',
            `${app}/src`,
            '--out',
            `${app}/.abide`,
        ],
        { cwd: app },
    )
    expect(built.exitCode).toBe(0)
    const tested = await spawned(['bun', 'run', 'test', '--timeout=100000'], {
        cwd: app,
        deadline: 110_000,
    })
    expect(
        `${tested.exitCode} ${tested.stderr.includes(' 0 fail')}`,
        tested.stderr,
    ).toBe('0 true')

    // 38.348 — and stock TypeScript over the starter, its pages through abide's content mapper:
    // clean, with every page among the files it read. THE REVERT: drop `contentMappers` from
    // `tsconfig.json`, and `tsc` reads no `.abide` at all — clean all the same, which is why the
    // files it read are asked for.
    const typed = await spawned(['bun', 'run', 'typecheck', '--listFiles'], {
        cwd: app,
    })
    expect(typed.stdout).not.toContain('error TS')
    expect(typed.exitCode).toBe(0)
    for (const page of ['src/index.abide', 'src/layout.abide'])
        expect(typed.stdout).toContain(`${app}/${page}`)
})

// 38.104, 38.105, 38.106 — WHAT AN INSTALL CARRIES BESIDE THE CODE: the instructions a scaffolded
// CLAUDE.md imports, and the docs they name, written by `prepack` into a directory `files` ships.
// THE REVERT: drop `ABIDE.md` or `docs` from `files`, or the `prepack` that writes the docs, and
// what a scaffolded app points its agent at is absent from every install.
test('the published package carries the instructions, the docs and the rulebook — 38.104, 38.105, 38.106', async () => {
    const manifest = await Bun.file(
        new URL('../package.json', import.meta.url),
    ).json()
    expect(manifest.files).toContain('ABIDE.md')
    expect(manifest.files).toContain('docs')
    expect(manifest.scripts.prepack).toBe('bun ../../scripts/packDocs.ts')
    const packDocs = await Bun.file(
        new URL('../../../scripts/packDocs.ts', import.meta.url),
    ).text()
    for (const shipped of ['abide.md', 'RULEBOOK.md', 'REGISTRY.md'])
        expect(packDocs).toContain(shipped)
})

// 38.43 — THE APP'S BUNDLER PLUGINS, where bun has an app declare them. A local plugin stands in for
// `bun-plugin-tailwind`, which is the same shape and a network install. THE REVERT: drop
// `appPlugins` from `clientBundle`; the stylesheet is built without the stamp.
test('build runs the plugins bunfig.toml declares over the client — 38.43', async () => {
    const app = temporaryModule({
        'package.json': JSON.stringify({
            name: 'stamped',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'bunfig.toml': '[serve.static]\nplugins = ["./stamp.ts"]\n',
        'stamp.ts': `export default {
    name: 'stamp',
    setup(build: Bun.PluginBuilder) {
        build.onLoad({ filter: /\\.css$/ }, async ({ path }) => ({
            contents: (await Bun.file(path).text()) + '\\n.stamped-by-plugin { color: red }',
            loader: 'css',
        }))
    },
}
`,
        'src/lib/app.css': 'main { color: blue }',
        'src/index.abide':
            "<script>\nimport '#src/lib/app.css'\n</script>\n<main>hi</main>",
    })
    // The unbundled build, which the stylesheet and the tests read; the executable is compile.test's.
    const built = await spawned(
        [
            'bun',
            UNBUNDLED_BUILD,
            '--root',
            `${app}/src`,
            '--out',
            `${app}/.abide`,
        ],
        { cwd: app },
    )
    expect(built.stderr).toBe('')
    expect(await builtStylesheet(app)).toContain('.stamped-by-plugin')
})

// 38.2 — EVERYTHING AFTER THE FILE IS THE SCRIPT'S, its own flags included, and the script runs in a
// scope of the runtime's. THE REVERT: parse the arguments before `run` takes them; `--verbose` is
// refused as an option the CLI does not know.
test('run passes everything after the file to the script — 38.2', async () => {
    const dir = temporaryModule({
        'script.ts': `import { request } from '@abide/abide/server'
let scoped = 'no'
try { request() } catch (thrown) { scoped = (thrown as Error).message.includes('22.1') ? 'scope with no request' : 'other' }
console.log(JSON.stringify({ args: process.argv.slice(2), scoped }))
`,
    })
    const ran = await spawned(
        ['bun', BIN, 'run', 'script.ts', 'one', '--verbose', '-x'],
        { cwd: dir },
    )
    expect(ran.exitCode).toBe(0)
    expect(JSON.parse(ran.stdout.trim())).toEqual({
        args: ['one', '--verbose', '-x'],
        scoped: 'scope with no request',
    })
})

// 38.2 — THE SCRIPT ENDS WHEN IT ENDS, not when its top level settles: a timer it left pending
// still fires, and the `process.exitCode` it set is the process's. THE REVERT: return `0` from
// `run` after the import; the timer's line is never printed and this exits 0 where 3 is due.
test('run lets the script end on its own, keeping its exit code — 38.2', async () => {
    const dir = temporaryModule({
        'script.ts': `setTimeout(() => console.log('timer fired'), 50)
process.exitCode = 3
console.log('top level done')
`,
    })
    const ran = await spawned(['bun', BIN, 'run', 'script.ts'], { cwd: dir })
    expect(ran.stdout).toBe('top level done\ntimer fired\n')
    expect(ran.exitCode).toBe(3)
})

// 38.205 — A SCRIPT IMPORTS A `.abide` as a test does, so `render` turns a component into its bytes
// from `abide run`. THE REVERT: drop the served build from `run`; the import is the file's path, and
// `render` throws that the component is not a function.
test('run imports a .abide, so a script renders a component — 38.205', async () => {
    const dir = temporaryModule({
        'package.json': '{ "name": "sheets", "type": "module" }',
        'src/index.abide': '<p>home</p>',
        'src/lib/Sheet.abide': `<script>
import { props } from '@abide/abide'
const { name } = props<{ name: string }>()
</script>

<h1>{name}</h1>`,
        'script.ts': `import { render } from '@abide/abide/server'
import Sheet from './src/lib/Sheet.abide'
const html = new TextDecoder().decode(await render(Sheet({ name: 'Hopper & Co' })))
console.log(html.includes('<h1>Hopper &amp; Co</h1>') ? 'rendered' : html)
`,
    })
    const ran = await spawned(['bun', BIN, 'run', 'script.ts'], { cwd: dir })
    expect({ out: ran.stdout.trim(), err: ran.stderr.trim() }).toEqual({
        out: 'rendered',
        err: '',
    })
})

// 38.57 — A SCRIPT READS THE DEFAULTS THE APP'S `onConfig` FILES, though no layout rendered and no
// boot ran: the one in the layout's server block and the one in an rpc file, and the layout's
// `onStart` never runs. THE REVERT: hand `enterApp` no hooks in `run`; both read `undefined`.
test("run reads the app's onConfig defaults — 38.57", async () => {
    const dir = temporaryModule({
        'package.json': '{ "name": "configured", "type": "module" }',
        'src/layout.abide': `<script server>
import { onConfig, onStart } from '@abide/abide/server'
onConfig(() => ({ SHEET_DIR: 'sheets' }))
onStart(() => console.log('started'))
</script>
<slot/>`,
        'src/index.abide': '<p>home</p>',
        'src/getLimit.rpc.ts': `import { onConfig, rpc } from '@abide/abide/server'
onConfig(() => ({ LIMIT: 7 }))
export default rpc(() => 1)
`,
        'script.ts': `import { config } from '@abide/abide/server'
console.log(JSON.stringify([config.get().SHEET_DIR, config.get().LIMIT]))
`,
    })
    const ran = await spawned(['bun', BIN, 'run', 'script.ts'], { cwd: dir })
    expect({ out: ran.stdout.trim(), err: ran.stderr.trim() }).toEqual({
        out: '["sheets",7]',
        err: '',
    })
})

// 38.8 — ONE CALL, AND ITS EXIT CODE SAYS HOW IT WENT: 0 answered, 7 refused, 8 faulted.
test('call answers with the value, and exits 7 on a refusal and 8 on a fault — 38.8', async () => {
    const call = (...args: string[]) =>
        spawned(['bun', BIN, 'call', '--url', base, ...args])
    const echoed = await call('things/echo', '{"id":"4310"}', '--method', 'GET')
    expect(echoed.exitCode).toBe(0)
    expect(JSON.parse(echoed.stdout)).toEqual({ id: '4310' })
    const added = await call('things/add', '{"a":2,"b":3}')
    expect(added.exitCode).toBe(0)
    expect(added.stdout.trim()).toBe('5')
    const refused = await call('things/refused', '{}')
    expect(refused.exitCode).toBe(7)
    expect(refused.stderr).toContain('taken')
    expect((await call('things/faulted', '', '--method', 'GET')).exitCode).toBe(
        8,
    )
})

// 38.209 — A METHOD NOBODY ASKED FOR IS THE ONE THE APP ALLOWS: run where no build names the handler,
// args make the guess a POST, and the GET it reaches answers 405 with its `Allow`. An asked method is
// sent as asked. THE REVERT: drop the resend in `callHandler`; the call exits 7 on "Method Not Allowed".
test('call sends the method the app allows where it guessed one — 38.209', async () => {
    const call = (...args: string[]) =>
        spawned(['bun', BIN, 'call', '--url', base, ...args])
    const echoed = await call('things/echo', 'id=4310')
    expect(echoed.stderr).toBe('')
    expect(echoed.exitCode).toBe(0)
    expect(JSON.parse(echoed.stdout)).toEqual({ id: '4310' })
    const asked = await call('things/echo', 'id=4310', '--method', 'POST')
    expect(asked.exitCode).toBe(7)
    expect(asked.stderr).toContain('Method Not Allowed')
})

// 38.61 — A WORD IS COERCED BY THE APP IT REACHES, against the schema the app holds the call to: the
// handler's `args` gate where it declares one, not the annotation the build read. THE REVERT: coerce
// in the CLI against the build's annotation schema and send JSON; `n` stays text and the gate answers
// 422, "must be number, was string".
test('call coerces a word against the schema the app holds the call to — 38.61', async () => {
    const answered = await spawned([
        'bun',
        BIN,
        'call',
        '--url',
        base,
        'things/kindOf',
        'n=2',
    ])
    expect(answered.stderr).toBe('')
    expect(answered.stdout.trim()).toBe('"number"')
})

// 38.7, 38.8 — A CALL AIMED AT `--url` BUILDS NOTHING HERE, run from inside an app that would refuse to
// build. THE REVERT: read the handler table through `servedBuild` with the boot's builder; the local refusal (34.3)
// aborts the call with exit 1 before the remote app sees a request, and no build is left beside it.
test('a call to --url builds nothing where it is run — 38.7, 38.8', async () => {
    const here = temporaryModule({
        'package.json': '{"name":"elsewhere"}',
        'src/index.abide': '<script>await Promise.resolve()</script><p>x</p>',
    })
    const answered = await spawned(
        ['bun', BIN, 'call', '--url', base, 'things/add', 'a=2', 'b=3'],
        { cwd: here },
    )
    expect(answered.stderr).toBe('')
    expect(answered.stdout).toBe('5\n')
    expect(
        await Bun.file(
            buildFiles(`${here}/.abide`, 'web').compilation,
        ).exists(),
    ).toBe(false)
})

// 38.277 — A CALL THAT NAMES NO RUNNING APP BOOTS THE BUILD HERE, the one `--root` names, and is
// answered by it. THE REVERT: send to `localhost:3000` in `sending` where nothing was reached, as
// before; nothing answers there, and the call exits 1 on a refused connection.
test('a call naming no running app is answered by the build booted here — 38.277', async () => {
    const env: Record<string, string | undefined> = { ...process.env }
    delete env.PORT
    delete env.ABIDE_URL
    const answered = await spawned(
        ['bun', BIN, 'call', '--root', rootedApp(), 'things/add', 'a=2', 'b=3'],
        { env },
    )
    expect(answered.stdout).toBe('5\n')
    expect(answered.exitCode).toBe(0)
})

// 38.279 — `--url` GIVEN NO VALUE IS `ABIDE_URL`, at the end of the line or before another flag, and is
// refused naming it where none is set. THE REVERT: drop `withBareUrl` from `runCommands`; the parser
// refuses `--url` with no argument, and the first call exits 1.
test('--url given no value names ABIDE_URL — 38.279', async () => {
    const env: Record<string, string | undefined> = { ...process.env }
    delete env.ABIDE_URL
    // FROM NO APP'S DIRECTORY, so `ABIDE_URL` is the environment's alone: in an app's, it is what the
    // app configures (the test below).
    const call = (words: string[], appUrl: string | undefined) =>
        spawned(['bun', BIN, 'call', ...words], {
            cwd: tmpdir(),
            env: appUrl === undefined ? env : { ...env, ABIDE_URL: appUrl },
        })
    const last = await call(['things/add', 'a=2', 'b=3', '--url'], base)
    expect(last.stderr).toBe('')
    expect(last.stdout).toBe('5\n')
    const beforeFlag = await call(
        ['things/echo', 'id=1', '--url', '--method', 'GET'],
        base,
    )
    expect(JSON.parse(beforeFlag.stdout)).toEqual({ id: '1' })
    const unset = await call(['things/add', 'a=2', '--url'], undefined)
    expect(unset.exitCode).toBe(1)
    expect(unset.stderr).toContain('--url given no value names ABIDE_URL')
})

// 38.279 — `ABIDE_URL` AS THE APP CONFIGURES IT: an `onConfig` default reaches a bare `--url` as the
// environment does. THE REVERT: read `process.env.ABIDE_URL` in `reached`; the default is never read and
// the call is refused naming ABIDE_URL.
test("a bare --url reads ABIDE_URL from the app's onConfig defaults — 38.279", async () => {
    const env: Record<string, string | undefined> = { ...process.env }
    delete env.ABIDE_URL
    const root = temporaryModule({
        'package.json': JSON.stringify({ name: 'configured', type: 'module' }),
        'src/index.abide': `<script server>
import { onConfig } from '@abide/abide/server'
onConfig(() => ({ ABIDE_URL: '${base}' }))
</script>
<main>home</main>`,
    })
    const call = await spawned(
        [
            'bun',
            BIN,
            'call',
            '--root',
            `${root}/src`,
            'things/add',
            'a=2',
            'b=3',
            '--url',
        ],
        { env },
    )
    expect(call.stderr).not.toContain('ABIDE_URL')
    expect(call.stdout).toBe('5\n')
})

// 38.278 — A SPLIT APP'S COMMAND LINE REFUSES THE OTHER BUILD'S SERVER, by the build its health
// account names (25.6), and talks to its own. An app with a page in `macos/` is split. THE REVERT:
// drop the `app.split` check from `reached`; the native build's call reaches the web server and
// exits 0.
test("a split app's command refuses a server of the other build — 38.278", async () => {
    using server = Bun.serve({
        port: 0,
        fetch: (request) =>
            new URL(request.url).pathname === '/__abide/health'
                ? Response.json({ build: 'web' })
                : Response.json('answered'),
    })
    const split = temporaryModule({
        'package.json': JSON.stringify({ name: 'split', type: 'module' }),
        'src/index.abide': '<main>home</main>',
        'src/macos/studio.abide': '<main>studio</main>',
    })
    const call = (...flags: string[]) =>
        spawned([
            'bun',
            BIN,
            'call',
            '--root',
            `${split}/src`,
            '--url',
            server.url.origin,
            'things/ping',
            ...flags,
        ])
    const native = await call()
    expect(native.exitCode).toBe(1)
    expect(native.stderr).toContain('serves the web build')
    expect(native.stderr).toContain('38.278')
    const web = await call('--web')
    expect(web.stderr).toBe('')
    expect(web.stdout.trim()).toBe('"answered"')
})

// 44.126 — THE APP'S `mcp` RELAYS NOTHING TO THE APP'S OWN BRIDGE, which runs Claude Code naming the
// app, and gives its turns the app's tools already. THE REVERT: drop the check from `mcp`; it boots
// the app and says nothing of 44.126.
test("mcp under the app's own bridge relays nothing — 44.126", async () => {
    const answered = await spawned(['bun', BIN, 'mcp', '--root', rootedApp()], {
        env: { ...process.env, ABIDE_OWN_BRIDGE_APP: 'fixture' },
    })
    expect(answered.exitCode).toBe(0)
    expect(answered.stdout).toBe('')
    expect(answered.stderr).toContain('RULEBOOK 44.126')
})

// 38.9, 38.111 — the document from the running app, printed rather than served.
test('openapi prints the document the app serves — 38.9, 38.111', async () => {
    const printed = await spawned(['bun', BIN, 'openapi', '--url', base])
    expect(printed.exitCode).toBe(0)
    const document = JSON.parse(printed.stdout) as {
        paths: Record<string, unknown>
    }
    expect(Object.keys(document.paths)).toContain('/things/echo')
})

// 38.25 — `--root` IS THE APP FOR EVERY PART OF A COMMAND, run from inside another package. THE
// REVERT: announce the package found under the working directory rather than the one `--root`
// found; the banner names `elsewhere`, the package the shell stood in.
test('abide --root announces the app it serves, wherever it is run — 38.25, 38.6', async () => {
    const here = temporaryModule({ 'package.json': '{"name":"elsewhere"}' })
    const server = Bun.spawn(
        ['bun', BIN, '--root', rootedApp(), '--port', '0'],
        { cwd: here, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    )
    let printed = ''
    try {
        for await (const chunk of server.stdout) {
            printed += new TextDecoder().decode(chunk)
            if (printed.includes('http://')) break
        }
    } finally {
        server.kill('SIGKILL')
    }
    expect(printed).toContain('fixture')
    expect(printed).not.toContain('elsewhere')
})

// 38.9, 38.25 — WITH NO `--url`, THE APP `--root` NAMES is booted here, not the one the shell
// stands in. THE REVERT: boot what `createApp` finds under the working directory; there is none,
// and the command exits 1 with "createApp found no app". 38.110, 38.111 — the app is unbuilt, so
// it is built first. THE REVERT: say the build's summary on stdout; the document no longer parses.
test('openapi --root boots the app it names and prints its document — 38.9, 38.25, 38.110, 38.111', async () => {
    const here = temporaryModule({ 'package.json': '{"name":"elsewhere"}' })
    const printed = await spawned(
        ['bun', BIN, 'openapi', '--root', rootedApp()],
        { cwd: here },
    )
    expect(printed.exitCode).toBe(0)
    const document = JSON.parse(printed.stdout) as {
        paths: Record<string, unknown>
    }
    expect(Object.keys(document.paths)).toContain('/things/echo')
})

// 38.9, 38.13 — THE MCP BRIDGE OVER STDIO: a line in is a message, a line out is its answer.
test('mcp bridges stdio to the app — 38.13', async () => {
    const bridge = Bun.spawn(['bun', BIN, 'mcp', '--url', base], {
        stdin: 'pipe',
        stdout: 'pipe',
    })
    bridge.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`,
    )
    bridge.stdin.flush()
    const reader = (bridge.stdout as ReadableStream<Uint8Array>).getReader()
    let seen = ''
    while (!seen.includes('\n'))
        seen += new TextDecoder().decode((await reader.read()).value)
    bridge.kill()
    const answer = JSON.parse(seen.trim()) as {
        result: { tools: { name: string }[] }
    }
    expect(answer.result.tools.map((tool) => tool.name)).toContain(
        'post_things_add',
    )
})
