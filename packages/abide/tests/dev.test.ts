// 38.4 — `abide dev`, end to end: the command is spawned, a browser's worth of requests are made
// against it, and the project is EDITED underneath it. The edit is the whole point — every other
// arm of this file would pass against a served build with a watcher bolted on, and what the clause
// asks for is that the app a reader gets after a save is the app the source now says.
//
// THE SERVER IS A SUBPROCESS for `serve.test.ts`'s reasons: `bunfig.toml` preloads happy-dom over
// every test file, `Bun.serve` refuses a `Response` it did not define, and the command a host
// runs is the more honest arm anyway. `Bun.fetch` for the same clobbering on the other side.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { config, dataDirectory, invalidateConfig } from '#server/config.ts'
import { DEFAULT_PORT } from '#server/DEFAULT_PORT.ts'
import { decodeMappings, segmentAt } from '#server/sourceMappings.ts'
import { isDev } from '#shared/isDev.ts'

import { addressOf, BIN } from './builtApp.ts'
import { HANG_MILLISECONDS } from './HANG_MILLISECONDS.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const HOME = `<script>
import { reactive } from '@abide/abide'
import '#src/lib/home.css'

let count = reactive(0)
</script>

<head><title>Home</title></head>
<main id="home"><h1>Home</h1><p id="n">{count}</p></main>`

const PACKAGE = JSON.stringify({
    name: 'dev-fixture',
    type: 'module',
    imports: {
        '#src/*': './*',
    },
})

// A SEAM WRITTEN THE WAY AN APP WRITES IT: extensionless, which is the spelling only the second
// target of the manifest's `imports` answers.
const SEAM_PAGE = `<script>
import { greeting } from '#src/lib/greeting'
</script>

<main id="seam">{greeting()}</main>`

const TSCONFIG = JSON.stringify({
    compilerOptions: {
        strict: true,
        target: 'esnext',
        module: 'preserve',
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        types: [],
    },
    include: ['**/*'],
})

let server: Bun.Subprocess | undefined
// What the server and its worker have written to stderr so far, read as it arrives.
let serverSaid = ''
let base = ''
let app = ''

beforeAll(async () => {
    app = temporaryModule({
        'index.abide': HOME,
        'seam/index.abide': SEAM_PAGE,
        'lib/greeting.ts':
            "export function greeting(): string {\n    return 'from the shared seam'\n}\n",
        // 36.14 — a URL naming a public file, left as its address rather than resolved on disk.
        'lib/home.css':
            ".fixture-sheet-was-imported { color: red }\n.fixture-uses-public { background: url('/robots.txt') }",
        // 38.19 — IN THE SOURCE TREE AND NOWHERE ELSE. Nothing copies this anywhere, because
        // nothing builds: an address answering it is the clause and a stale copy cannot pass it.
        'public/robots.txt': 'User-agent: *\nAllow: /\n',
        // A COUNT A RESTART WOULD RESET, so surviving is told apart from being replaced (37.9, 38.41).
        'lib/served.ts':
            'let served = 0\nexport function serve(): number {\n    served += 1\n    return served\n}\n',
        'served/index.abide': `<script>
import { serve } from '#src/lib/served'

const served = serve()
</script>

<main id="served">{served}</main>`,
        'orphan/index.abide': `<script>
Promise.reject(new Error('nobody awaited this'))
</script>

<main id="orphan">orphaned</main>`,
        // A HANDLER TREE FROM THE START, so a handler saved later lands in a directory the checker
        // already knows.
        'present/present.rpc.ts':
            "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 'here')\n",
        // 38.4 — an extensionless RELATIVE import out of a server block, which the runtime takes
        // itself rather than through dev's plugin. A private handler (16.70), so the module that
        // imports is the compiled `.abide`'s.
        'relative/index.abide':
            "<script server>\nimport { greeting } from '../lib/greeting'\n\nexport const hello = () => greeting()\n</script>\n",
        // 38.97 — a stack read on the server, and a line the browser's map places.
        'mapped/index.abide': `<script server>
export const where = () => new Error('placed').stack ?? ''
</script>

<script>
const marker = 'mapped-marker'
</script>

<main id="mapped">{marker}</main>`,
        'exit/index.abide': `<script>
process.exit(3)
</script>

<main id="exit"/>`,
        // 38.324 — `isDev()`, read by the worker's server and written into the page's bundle.
        'devmode/index.abide': `<script>
import { isDev } from '@abide/abide'
</script>

