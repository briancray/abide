import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs' // bun has no sync mkdtemp/symlink/rm of its own
import { tmpdir } from 'node:os' // bun exposes no temp-directory helper of its own

import { compileApp } from '#compiler/compileApp.ts'
import { isServerFile, placement, placeOf } from '#server/placement.ts'
import type { Build } from '#shared/BUILDS.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'
import { refusal } from './typed.ts'

afterAll(removeTemporaryModules)

// 32.17 — A COMPONENT IS A PATH, NOT A FILE NAME. Two `Row.abide` in two directories are two
// components, and only the one a page imports is mounted into a row the browser built — so only
// that one carries a second copy of its template (`selfFill`). Read by name, the unimported one
// ships the copy too: the output is still right and the client is bigger, which is why the gate
// reads the module rather than the page.
//
// THE REVERT: key `selfFill` on the file name (`invoked` holding `Row.abide` rather than a path)
// and `lib/b/Row.abide`'s browser module carries `fillEmpty` — 1 module with a template copy it
// cannot use, against 0.
const SAME_NAMES = {
    'index.abide': `<script>\nimport Row from '#src/lib/a/Row.abide'\n</script>\n\n<main><Row label="one"/></main>`,
    'lib/a/Row.abide': `<script>\nimport { reactive } from '@abide/abide'\n\nlet n = reactive(0)\n</script>\n\n<button onclick={() => { n = n + 1 }}>{n}</button>`,
    'lib/b/Row.abide': `<script>\nimport { reactive } from '@abide/abide'\n\nlet n = reactive(0)\n</script>\n\n<button onclick={() => { n = n + 1 }}>{n}</button>`,
}

test('two components with one file name are told apart by path — 32.17', async () => {
    const { files } = await compileApp(appFixture(SAME_NAMES))

    // 34.14 — the seam specifier stays as written, asking for the module the file compiles to.
    expect(files['index.abide']?.server).toContain(
        `import Row from '#src/lib/a/Row.abide?component'`,
    )
    expect(files['index.abide']?.client).toContain(
        `import Row from '#src/lib/a/Row.abide?component'`,
    )
    expect(files['lib/a/Row.abide']?.client).toContain('fillEmpty')
    expect(files['lib/b/Row.abide']?.client).not.toContain('fillEmpty')
})

// A ROOT SPELLED THROUGH A LINK IS THE SAME APP. `Bun.resolveSync` answers the path with the links
// taken out, so a walk listing the root as spelled finds no import landing on any file it listed.
// THE REVERT: drop the `realpathSync` at the top of `compileApp` and `lib/a/Row` loses its template
// copy: 0 components linked, against 1.
test('an app compiled through a symlinked root links its components — 32.17', async () => {
    const outside = mkdtempSync(`${tmpdir()}/abide-link-`)
    try {
        const link = `${outside}/app`
        symlinkSync(appFixture(SAME_NAMES), link)
        const { files } = await compileApp(link)
        expect(files['lib/a/Row.abide']?.client).toContain('fillEmpty')
    } finally {
        rmSync(outside, { recursive: true, force: true })
    }
})

// 23.14, 23.21 — A LAYOUT IS A FILE NAMED `layout.abide`, not one whose name ENDS with it: a
// `sidebarlayout.abide` is a page at its own name like any other `.abide` in an address directory,
// and read as a layout it would wrap every page below it.
//
// THE REVERT: test `name.endsWith('layout.abide')` in `placement`; `/blog/sidebarlayout` is no
// route and `/blog` is wrapped in 1 layout, against 0.
test('a file whose name only ends with layout.abide is a page — 23.14, 23.21', async () => {
    const { routes } = await compileApp(
        appFixture({
            'blog/index.abide': `<p>blog</p>`,
            'blog/homepage.abide': `<p>home</p>`,
            'blog/sidebarlayout.abide': `<aside>side</aside>`,
        }),
    )
    const layouts: Record<string, string[]> = {}
    for (const route of routes) layouts[route.pattern] = route.layouts
    expect(layouts).toEqual({
        '/blog': [],
        '/blog/homepage': [],
        '/blog/sidebarlayout': [],
    })
})

// 32.17 AND 38.65 IN ONE PROCESS — A COMPONENT CREATED SINCE THE LAST COMPILE IS INVOKED BY THE NEXT. `abide dev`
// compiles in one process for its whole session, and bun keeps a directory's listing for as long: a
// `#` specifier naming a file created since was not found, the page's import of it read as no
// component at all, and the browser bundle failed on the module nobody emitted. THE REVERT: drop the
// `throughImports` fallback in `resolveFrom`; the second compile emits no browser module for
// `lib/Second.abide`.
test('a component created between two compiles in one process is invoked — 32.17, 38.65', async () => {
    const app = appFixture({
        'index.abide': `<script>\nimport First from '#src/lib/First.abide'\n</script>\n\n<First/>`,
        'lib/First.abide': '<p>first</p>',
    })
    const first = await compileApp(app)
    expect(first.files['lib/First.abide']?.client).toContain('first')
    await Bun.write(`${app}/lib/Second.abide`, '<p>second</p>')
    await Bun.write(
        `${app}/index.abide`,
        `<script>\nimport First from '#src/lib/First.abide'\nimport Second from '#src/lib/Second.abide'\n</script>\n\n<First/>\n<Second/>`,
    )
    const second = await compileApp(app)
    expect(second.files['lib/Second.abide']?.client).toContain('second')
})

// 34.15 — AN `import('…')` OF A `.abide` IS THE EDGE A STATIC IMPORT IS. The checker already
// pointed one at the checked module, and the build left it as written: the bundle shipped the
// component's SOURCE as an asset and handed the page its URL. Now both read one scan — and any
// other specifier, `./lib/data.ts` here, stays as written (34.14).
//
// THE REVERT: drop the `dynamic` arm from `importSpans` and the page's modules keep
// `import('#src/lib/Card.abide')` bare — 0 of the 2 lanes asking for the compiled module,
// against 2.
test('a dynamic import of a .abide lands on its compiled module, in both lanes — 34.15', async () => {
    const { files } = await compileApp(
        appFixture({
            'index.abide': `<script>\nconst card = import('#src/lib/Card.abide')\nconst data = import('./lib/data.ts')\n</script>\n\n<p>home</p>`,
            'lib/data.ts': 'export const data = 1\n',
            'lib/Card.abide': `<p>card</p>`,
        }),
    )
    const page = files['index.abide']
    expect(page?.server).toContain(`import('#src/lib/Card.abide?component')`)
    expect(page?.client).toContain(`import('#src/lib/Card.abide?component')`)
    expect(page?.client).toContain(`import('./lib/data.ts')`)
    expect(files['lib/Card.abide']?.client).toContain('card')
})

// An app holding `files` beside a home page, compiled — or the refusal that stopped it.
async function compiledTree(
    files: Record<string, string>,
    build?: Build,
): Promise<{ routes: string[]; refused: string }> {
    let routes: string[] = []
    const refused = await refusal(
        compileApp(
            appFixture({
                'index.abide': '<p>home</p>',
                ...files,
            }),
            undefined,
            build,
        ).then((compiled) => {
            routes = compiled.routes.map((route) => route.pattern)
        }),
    )
    return { routes, refused }
}

// 23.21 — A `.abide` DIRECTLY IN AN ADDRESS DIRECTORY IS A PAGE, whatever its name says it is: a
// `Card.abide` beside a page answers at `/media/Card`, and the same file under `lib/` answers at
// nothing. Where it sits decides, so no name an author picks can be read as a component's.
//
// THE REVERT: have `placement` answer `page` for an `index.abide` alone, as it once did for a
// `page.abide`; `media/Card.abide` is then no route — 1 route where 2 are due.
test('a .abide directly in an address directory is a page, and one under lib is not — 23.21', async () => {
    expect(placement('media/Card.abide').kind).toBe('page')
    expect(placement('media/lib/Card.abide').kind).toBe('component')
    expect(placement('launcher.abide').kind).toBe('page')
    const beside = await compiledTree({ 'media/Card.abide': '<p>card</p>' })
    expect(beside.routes).toEqual(['/', '/media/Card'])
    const fenced = await compiledTree({ 'media/lib/Card.abide': '<p>card</p>' })
    expect(fenced.routes).toEqual(['/'])
})