<p>dev is {String(isDev())}</p>`,
        'isDev.rpc.ts':
            "import { isDev } from '@abide/abide'\nimport { rpc } from '@abide/abide/server'\n\nexport default rpc(() => isDev())\n",
        // 22.12 — where a call came from, which only the listener's process can see.
        'whereFrom.rpc.ts':
            "import { request, rpc } from '@abide/abide/server'\n\nexport default rpc(() => request.ip())\n",
        'package.json': PACKAGE,
        'tsconfig.json': TSCONFIG,
    })
    // 38.136 — on the loopback interface alone.
    server = Bun.spawn(
        [
            'bun',
            BIN,
            'dev',
            '--root',
            app,
            '--port',
            '0',
            '--hostname',
            '127.0.0.1',
        ],
        { stdout: 'pipe', stderr: 'pipe' },
    )
    const decoder = new TextDecoder()
    const stderr = server.stderr as ReadableStream<Uint8Array>
    const told = (async () => {
        for await (const chunk of stderr) serverSaid += decoder.decode(chunk)
        return serverSaid
    })()
    base = await addressOf(server, () => told)
})

afterAll(() => {
    server?.kill()
    removeTemporaryModules()
})

// A save, and the first answer that carries it. The watcher settles before it replaces the
// worker, so the poll is what the browser's own reload does — and a timeout here is the failure
// rather than a flake, since nothing else in the loop is timing-dependent.
async function save(name: string, text: string): Promise<void> {
    await Bun.write(`${app}/${name}`, text)
}

async function waitFor(
    address: string,
    holds: (body: string) => boolean,
): Promise<string> {
    return await waitUntil(
        async () => await received(await Bun.fetch(address)),
        holds,
        address,
    )
}

// WHAT ARRIVED, where a body can end in an error: one a reload cut short does (38.37), with what
// broke streamed ahead of the error — which is what a browser shows.
async function received(response: Response): Promise<string> {
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let text = ''
    try {
        for (;;) {
            const { done, value } = await reader.read()
            if (done) return text
            text += decoder.decode(value, { stream: true })
        }
    } catch {
        return text
    }
}

async function waitUntil(
    read: () => Promise<string>,
    holds: (body: string) => boolean,
    what: string,
): Promise<string> {
    const until = Date.now() + HANG_MILLISECONDS
    let last = ''
    while (Date.now() < until) {
        last = await read()
        if (holds(last)) return last
        await Bun.sleep(50)
    }
    throw new Error(`${what} never satisfied the test: ${last}`)
}

// THE PAGE'S OWN CHUNK, which is where its markup is: the table's loaders are dynamic imports so
// a destination stays off the entry's bytes (30.11), and an assertion against `entry.js` reads a
// module the page's markup was never in. Named by the home document's own preload (38.28) rather
// than by the entry's first loader, which is whichever page the bundler listed first.
async function pageChunk(): Promise<string> {
    const home = await (await Bun.fetch(`${base}/`)).text()
    const found = /\/(index\.client-[^"]+\.js)"/.exec(home)
    if (found === null) return home
    return await (
        await Bun.fetch(`${base}/__abide/client/${found[1] as string}`)
    ).text()
}

// Every file under the app, so "writes nothing to disk" is asserted against the whole tree rather
// than against the one directory a build happens to use.
function tree(): string[] {
    return [
        ...new Bun.Glob('**/*').scanSync({ cwd: app, onlyFiles: true }),
    ].sort()
}

test('a page is painted by the command with no build in front of it — 38.4', async () => {
    const response = await Bun.fetch(`${base}/`)
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain('<main id="home"><h1>Home</h1>')
    expect(html).toContain('<title>Home</title>')
    // The shell is the app's, not a document the command invented.
    expect(html).toContain('<meta charset="utf-8">')
})

// 41.1 — A PAGE IS BUILT WHOLE BEFORE IT IS SENT, so it goes out with its length even through the
// worker's chunk-by-chunk relay (38.35). THE REVERT: drop the `content-length` `answerRequest` sets on a
// page, or send the body after its head rather than with it in `answerAsk`; either way it goes out
// chunked, with no length.
test('a page arrives with its length rather than chunked — 41.1', async () => {
    const response = await Bun.fetch(`${base}/`)
    const body = new Uint8Array(await response.arrayBuffer())
    expect(response.headers.get('transfer-encoding')).toBeNull()
    expect(response.headers.get('content-length')).toBe(String(body.byteLength))
})

// AN EXTENSIONLESS SEAM IMPORT RESOLVES UNDER DEV AS IT DOES IN A BUILD. The runtime takes a `#`
// specifier from a compiled module as an exact file, so `#src/lib/greeting` found nothing and the
// page was the error document — while `abide build`, whose bundler probes, served it.
//
// THE REVERT: drop `withSeamsResolved` from the dev plugin's `onLoad`; the page answers the error
// document naming `#shared`.
test('a page importing an extensionless seam is painted — 38.4', async () => {
    const html = await (await Bun.fetch(`${base}/seam`)).text()
    expect(html).toContain('<main id="seam">from the shared seam</main>')
})

// 34.14 — RESOLVED FROM THE FILE THAT WROTE IT, the compiled module being served at the `.abide`'s
// own path (`abideModules`). THE REVERT: serve a component module at a path of its own below
// `__abide`; the relative import resolves from there, and the whole app answers dev's failure page.
test('a server block importing an extensionless relative module answers — 38.4', async () => {
    const answer = await Bun.fetch(
        `${base}/__abide/handlers/relative/index/hello`,
    )
    expect(await answer.text()).toContain('from the shared seam')
})

// 38.97 — A FRAME IN A COMPILED MODULE NAMES THE `.abide`, at the line and column the `new Error` is
// written on. THE REVERT: `installSourceMaps` out of `serveCompilation`; the frame names
// `__abide/mapped/index.ts`. Read a call site's column as counting from 0 and it names `:2:31`.
test('a stack read on the server names the .abide line — 38.97', async () => {
    const stack = await (
        await Bun.fetch(`${base}/__abide/handlers/mapped/index/where`)
    ).text()
    expect(stack).toMatch(/mapped\/index\.abide:2:32\b/)
})