// 23.22, 23.23 — AN ADDRESS DIRECTORY HOLDS ADDRESSES AND NOTHING ELSE: a `<name>.rpc.ts` there is
// an rpc file, and any other file — a bare `.ts` and a server file among them — is refused by name
// with where it goes. A test file, a bench file and a
// declaration file are kept there, and the rest under `lib/`.
//
// THE REVERTS: drop the `refuse` for a file neither `.abide` nor an rpc file in `appFiles`'s
// walk; the three strays build, 0 of 3 refused where 3 are due. Or drop `isDeclarationFile` from the
// walk's skip; `media/types.d.ts` is refused under 23.22. Or drop `isBenchFile` from it;
// `media/index.bench.ts` is refused under 23.22 too. 23.23 — a server file belongs under `lib`.
test('a file in an address directory that is no page or rpc file is a build error — 23.22, 23.23', async () => {
    const helpers = await compiledTree({
        'media/helpers.server.ts':
            'export const twice = (n: number): number => n * 2\n',
    })
    expect(helpers.refused).toContain('RULEBOOK 23.23')
    const bare = await compiledTree({
        'media/helpers.ts':
            'export const twice = (n: number): number => n * 2\n',
    })
    expect(bare.refused).toContain('media/helpers.ts')
    expect(bare.refused).toContain('<name>.rpc.ts')
    expect(bare.refused).toContain('lib directory')
    expect(bare.refused).toContain('RULEBOOK 23.22')
    const STRAYS: Record<string, string> = {
        'notes.md': '# notes\n',
        'styles.css': 'p { color: red }\n',
    }
    for (const [name, text] of Object.entries(STRAYS)) {
        const { refused } = await compiledTree({ [`media/${name}`]: text })
        expect(refused).toContain(`media/${name}`)
        expect(refused).toContain('lib directory')
        expect(refused).toContain('RULEBOOK 23.22')
    }
    const kept: Record<string, string> = {
        'media/lib/helpers.ts':
            'export const twice = (n: number): number => n * 2\n',
        // 23.22 — a test file beside the page it tests, as under `lib/`.
        'media/index.test.ts': 'export {}\n',
        // 23.22 — a bench file beside the code it times, as a test file is.
        'media/index.bench.ts': 'export function priced() {}\n',
        // 23.22 — a declaration file beside the page it types.
        'media/types.d.ts': 'export type Id = string\n',
        'media/lib/types.d.ts': 'export type Id = string\n',
        'media/lib/helpers.test.ts': 'export {}\n',
    }
    for (const [name, text] of Object.entries(STRAYS))
        kept[`media/lib/${name}`] = text
    expect(await compiledTree(kept)).toEqual({ routes: ['/'], refused: '' })
})

// 23.16, 23.18 — A FENCE HOLDS NO FENCE AND NO ADDRESS: `lib/public/` would be a second answer to
// what `lib/` already fenced, and an `index.abide` under `lib/` names a route that nothing there
// has. Both are refused naming the file, rather than one silently going unrouted.
//
// THE REVERTS: drop the 23.16 `refuse` for a reserved directory under another in `appFiles`'s walk;
// `lib/public/` builds. Or drop the `DIRECTORY_FILES` arm; `lib/index.abide` builds as a component.
test('a fence under a fence, and an index.abide under lib, are build errors — 23.16, 23.18', async () => {
    const nested = await compiledTree({ 'media/lib/public/a.txt': 'a' })
    expect(nested.refused).toContain('media/lib/public')
    expect(nested.refused).toContain('RULEBOOK 23.16')
    const indexed = await compiledTree({ 'media/lib/index.abide': '<p>x</p>' })
    expect(indexed.refused).toContain('media/lib/index.abide')
    expect(indexed.refused).toContain('RULEBOOK 23.18')
})

// 16.29, 23.23 — A SERVER FILE IS ITS NAME, NOT ITS DIRECTORY: `lib/db.server.ts` builds and is the
// server's, a `server` directory is a segment like any other, and a dot directory is never walked.
//
// THE REVERTS: refuse a server file under `lib` too in `appFiles`'s walk; `lib/db.server.ts` is
// refused. Or match `server` as a directory in `isServerFile`; `server/db.ts` reads as one.
test('a server file under lib builds, and is the server file by its name — 16.29, 23.23', async () => {
    const nested = await compiledTree({
        'media/lib/db.server.ts': 'export const db = 1\n',
        'media/lib/deep/key.server.pem': 'KEY',
    })
    expect(nested.refused).toBe('')
    expect(isServerFile('media/lib/db.server.ts')).toBe(true)
    expect(isServerFile('media/lib/deep/key.server.pem')).toBe(true)
    expect(isServerFile('media/lib/server/db.ts')).toBe(false)
    expect(isServerFile('media/lib/.server.ts')).toBe(false)
    expect(placeOf('media/lib/db.server.ts')).toBe('lib')
    expect(placeOf('lib/.cache/x.ts')).toBe('lib')
})

// 37.13 — A HOOK IS CALLED IN AN ADDRESSED FILE: one in a plain module runs as the module is
// imported, before any route is set, and never where nothing imports it. Refused naming the module
// and the hook, a server file and any other under `lib/` alike, through a namespace too; a hook's name is no hook
// where abide did not hand it to the module.
//
// THE REVERTS: drop the `strayHook` refusal in `readModules`, or the one in `handlersUnder`; the module
// builds, and its middleware is filed at the root by whichever import evaluates it first. Have `handlersUnder`
// refuse an rpc file's; the one exporting an `rpc` does not build. Or refuse every hook name
// called in a module importing abide; `lib/emitter.ts` is refused.
test('a hook called in a module that is no .abide nor rpc file is a build error — 37.13', async () => {
    const HOOKED = `import { middleware } from '@abide/abide/server'\n\nmiddleware((next) => next())\n`
    const served = await compiledTree({ 'lib/guard.server.ts': HOOKED })
    expect(served.refused).toContain('lib/guard.server.ts calls middleware')
    expect(served.refused).toContain('RULEBOOK 37.13')
    // An rpc file exporting no `rpc` has no route either.
    const addressed = await compiledTree({ 'media/guard.rpc.ts': HOOKED })
    expect(addressed.refused).toContain('media/guard.rpc.ts calls middleware')
    const handled = await compiledTree({
        'media/guard.rpc.ts': `import { rpc } from '@abide/abide/server'\n${HOOKED}\nexport default rpc(() => 1)\n`,
    })
    expect(handled.refused).toBe('')
    const library = await compiledTree({ 'media/lib/guard.ts': HOOKED })
    expect(library.refused).toContain('media/lib/guard.ts calls middleware')
    const namespaced = await compiledTree({
        'lib/boot.ts': `import * as server from '@abide/abide/server'\n\nserver.onStart((start) => start())\n`,
    })
    expect(namespaced.refused).toContain('lib/boot.ts calls onStart')
    const unrelated = await compiledTree({
        'lib/emitter.ts': `import { reactive } from '@abide/abide'\n\nexport const count = reactive(0)\nexport const run = (source: { onStart(f: () => void): void }) => source.onStart(() => {})\n`,
    })
    expect(unrelated.refused).toBe('')
})

// 38.107 — `onLauncher` IS READ FROM `macos/launcher.abide` ALONE, so a call anywhere else is
// options no window ever opens with. Refused naming the file that made it.
//
// THE REVERT: drop the `refuseStrayLauncher` call in `compileApp`; the page's call builds, and
// its options are filed where the launcher never reads them. Or skip a name after a `.` in
// `hookCalls`; the rpc file's `server.onLauncher(…)` builds.
test('onLauncher called in a page is a build error, and in macos/launcher.abide is not — 38.107', async () => {
    const LAUNCHES = `<script server>
import { onLauncher } from '@abide/abide/server'

onLauncher(() => ({}))
</script>

<p>launch</p>`
    const stray = await compiledTree({ 'media/index.abide': LAUNCHES })
    expect(stray.refused).toContain('media/index.abide')
    expect(stray.refused).toContain('RULEBOOK 38.107')
    const member = await compiledTree({
        'media/getLaunch.rpc.ts': `import * as server from '@abide/abide/server'

server.onLauncher(() => ({}))

export default server.rpc(() => 'ok')
`,
    })
    expect(member.refused).toContain('media/getLaunch.rpc.ts')
    expect(member.refused).toContain('RULEBOOK 38.107')
    expect(await compiledTree({ 'macos/launcher.abide': LAUNCHES })).toEqual({
        routes: ['/'],
        refused: '',
    })
    // The root launcher.abide of before is a page now, and its call is refused naming where it goes.
    const moved = await compiledTree({ 'launcher.abide': LAUNCHES })
    expect(moved.refused).toContain('src/macos/launcher.abide')
})