// 38.97 — THE BROWSER'S MAP READS THE `.abide`: the chunk's position of the script's own line is
// placed on it. THE REVERT: drop `withAbideSources` from `bundleInMemory`; the map places it in
// the compiled `index.client.ts`.
test("a client chunk's source map places a script line in the .abide — 38.97", async () => {
    const html = await (await Bun.fetch(`${base}/mapped`)).text()
    let placed = ''
    for (const chunk of new Set(html.match(/\/__abide\/client\/[^"]+\.js/g))) {
        const lines = (await (await Bun.fetch(`${base}${chunk}`)).text()).split(
            '\n',
        )
        const line = lines.findIndex((text) => text.includes('mapped-marker'))
        if (line === -1) continue
        const map = await (await Bun.fetch(`${base}${chunk}.map`)).json()
        const column = (lines[line] as string).indexOf('mapped-marker')
        const segment = segmentAt(decodeMappings(map.mappings), line, column)
        if (segment !== undefined)
            placed = `${map.sources[segment[1]]}:${segment[2] + 1}`
    }
    expect(placed).toEndWith('mapped/index.abide:6')
})

// 16.28, 34.19 — THE MAP CARRIES THE `.abide` WITHOUT ITS SERVER BLOCK: it is served to a browser.
// THE REVERT: list the `.abide`'s text whole in `withAbideSources`; the handler's body is in it.
test("a client chunk's source map carries none of a server block — 16.28, 34.19", async () => {
    const html = await (await Bun.fetch(`${base}/mapped`)).text()
    let listed = ''
    for (const chunk of new Set(html.match(/\/__abide\/client\/[^"]+\.js/g))) {
        const map = await (await Bun.fetch(`${base}${chunk}.map`)).json()
        for (const text of map.sourcesContent ?? []) listed += text ?? ''
    }
    expect(listed).toContain("const marker = 'mapped-marker'")
    expect(listed).not.toContain("new Error('placed')")
})

// 28.4 IN DEV — THE DOCUMENT NAMES THE APP its configuration resolved, as a served build's does: dev
// read its sources before the boot resolved the configuration and named every document `app`.
// THE REVERT: read `appSources` ahead of `bootApp` in `devWorker`'s `open`; the meta says `app`.
test('a dev document carries the app name its configuration resolved — 28.4', async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    expect(html).toContain('<meta name="abide-app" content="dev-fixture">')
})

// 8.29 — THE DOCUMENT NAMES THE APP'S PACKAGE, which a browser's stores key their values under.
// THE REVERT: drop the `PACKAGE_META` tag from `clientTags`; the document carries none.
test('a document carries the package name its stores keep values under — 8.29', async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    expect(html).toContain('<meta name="abide-package" content="dev-fixture">')
})

// 45.1, 45.9 — DEV REGISTERS NOTHING, `ABIDE_OFFLINE` on or not: no tag for the
// browser to register by, and the removing worker for one a served build left on this origin.
// THE REVERT: `offline: true` on dev's client lane in `devWorker`; the tag is written and the worker
// saves the dev bundle.
test('a dev page registers no worker, and the worker address removes one — 45.1, 45.9', async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    const script = await (await Bun.fetch(`${base}/__abide/worker.js`)).text()
    expect(
        `tag ${html.includes('name="abide-offline"')}, saving ${script.includes('const FILES')}, removing ${script.includes('unregister')}`,
    ).toBe('tag false, saving false, removing true')
})

// 38.16 — IN MEMORY, AND NAMED BY ITS SOURCE. `entry.js` rather than a content hash is what makes
// a stack trace name the module the author wrote, and it is the one place dev parts company with
// 38.5's hashed chunks on purpose.
test('the client is built into memory and answered under the bundle address — 38.16, 38.20', async () => {
    const entry = await Bun.fetch(`${base}/__abide/client/entry.js`)
    expect(entry.status).toBe(200)
    const text = await entry.text()
    expect(text).toContain('startRouter')
    // UNMINIFIED, asserted as a name a minifier takes: the clause is about what an author can
    // read in a debugger, and a byte count would pass on a whitespace difference.
    expect(text).toContain('hydrate')

    const sheet = await Bun.fetch(`${base}/__abide/client/entry.css`)
    expect(sheet.status).toBe(200)
    const styles = await sheet.text()
    expect(styles).toContain('.fixture-sheet-was-imported')
    // 36.14. THE REVERT: drop `external` from `bundleInMemory` and the bundle fails, so there is
    // no stylesheet to read at all. Relative to the sheet (16.10), read as the browser reads it.
    const named = /url\(["']?([^"')]+)/.exec(styles)?.[1] as string
    expect(new URL(named, sheet.url).pathname).toBe('/robots.txt')
})

// 38.28 IN DEV TOO, where the manifest is keyed off the plugin's namespace rather than a path on
// disk — a key that misses reads as a route with nothing to preload, and the page still hydrates.
// THE REVERT: drop the namespace strip from `manifestOf` and no chunk carries the page.
test('the document preloads the chunk its own page is in — 38.28', async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    const head = html.slice(0, html.indexOf('<body>'))
    const preloaded: string[] = []
    for (const match of head.matchAll(
        /<link rel="modulepreload" href="\/__abide\/client\/([^"]+)">/g,
    ))
        preloaded.push(match[1] as string)
    const bodies: string[] = []
    for (const chunk of preloaded)
        bodies.push(
            await (await Bun.fetch(`${base}/__abide/client/${chunk}`)).text(),
        )
    expect(bodies.some((body) => body.includes('id="home"'))).toBe(true)
})

// THE REVERT: hand `Bun.build` an `outdir` and this reports the tree it left behind. Nothing a
// reader sees moves — the same bundle is served either way — which is why it is asserted.
test('the command writes nothing to disk — 38.16', async () => {
    const before = tree()
    await Bun.fetch(`${base}/`)
    await Bun.fetch(`${base}/__abide/client/entry.js`)
    expect(tree()).toEqual(before)
    expect(before.some((name) => name.startsWith('.abide/'))).toBe(false)
    expect(before.some((name) => name.includes('__abide'))).toBe(false)
})

test('a file under public is answered out of the source tree — 38.19', async () => {
    const robots = await Bun.fetch(`${base}/robots.txt`)
    expect(robots.status).toBe(200)
    expect(await robots.text()).toBe('User-agent: *\nAllow: /\n')
})

// 38.17 — SERVED BY THE DEV WORKER, which is what its address says: it is not in the bundle, it
// is not in the app, and it reaches a document whose bundle failed to build.
test('the document loads a reload client the worker serves — 38.17', async () => {
    const html = await (await Bun.fetch(`${base}/`)).text()
    expect(html).toContain(
        '<script type="module" src="/__abide/dev/client.js"></script>',
    )
    const client = await Bun.fetch(`${base}/__abide/dev/client.js`)
    expect(client.status).toBe(200)
    expect(await client.text()).toContain('WebSocket')
})

// 38.261 — THE LAUNCHER PAGE, AS `abide dev` ANSWERS IT, for `--macos`'s Disconnect to show: the
// fixture has no `launcher.abide`, so abide's own, each form leading back to the app rather than
// starting one, under the name of the dev app of its own 38.276 makes it. Without a window there is
// no credential to hand, so its address answers nothing. THE REVERT: drop the `DEV_LAUNCHER_ADDRESS` arm of the worker's `framework`; the page is a 404.
test('the launcher page is answered, and its forms lead back to the app — 38.261', async () => {
    const page = await Bun.fetch(`${base}/__abide/dev/launcher`)
    const html = await page.text()
    const back = await Bun.fetch(`${base}/__abide/dev/window/open`, {
        method: 'POST',
        redirect: 'manual',
    })
    const handed = await Bun.fetch(`${base}/__abide/dev/window/`, {
        redirect: 'manual',
    })
    expect({
        status: page.status,
        name: html.includes('<title>dev-fixture Web Dev</title>'),
        start: html.includes('action="/__abide/dev/window/open"'),
        back: [back.status, back.headers.get('location')],
        handed: [handed.status, handed.headers.get('set-cookie')],
    }).toEqual({
        status: 200,
        name: true,
        start: true,
        back: [303, '/'],
        handed: [404, null],
    })
})

// THE CLAUSE ITSELF. Everything above holds for a server that read the project once.
test('a save reaches the next request — 38.4, 38.15', async () => {
    await save('index.abide', HOME.replace('<h1>Home</h1>', '<h1>Saved</h1>'))
    expect(
        await waitFor(`${base}/`, (body) => body.includes('Saved')),
    ).toContain('<h1>Saved</h1>')

    // AND THE BUNDLE IS THE NEW ONE TOO. The document and the bundle are built by the same
    // worker, so a reload that served new markup against a stale bundle is a hydration mismatch
    // on every page — and the markup arm alone cannot see it.
    await waitUntil(pageChunk, (body) => body.includes('Saved'), 'the bundle')
    await save('index.abide', HOME)
    await waitFor(`${base}/`, (body) => body.includes('Home'))
})

// THE CHECKER IS KEPT ACROSS SAVES, so what a page's names ARE can be decided by a file the
// compiler never writes: `total` below is static until a save to a plain `.ts` makes it a
// `Reactive`, and a page reading it has to be compiled against the new type — a checker answering
// from what it cached at boot paints the reactive as though it were the value.
//
// THE REVERT: drop the `session.edited(…)` call in `AppChecker.current` and the second
// wait times out on a page painting the reactive's own function source where its 8 was due.
test('an edit to a plain .ts reaches the types the next compile reads — 31.3, 38.4', async () => {
    const reading = HOME.replace(
        'let count = reactive(0)',
        "import { total } from '#src/lib/total.ts'\nlet count = reactive(0)\nlet shown = total",
    ).replace('<h1>Home</h1>', '<h1>Home</h1><p id="total">{shown}</p>')
    await save('lib/total.ts', 'export const total = 7\n')
    await save('index.abide', reading)
    await waitFor(`${base}/`, (body) => body.includes('<p id="total">7</p>'))

    await save(
        'lib/total.ts',
        "import { reactive } from '@abide/abide'\nexport const total = reactive(8)\n",
    )
    expect(
        await waitFor(`${base}/`, (body) =>
            body.includes('<p id="total">8</p>'),
        ),
    ).toContain('<p id="total">8</p>')

    // ONE SAVE TO PUT IT BACK, and `total.ts` left where it is: a second event here can land after
    // the wait below is satisfied, and the reload it starts is the next test's socket refused.
    await save('index.abide', HOME)
    await waitFor(`${base}/`, (body) => !body.includes('id="total"'))
})

// 38.15 — THE FORCE-CLOSE, which is the whole reload protocol: nothing is sent over this socket
// and its LIFE is the message. THE REVERT: drop the `terminate` loop from `replace` and the
// socket stays open across the save, so a browser waits for a reload that never comes.
test('a live socket is force-closed when the worker is replaced — 38.15', async () => {
    const socket = new WebSocket(`${base.replace('http', 'ws')}/__abide/dev`)
    await new Promise<void>((resolve, reject) => {
        socket.addEventListener('open', () => {
            resolve()
        })
        socket.addEventListener('error', () => {
            reject(new Error('the dev socket refused the upgrade'))
        })
    })

    const closed = new Promise<void>((resolve) => {
        socket.addEventListener('close', () => {
            resolve()
        })
    })
    await save('index.abide', HOME)
    await closed
})

// 38.4 — KEEP THE APP UP. A source that does not compile is the common case in a dev loop, and a
// command that exits on one is a command an author restarts by hand every time they typo.
test('a source that does not compile keeps the server up — 38.4', async () => {
    await save('index.abide', '<script>\nlet x = (\n</script>\n<main/>')
    const failed = await waitFor(`${base}/`, (body) =>
        body.includes('abide dev'),
    )
    expect(failed).toContain('abide dev')

    await save('index.abide', HOME)
    expect(
        await waitFor(`${base}/`, (body) => body.includes('Home')),
    ).toContain('<h1>Home</h1>')
})

// 38.14 — AN IMPORT SAVED BEFORE ITS MODULE EXISTS recovers once the module does. Bun's resolver
// remembers a file it failed to find for the life of the process, so while the app was a worker
// thread every reload inherited the miss and the page stayed broken until the command restarted.
// THE REVERT: hold the app in a `Worker` again; the last wait times out on the failure document.
test('an import saved before its module exists recovers when the module is written — 38.14', async () => {
    // A HANDLER, which the app imports at boot and bun resolves itself — the shape that met it: a
    // compiled page's imports go through abide's plugin, which asks the disk every time.
    await save(
        'present/readLate.rpc.ts',
        "import { rpc } from '@abide/abide/server'\nimport { late } from '#src/lib/late'\n\nexport default rpc(() => late)\n",
    )
    expect(
        await waitFor(`${base}/present/readLate`, (body) =>
            body.includes('Cannot find'),
        ),
    ).toContain('Cannot find')
    await save('lib/late.ts', "export const late = 'arrived'\n")
    expect(
        await waitFor(`${base}/present/readLate`, (body) =>
            body.includes('arrived'),
        ),
    ).toBe('"arrived"')
})

// A SECOND APP, AND IT EARNS THE SECOND BOOT: a client build that fails cannot be provoked in an
// app whose pages all resolve, and the failure has to be there at BOOT for the clause to be about
// the server staying up rather than about a reload recovering.
let broken: Bun.Subprocess | undefined
let brokenBase = ''

beforeAll(async () => {
    const dir = temporaryModule({
        'index.abide': HOME,
        'seam/index.abide': SEAM_PAGE,
        'lib/greeting.ts':
            "export function greeting(): string {\n    return 'from the shared seam'\n}\n",
        // THE BROWSER GRAPH ALONE. A route's module is imported lazily on the server, so this
        // page is never loaded by the arm below — and the bundler follows every dynamic import
        // in the table, so the bundle it builds is the thing that fails.
        'broken/index.abide': `<script>
import '#src/lib/nothing-is-here.css'
</script>

<main id="broken"/>`,
        'lib/home.css': '.fixture-sheet-was-imported { color: red }',
        'package.json': PACKAGE,
        'tsconfig.json': TSCONFIG,
    })
    broken = Bun.spawn(['bun', BIN, 'dev', '--root', dir, '--port', '0'], {
        stdout: 'pipe',
        stderr: 'pipe',
    })
    brokenBase = await addressOf(broken)
})

afterAll(() => {
    broken?.kill()
})

// THE REVERT: throw on `built.success === false` in `bundleInMemory` — the way `abide build` does
// — and the command dies at boot, so this test has no server to ask.
// THE REVERT: drop `keepServing()` from the worker; bun ends it, 38.41 replaces it, and the count
// reads 1 where it should read `count + 1`.
//
// SEQUENCED BY WHICH POLICY SPOKE, not by the rejection being printed. bun's own default prints the
// rejection and ends the process a turn or more LATER, so a request sent on the printed line is
// still answered by the worker that is about to die — sequenced that way the revert read
// `count + 1` too. Each arm says something only it says: the lifecycle log is `keepServing`'s
// report (37.8), and the listener's restart line comes after bun's exit.
const REPORTED = /abide:lifecycle[^\n]*nobody awaited this/
const RESTARTED = 'the app exited, so it was restarted'
test('a rejection nobody awaited neither ends the app nor loses its state — 37.8, 37.9', async () => {
    const before = await received(await Bun.fetch(`${base}/served`))
    const count = Number(/<main id="served">(\d+)/.exec(before)?.[1])
    const restartsBefore = serverSaid.split(RESTARTED).length
    expect(await received(await Bun.fetch(`${base}/orphan`))).toContain(
        'orphaned',
    )
    await waitUntil(
        async () => serverSaid,
        (said) =>
            REPORTED.test(said) ||
            said.split(RESTARTED).length > restartsBefore,
        'the rejection reported, or the app restarted',
    )
    expect(await received(await Bun.fetch(`${base}/served`))).toContain(
        `<main id="served">${count + 1}</main>`,
    )
    expect(serverSaid).toMatch(REPORTED)
})

// THE REVERT: drop the worker's `close` listener in `serveDev`; the request is never answered and
// every one after it hangs.
test('an app that exits is restarted, and the request it held is answered — 38.41', async () => {
    // The head goes out before setup runs, so what the exit leaves is a body that ends rather than
    // one that never does.
    await received(await Bun.fetch(`${base}/exit`))
    expect(
        await waitFor(`${base}/`, (body) => body.includes('Home')),
    ).toContain('<h1>Home</h1>')
})

// THE REVERT: drop the arm of the worker's `onExit` in `serveDev` for a worker that was never ready;
// one that dies as it loads is opened again at once, dies the same way, and the restart line repeats
// for as long as the source says the same thing — every reload client reloading with it.
const DIED = 'the app exited before it was ready'
test('an app that dies before it is ready waits for a save, and says why meanwhile — 38.41', async () => {
    const diedBefore = serverSaid.split(DIED).length
    const restartsBefore = serverSaid.split(RESTARTED).length
    await save(
        'dies/dies.rpc.ts',
        "import { rpc } from '@abide/abide/server'\n\nprocess.exit(4)\n\nexport default rpc(() => 'dies')\n",
    )
    expect(await waitFor(`${base}/`, (body) => body.includes(DIED))).toContain(
        DIED,
    )
    // Long enough for a loop to have gone round many times.
    await Bun.sleep(1500)
    expect(serverSaid.split(DIED).length).toBe(diedBefore + 1)
    expect(serverSaid.split(RESTARTED).length).toBe(restartsBefore)
    await save(
        'dies/dies.rpc.ts',
        "import { rpc } from '@abide/abide/server'\n\nexport default rpc(() => 'lives')\n",
    )
    expect(
        await waitFor(`${base}/`, (body) => body.includes('Home')),
    ).toContain('<h1>Home</h1>')
})

test('a client build that fails does not stop the server — 38.17', async () => {
    const response = await Bun.fetch(`${brokenBase}/`)
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain('<h1>Home</h1>')
    // NO TAG FOR A BUNDLE THAT IS NOT THERE. A `<script>` at a 404 is a console error standing in
    // for the build error the terminal carries.
    expect(html).not.toContain('/__abide/client/entry.js')
    // And the reload client is still there, which is 38.17's other half: the next save is what
    // fixes this, and a document with no reload client cannot receive it.
    expect(html).toContain('/__abide/dev/client.js')
})

// A THIRD APP, AND IT EARNS THE THIRD BOOT: the collision has to be there at BOOT, because what
// is being asked is whether the DEV lane refuses it at all — a reload recovering from one would
// be a different clause.
let colliding: Bun.Subprocess | undefined
let collidingBase = ''

beforeAll(async () => {
    const dir = temporaryModule({
        'index.abide': HOME,
        'seam/index.abide': SEAM_PAGE,
        'lib/greeting.ts':
            "export function greeting(): string {\n    return 'from the shared seam'\n}\n",
        'about/index.abide': '<main id="about">About</main>',
        // The file that shadows the page. `abide build` has refused this since the clause was
        // written; `abide dev` served it.
        'public/about': 'the file that shadows the page',
        'package.json': PACKAGE,
        'tsconfig.json': TSCONFIG,
    })
    colliding = Bun.spawn(['bun', BIN, 'dev', '--root', dir, '--port', '0'], {
        stdout: 'pipe',
        stderr: 'pipe',
    })
    collidingBase = await addressOf(colliding)
})

afterAll(() => {
    colliding?.kill()
})

// 36.12 IN THE DEV LANE. The clause was enforced inside `abide build`'s copy loop, so `abide dev`
// — which has no build step — checked nothing, while `answerRequest` answers a public file ahead
// of any route on the stated ground that a collision cannot exist at run time. 30.8 is what that
// breaks: the same address resolved to the PAGE under a served build and to the FILE under
// `abide dev`.
//
// THE REVERT: drop the `refuseAddressCollision` call in `compileApp`'s `emitApp` and this boots clean,
// after which `/about` answers 200 with `the file that shadows the page` — the page unreachable,
// in one lane only, and nothing said so.
test('a public file claiming a page address is refused by dev too — 36.12', async () => {
    const failed = await (await Bun.fetch(`${collidingBase}/about`)).text()
    // BOTH, which is the clause — and the same two halves `abide build` names.
    expect(failed).toContain('public/about')
    expect(failed).toContain('/about')
    expect(failed).toContain('36.12')
    // The address is NOT the file, which is the whole of what went wrong.
    expect(failed).not.toContain('the file that shadows the page')
})

// 3000 TAKEN, by this file where nothing else has it — a machine running something there already
// is the case the clauses are for, so either way the port is held while the command boots.
function holdPort(port: number): (() => void) | undefined {
    try {
        const held = Bun.listen({ hostname: '::', port, socket: { data() {} } })
        return () => held.stop(true)
    } catch {
        return undefined
    }
}

function withoutPort(): Record<string, string | undefined> {
    const env = { ...process.env }
    delete env.PORT
    return env
}

// THE REVERT: listen once on `options.port` as before; the command dies on EADDRINUSE and prints no
// address.
test('a dev server given no port takes the next free one from 3000 — 38.63', async () => {
    const release = holdPort(3000)
    const scanning = Bun.spawn(['bun', BIN, 'dev', '--root', app], {
        stdout: 'pipe',
        stderr: 'pipe',
        env: withoutPort(),
    })
    try {
        const port = Number(new URL(await addressOf(scanning)).port)
        expect(port).toBeGreaterThan(3000)
        expect(port).toBeLessThanOrEqual(3099)
    } finally {
        scanning.kill()
        release?.()
    }
})

// THE REVERT: drop the guard ahead of the scan; the command moves off the port it was given and
// prints an address.
test('a dev server given a taken port does not move off it — 38.64', async () => {
    const release = holdPort(3000)
    try {
        const pinned = await spawned(['bun', BIN, 'dev', '--root', app], {
            env: { ...withoutPort(), PORT: '3000' },
        })
        expect(pinned.exitCode).not.toBe(0)
        expect(pinned.stderr).toContain('EADDRINUSE')
    } finally {
        release?.()
    }
})

// 36.1 — `PORT` IS 3000 WHERE NOTHING NAMES ONE, AND THE FLAG OUTRANKS IT. `PORT` names a port this
// file holds, so a command that took it would die on EADDRINUSE (38.64); `--port 0` names any free
// one. THE REVERT: listen on `process.env.PORT` ahead of `options.port` in `serveDev`; the command
// exits on EADDRINUSE and prints no address. Default `DEFAULT_PORT` to 3001, and it reads 3001.
test('PORT defaults to 3000, and --port overrides it — 36.1', async () => {
    expect(DEFAULT_PORT).toBe(3000)
    const held = Bun.listen({ hostname: '::', port: 0, socket: { data() {} } })
    const flagged = Bun.spawn(
        ['bun', BIN, 'dev', '--root', app, '--port', '0'],
        {
            stdout: 'pipe',
            stderr: 'pipe',
            env: { ...withoutPort(), PORT: String(held.port) },
        },
    )
    try {
        const port = Number(new URL(await addressOf(flagged)).port)
        expect(port).toBeGreaterThan(0)
        expect(port).not.toBe(held.port)
    } finally {
        flagged.kill()
        held.stop(true)
    }
})

// 38.136 — `abide dev --hostname` LISTENS ON THAT INTERFACE ALONE, as a served build's does
// (`requestIp.test.ts`). THE REVERT: drop `hostname` from what `serveDev` hands `Bun.serve`; the
// address prints as `localhost` and the IPv6 loopback answers.
test('dev --hostname listens on the interface it names alone — 38.136', async () => {
    const at = new URL(base)
    expect(at.hostname).toBe('127.0.0.1')
    const elsewhere = await Bun.fetch(`http://[::1]:${at.port}/`).then(
        () => 'answered',
        () => 'refused',
    )
    expect(elsewhere).toBe('refused')
})

// 22.12 — THE PEER CROSSES TO THE WORKER WITH THE REQUEST, so a handler under `abide dev` reads what
// one under a served build does. THE REVERT: drop the `RECEIVED_FROM.set` from the worker's `fetch`;
// the call reads `'in-process'`.
test('request.ip answers the peer the listener received under dev — 22.12', async () => {
    const from = (await (
        await Bun.fetch(`${base}/whereFrom`)
    ).json()) as Record<string, unknown>
    expect([from.address, from.family, typeof from.port]).toEqual([
        '127.0.0.1',
        'IPv4',
        'number',
    ])
})

// 38.258 — `--headless` SEPARATES THE BUILD FROM THE WINDOW: the native build is served and no
// window process is spawned, so a test or a machine with no screen can serve what the window would
// show. Read off the process tree, since a window is a child of the command (38.262). THE REVERT:
// `windowed = options.native === true` in `serveDev`; the command spawns `devWindow.ts` once the
// app boots, and the list below holds one.
test('abide dev --macos --headless serves the native build and opens no window — 38.258', async () => {
    const native = temporaryModule({
        'src/index.abide': '<p>shared</p>\n',
        'src/macos/only.abide': '<p>native only</p>\n',
    })
    const dev = Bun.spawn(
        [
            'bun',
            BIN,
            'dev',
            '--root',
            `${native}/src`,
            '--macos',
            '--headless',
            '--port',
            '0',
        ],
        { stdout: 'pipe', stderr: 'pipe' },
    )
    try {
        const origin = await addressOf(dev)
        const page = await Bun.fetch(`${origin}/only`)
        expect([
            page.status,
            (await page.text()).includes('native only'),
        ]).toEqual([200, true])
        const tree = await spawned(['ps', '-A', '-o', 'ppid=,command='])
        const windows: string[] = []
        for (const line of tree.stdout.split('\n')) {
            const [parent, ...command] = line.trim().split(/\s+/)
            if (
                Number(parent) === dev.pid &&
                command.join(' ').includes('devWindow.ts')
            )
                windows.push(line.trim())
        }
        expect(windows).toEqual([])
    } finally {
        dev.kill()
    }
})

// 38.275 — WITH NEITHER FLAG, EVERY BUILD THE APP HAS, each from its own worker on its own port: the
// web build's, which has no native page, and the native build's above it, which has. 38.276 — each
// build as an app of its own, whose data is neither the installed app's nor the other build's.
// THE REVERT: serve `builds.slice(0, 1)` in `dev`; one address is printed. Drop `ABIDE_DEV` from the
// worker's environment in `serveDev`; the native build's `ABIDE_DATA_DIR` is the installed app's.
// Give the web build no suffix in `ownName`; its `ABIDE_DATA_DIR` is the installed app's.
test('abide dev serves each build on its own port, each as an app of its own — 38.275, 38.276', async () => {
    const both = temporaryModule({
        'package.json': JSON.stringify({ name: 'devboth', type: 'module' }),
        'src/index.abide': '<p>shared</p>\n',
        'src/macos/only.abide': '<p>native only</p>\n',
        'src/macos/dataDir.rpc.ts':
            "import { config, rpc } from '@abide/abide/server'\n\nexport default rpc(() => config.get().ABIDE_DATA_DIR as string)\n",
        'src/linux/linuxDataDir.rpc.ts':
            "import { config, rpc } from '@abide/abide/server'\n\nexport default rpc(() => config.get().ABIDE_DATA_DIR as string)\n",
        'src/web/webDataDir.rpc.ts':
            "import { config, rpc } from '@abide/abide/server'\n\nexport default rpc(() => config.get().ABIDE_DATA_DIR as string)\n",
    })
    const { dev, origins } = await bothBuilds(`${both}/src`, {}, 3)
    try {
        const [web, native, linux] = origins.map(
            (line) => line.split(' ')[2] as string,
        )
        const status = async (origin: string | undefined) =>
            (await Bun.fetch(`${origin}/only`)).status
        const dataDir = await (await Bun.fetch(`${native}/dataDir`)).json()
        const webDataDir = await (await Bun.fetch(`${web}/webDataDir`)).json()
        const linuxDataDir = await (
            await Bun.fetch(`${linux}/linuxDataDir`)
        ).json()
        expect({
            builds: origins.map((line) => line.split(' ')[1]),
            web: await status(web),
            native: await status(native),
            ownData: dataDir !== dataDirectory('devboth'),
            named: dataDir === dataDirectory('devboth Dev'),
            webNamed: webDataDir === dataDirectory('devboth Web Dev'),
            linuxNamed: linuxDataDir === dataDirectory('devboth Linux Dev'),
        }).toEqual({
            builds: ['--web', '--macos', '--linux'],
            web: 404,
            native: 200,
            ownData: true,
            named: true,
            webNamed: true,
            linuxNamed: true,
        })
    } finally {
        dev.kill()
    }
})

// 38.324 — `isDev()` IS TRUE IN WHAT `abide dev` SERVES: its server reads it from the environment it
// starts the worker with, and the page's bundle has it written in. THE REVERT: drop `ABIDE_DEV` from
// the worker's environment in `serveDev`; the handler and the page answer false. Drop its define
// from `clientBundle`; the chunk still reads `ABIDE_DEV` off a `process` a browser has none of.
test("isDev() is true on abide dev's server and written into its bundle — 38.324", async () => {
    expect(await (await Bun.fetch(`${base}/isDev`)).json()).toBe(true)
    const page = await (await Bun.fetch(`${base}/devmode`)).text()
    expect(page).toContain('dev is true')
    // Every script the page loads: the one carrying its markup reads `isDev()`, and none reads the
    // variable off a `process`.
    let markup = 0
    let reads = 0
    for (const [script] of page.matchAll(/\/__abide\/client\/[^"]+\.js/g)) {
        const code = await (await Bun.fetch(`${base}${script}`)).text()
        if (code.includes('dev is ')) markup += 1
        if (code.includes('ABIDE_DEV')) reads += 1
    }
    expect({ markup, reads }).toEqual({ markup: 1, reads: 0 })
})

// 38.327 — A TEST RUNS AS `abide dev` BY SETTING `ABIDE_DEV=1`, read at each call rather than once,
// so setting it after `@abide/abide` was imported reaches the next `isDev()`. THE REVERT: read
// `process.env.ABIDE_DEV` once at the top of `shared/isDev.ts`; `isDev()` answers what this process
// started with, false, after it is set.
test('a test makes isDev() true by setting ABIDE_DEV=1 — 38.327', () => {
    const standing = process.env.ABIDE_DEV
    try {
        delete process.env.ABIDE_DEV
        const before = isDev()
        process.env.ABIDE_DEV = '1'
        expect({ before, after: isDev() }).toEqual({
            before: false,
            after: true,
        })
    } finally {
        if (standing === undefined) delete process.env.ABIDE_DEV
        else process.env.ABIDE_DEV = standing
    }
})

// 38.335 — SETTING `ABIDE_DEV` IN A TEST MOVES `isDev()` AND NOT THE DATA FOLDER: a database the test
// opened before stays the one every thread it starts after is handed. THE REVERT: have `devBuild` in
// `config.ts` read `isDev()` at the call; the folder becomes the ` Web Dev` app's once it is set.
test('setting ABIDE_DEV after start leaves ABIDE_DATA_DIR where it was — 38.335', () => {
    const standing = process.env.ABIDE_DEV
    try {
        delete process.env.ABIDE_DEV
        invalidateConfig()
        const before = config.get().ABIDE_DATA_DIR
        process.env.ABIDE_DEV = '1'
        invalidateConfig()
        expect({ dev: isDev(), folder: config.get().ABIDE_DATA_DIR }).toEqual({
            dev: true,
            folder: before,
        })
    } finally {
        if (standing === undefined) delete process.env.ABIDE_DEV
        else process.env.ABIDE_DEV = standing
        invalidateConfig()
    }
})

// 16.140 — UNDER `abide dev` SERVING BOTH BUILDS, the Mac build's stand-in of a web rpc file reaches
// the web build that same command serves, from its server code and from a page's call relayed, even
// where `ABIDE_URL` names the deployed app — which the Mac build still reads as configured.
// THE REVERT: drop `ABIDE_DEV_WEB_URL` from the worker's environment in `serveDev`; both calls are
// refused 503 naming 16.139, `ABIDE_URL` being off this machine.
test('abide dev relays the Mac build to the web build it serves, not ABIDE_URL — 16.140', async () => {
    const both = temporaryModule({
        'package.json': JSON.stringify({ name: 'devrelay', type: 'module' }),
        'src/index.abide': '<p>shared</p>\n',
        'src/web/whereRan.rpc.ts':
            "import { build } from '@abide/abide'\nimport { rpc } from '@abide/abide/server'\n\nexport default rpc.POST(() => build())\n",
        'src/macos/relayed.rpc.ts':
            "import { config, rpc } from '@abide/abide/server'\nimport whereRan from '../web/whereRan.rpc.ts'\n\nexport default rpc.POST(async () => ({ ran: await whereRan({}), appUrl: config.get().ABIDE_URL }))\n",
    })
    const { dev, origins } = await bothBuilds(`${both}/src`, {
        ABIDE_URL: 'https://web.invalid',
    })
    try {
        const native = origins[1]?.split(' ')[2]
        const post = async (path: string) => {
            const answer = await Bun.fetch(`${native}${path}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: '{}',
            })
            return [answer.status, await answer.json()]
        }
        expect({
            server: await post('/relayed'),
            page: await post('/whereRan'),
        }).toEqual({
            server: [200, { ran: 'web', appUrl: 'https://web.invalid' }],
            page: [200, 'web'],
        })
    } finally {
        dev.kill()
    }
})

/**
 * `abide dev` over the `count` builds of the app under `root`, headless, and what it printed of each:
 * its flag and its origin, the web build's first.
 */
async function bothBuilds(
    root: string,
    env: Record<string, string> = {},
    count = 2,
): Promise<{
    dev: Bun.Subprocess<'ignore', 'pipe', 'pipe'>
    origins: string[]
}> {
    const dev = Bun.spawn(
        ['bun', BIN, 'dev', '--root', root, '--headless', '--port', '0'],
        { stdout: 'pipe', stderr: 'pipe', env: { ...process.env, ...env } },
    )
    let seen = ''
    const origins: string[] = []
    for await (const chunk of dev.stdout) {
        seen += new TextDecoder().decode(chunk)
        origins.length = 0
        for (const found of seen.matchAll(
            /(dev --\w+)[\s\S]*?(http:\/\/[^\s\x1b/]+)(?=[\s\x1b/])/g,
        ))
            origins.push(`${found[1]} ${new URL(found[2] as string).origin}`)
        if (origins.length === count) break
    }
    return { dev, origins }
}