// 23.34, 23.36 — A BUILD DIRECTORY'S FILE ANSWERS AT ITS PATH BELOW IT, IN ITS OWN BUILD ALONE: the
// native build answers `macos/Card.abide` at `/Card` and has no `/About`, and the web build the
// reverse.
//
// THE REVERT: drop the strip in `positionOf`; `macos/Card.abide` answers at `/native/Card`. THE
// REVERT: drop the other build's skip in `appFiles`' walk; each build answers both pages — 3 routes
// where 2 are due.
test("a build directory's page answers at its path below it, in that build alone — 23.34, 23.36", async () => {
    const files = {
        'macos/Card.abide': '<p>card</p>',
        'web/About.abide': '<p>about</p>',
    }
    expect(await compiledTree(files, 'macos')).toEqual({
        routes: ['/', '/Card'],
        refused: '',
    })
    expect(await compiledTree(files, 'web')).toEqual({
        routes: ['/', '/About'],
        refused: '',
    })
})

// 23.34, 19.1 — A BUILD DIRECTORY'S FILE AND A SHARED ONE AT ONE ADDRESS ARE ONE ROUTE TWICE, refused
// naming both; the two build directories never meet, so each may hold its own.
//
// THE REVERT: drop the strip in `positionOf`; the native home answers at `/native` and the build
// refuses nothing.
test('a build directory and the shared tree at one address are refused naming both — 23.34, 19.1', async () => {
    const twice = await compiledTree(
        { 'macos/index.abide': '<p>native home</p>' },
        'macos',
    )
    expect(twice.refused).toContain('macos/index.abide')
    expect(twice.refused).toContain('index.abide and macos/index.abide')
    expect(
        await compiledTree(
            {
                'macos/media/index.abide': '<p>macos</p>',
                'web/media/index.abide': '<p>web</p>',
            },
            'web',
        ),
    ).toEqual({ routes: ['/', '/media'], refused: '' })
})

// 23.35, 23.37, 38.167 — THE LAUNCHER IS NO ROUTE AND THE MENU BAR EXTRA'S PAGE ANSWERS IN ABIDE'S OWN
// NAMESPACE, and a `native` directory below the root is an address like any.
//
// THE REVERT: drop the `LAUNCHER_PAGE` arm of `placement`; the launcher is a page at
// `/native/launcher` — 3 routes where 2 are due.
test("the launcher is no route and the menu bar extra's page answers in abide's namespace — 23.35, 23.37, 38.167", async () => {
    expect(placement('macos/launcher.abide').route).toBeUndefined()
    expect(placement('macos/menubar.abide')).toMatchObject({
        kind: 'page',
        route: '/__abide/menubar',
    })
    expect(placement('media/native/Card.abide')).toMatchObject({
        kind: 'page',
        route: '/media/native/Card',
    })
    const tree = await compiledTree(
        {
            'macos/menubar.abide': '<p>panel</p>',
            'macos/launcher.abide': '<p>launch</p>',
        },
        'macos',
    )
    expect(tree).toEqual({ routes: ['/', '/__abide/menubar'], refused: '' })
})

// 38.265 — A BUNDLE FILE WHERE IT STOOD BEFORE IS REFUSED NAMING WHERE IT GOES, rather than a native
// app built without it.
//
// THE REVERT: drop the `MOVED` check in `appFiles`; the plist is refused as a stray file in an
// address directory (23.22), naming nowhere it belongs.
test('a bundle file directly in src/macos is refused naming src/macos/lib — 38.265', async () => {
    const stale = await compiledTree(
        { 'macos/Info.plist': '<plist/>' },
        'macos',
    )
    expect(stale.refused).toContain('macos/lib')
    expect(stale.refused).toContain('Info.plist')
})

// 38.265 — THE MAC BUILD'S DIRECTORY OF BEFORE PLATFORMS IS REFUSED NAMING `src/macos/`, rather than read
// as an address directory answering its pages at `/native/…` in every build.
//
// THE REVERT: drop the `native` row of `RENAMED.directories`; `native/Card.abide`
// answers at `/native/Card` and nothing is refused.
test('a native directory in the root is refused naming src/macos — 38.265', async () => {
    for (const build of ['macos', 'web'] as const) {
        const old = await compiledTree(
            { 'native/Card.abide': '<p>card</p>' },
            build,
        )
        expect(old.refused).toContain('src/macos')
        expect(old.refused).toContain('RULEBOOK 23.34, 38.265')
    }
})

// 38.265 — AN EMPTIED `native` DIRECTORY IS NOT REFUSED: `git mv` leaves the directory behind, and
// git tracks no empty one, so nothing is left to move. Empty as the walk reads it: a directory
// below it, and a dot file Finder writes, hold nothing. THE REVERT: drop the emptiness check from
// `renamedAt`; the tree is refused naming src/macos.
test('an emptied native directory in the root is not refused — 38.265', async () => {
    for (const build of ['macos', 'web'] as const) {
        const emptied = await compiledTree(
            { 'native/Sources/.DS_Store': '' },
            build,
        )
        expect(emptied).toEqual({ routes: ['/'], refused: '' })
    }
})

// 23.41 — A PLATFORM NO BUILD SERVES HOLDS NOTHING A SERVER RUNS: a page under `visionos/` is
// refused, as is Swift or Rust under its `lib`, while its `Info.plist` there stands; and `windows/`,
// a build of its own (23.37), is no such platform. Read on every build's walk.
//
// THE REVERT: drop `refuseUnserved`'s call from `appFiles`' walk; each tree builds, '' refused.
test('a platform no build serves refuses a route, Swift or Rust, and a build directory is no such platform — 23.41', async () => {
    for (const build of ['macos', 'web'] as const) {
        const tree = await compiledTree(
            {
                'visionos/lib/Info.plist': '<plist/>',
                'visionos/Card.abide': '<p>card</p>',
                'visionos/lib/Sources/App/hello.swift':
                    'public func hello() {}',
                'visionos/lib/src/hello.rs': 'pub fn hello() {}',
                'windows/index.abide': '<p>win</p>',
            },
            build,
        )
        expect(tree.refused).toContain('visionos/Card.abide')
        expect(tree.refused).toContain('visionos/lib/Sources/App/hello.swift')
        expect(tree.refused).toContain('visionos/lib/src/hello.rs is Rust')
        expect(tree.refused).not.toContain('windows/index.abide')
        expect(tree.refused).not.toContain('visionos/lib/Info.plist')
        expect(tree.refused).toContain('RULEBOOK 23.41')
    }
})

// 23.38 — WHAT ONE BUILD ALONE CARRIES IS IMPORTED FROM THAT BUILD ALONE: a shared page reaching into
// `macos/` is refused in both builds, a native file reaching into `web/` in the native build, and a
// Swift file — the native build's — from a shared rpc file; each naming the importer and the file.
// An import within one build's tree, or within the shared one, is no refusal.
//
// THE REVERT: drop the `carried === own` test in `refuseCrossBuildImports`; the native page's import
// of its own lib is refused too, and the allowed tree reports a refusal where '' is due. THE REVERT:
// drop the call from `appLayout`; every crossing builds, and the refused trees report ''.
test('an import across a build directory is refused naming both, and one within a tree is not — 23.38, 23.40', async () => {
    const shared = {
        'index.abide':
            "<script>\nimport Panel from '#src/macos/lib/Panel.abide'\n</script>\n\n<Panel />",
        'macos/lib/Panel.abide': '<p>panel</p>',
    }
    for (const build of ['macos', 'web'] as const) {
        const refused = (await compiledTree(shared, build)).refused
        expect(refused).toContain('index.abide imports macos/lib/Panel.abide')
        expect(refused).toContain('RULEBOOK 23.38')
    }
    const across = await compiledTree(
        {
            'macos/Card.abide':
                "<script>\nimport { NAME } from '#src/web/lib/NAME.ts'\n</script>\n\n<p>{NAME}</p>",
            'web/lib/NAME.ts': "export const NAME = 'web'\n",
        },
        'macos',
    )
    expect(across.refused).toContain('macos/Card.abide imports web/lib/NAME.ts')
    const swift = await compiledTree(
        {
            'save.rpc.ts':
                "import { rpc } from '@abide/abide/server'\nimport { hello } from './macos/lib/Sources/App/hello.swift'\n\nexport default rpc(() => hello())\n",
            'macos/lib/Package.swift': '// swift-tools-version:5.9\n',
            'macos/lib/Sources/App/hello.swift':
                'public func hello() -> String { "hi" }\n',
        },
        'web',
    )
    expect(swift.refused).toContain(
        'save.rpc.ts imports macos/lib/Sources/App/hello.swift',
    )
    // 23.40 — Swift is imported only by a module of a platform with Swift: the Swift package sits
    // under `src/macos/`, so the refusal above is this clause's, and says so.
    expect(swift.refused).toContain('RULEBOOK 23.40')
    // 23.39 — save an rpc file of the web build, imported from the native tree or the shared one, in
    // both builds; the web build importing one of the native build's is refused, as any other crossing
    // is. THE REVERT: drop the `isRpcFile` arm of `refuseCrossBuildImports`; the native and shared
    // pages' imports are refused. Widen its `carried === 'web'` test to any build; the web page's
    // import of the native rpc file builds.
    const rpcFile = {
        'web/notes/saveNote.rpc.ts':
            "import { rpc } from '@abide/abide/server'\nexport default rpc.POST(() => 'kept')\n",
    }
    expect(
        (
            await compiledTree(
                {
                    ...rpcFile,
                    'macos/Save.abide':
                        "<script>\nimport saveNote from '#src/web/notes/saveNote.rpc.ts'\n</script>\n\n<button onclick={() => saveNote({})}>save</button>",
                },
                'macos',
            )
        ).refused,
    ).toBe('')
    expect(
        (
            await compiledTree(
                {
                    ...rpcFile,
                    'index.abide':
                        "<script>\nimport saveNote from '#src/web/notes/saveNote.rpc.ts'\n</script>\n\n<button onclick={() => saveNote({})}>save</button>",
                },
                'macos',
            )
        ).refused,
    ).toBe('')
    expect(
        (
            await compiledTree(
                {
                    ...rpcFile,
                    'index.abide':
                        "<script>\nimport saveNote from '#src/web/notes/saveNote.rpc.ts'\n</script>\n\n<button onclick={() => saveNote({})}>save</button>",
                },
                'web',
            )
        ).refused,
    ).toBe('')
    expect(
        (
            await compiledTree(
                {
                    'macos/notes/localNote.rpc.ts':
                        "import { rpc } from '@abide/abide/server'\nexport default rpc.POST(() => 'native')\n",
                    'web/Ask.abide':
                        "<script>\nimport localNote from '#src/macos/notes/localNote.rpc.ts'\n</script>\n\n<button onclick={() => localNote({})}>ask</button>",
                },
                'web',
            )
        ).refused,
    ).toContain('web/Ask.abide imports macos/notes/localNote.rpc.ts')
    expect(
        await compiledTree(
            {
                'macos/Card.abide':
                    "<script>\nimport { NAME } from './lib/NAME.ts'\n</script>\n\n<p>{NAME}</p>",
                'macos/lib/NAME.ts': "export const NAME = 'macos'\n",
                'lib/shared.ts': "export { WORD } from './WORD.ts'\n",
                'lib/WORD.ts': "export const WORD = 'both'\n",
            },
            'macos',
        ),
    ).toEqual({ routes: ['/', '/Card'], refused: '' })
})

// 35.12, 35.16, 35.25 — A BUILD'S LAYOUT AT A ROUTE IS ONE MORE, inside the one outside both, so
// the two are allowed; two in ONE tree at a route are still refused, and only the outermost layout
// writes the document, so a native layout writing `<html>` beside a shared one that does is refused.
// Error pages pair the same way. THE REVERT: key `layoutAt` by route alone in `routesOf`; the
// allowed pair reports 35.12. Drop the `documentAt` refusal; the `<html>` case reports ''.
test('a build directory layout or error page stands inside the shared one at its route — 35.12, 35.16, 35.25', async () => {
    const nested = await compiledTree(
        {
            'layout.abide': '<div><slot/></div>',
            'macos/layout.abide': '<section><slot/></section>',
            'zines/index.abide': '<p>zines</p>',
            'zines/error.abide': '<p>shared failed</p>',
            'macos/zines/error.abide': '<p>native failed</p>',
        },
        'macos',
    )
    expect(nested).toEqual({ routes: ['/', '/zines'], refused: '' })
    const twice = await compiledTree(
        {
            '[id]/layout.abide': '<div><slot/></div>',
            'macos/[slug]/layout.abide': '<section><slot/></section>',
            'macos/[name]/layout.abide': '<aside><slot/></aside>',
        },
        'macos',
    )
    expect(twice.refused).toContain('RULEBOOK 35.12')
    const documents = await compiledTree(
        {
            'layout.abide': '<html><head></head><body><slot/></body></html>',
            'macos/layout.abide':
                '<html><head></head><body><section><slot/></section></body></html>',
        },
        'macos',
    )
    expect(documents.refused).toContain(
        'macos/layout.abide writes <html>, and it stands inside layout.abide',
    )
    const alone = await compiledTree(
        {
            'macos/layout.abide':
                '<html><head></head><body><section><slot/></section></body></html>',
        },
        'macos',
    )
    expect(alone.refused).toBe('')
})
