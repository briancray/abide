// EVERY EXAMPLE OF THE DOCS, RENDERED AND MOUNTED: each `.abide` in a page's `lib`, painted on the
// server and adopted on the client. `abide build` asks whether each one COMPILES,
// which is a weak bar: a module that compiles can still walk to a node that is not there or throw
// on its first read. This one runs them.
//
// The examples are written as an app author writes, against the surface the rulebook decided,
// so they exercise what a fixture written beside the implementation does not.

import { expect, test } from 'bun:test'

import {
    type AbideFile,
    type Compilation,
    componentGraph,
    emitClient,
    emitComponent,
    parseAbide,
    serveCompilation,
    TypeSession,
} from '@abide/abide/compiler'
import { render } from '@abide/abide/server'

import { appFiles } from '../../abide/src/compiler/appFiles.ts'
import { UNCHECKED } from '../../abide/src/compiler/CheckerAnswer.ts'
import { abideImportsIn } from '../../abide/src/compiler/componentGraph.ts'
import { Diagnostics } from '../../abide/src/compiler/Diagnostics.ts'
import { privateAddress } from '../../abide/src/compiler/handlersUnder.ts'
import { modulesWithFences } from '../../abide/src/compiler/modulesWithFences.ts'
import { resolverIn } from '../../abide/src/compiler/resolverIn.ts'
import { placement, routeOf } from '../../abide/src/server/placement.ts'
import { PRIVATE_EXPORT } from '../../abide/src/server/PRIVATE_EXPORT.ts'
import { inScope } from '../../abide/src/server/requestScope.ts'
import {
    PAIRING_ADDRESS,
    PRINCIPAL_ADDRESS,
} from '../../abide/src/shared/ADDRESSES.ts'
import { browserCookies, COOKIES } from '../../abide/src/shared/cookies.ts'
import {
    BROWSER_PRINCIPAL,
    PRINCIPAL,
    principalMembers,
} from '../../abide/src/shared/principal.ts'
import { RPC_SERVER } from '../../abide/src/shared/RPC_SERVER.ts'
import {
    removeTemporaryModules,
    temporaryModule,
} from '../../abide/tests/temporaryModule.ts'
import { DOGFOOD as APP } from './docsPages.ts'

// THE DOCS APP'S `src`, from its root.
const SRC = 'src'
const TSCONFIG = `${APP}tsconfig.json`
// A file that is an app's page rather than a component of a `lib`.
function isRoute(path: string): boolean {
    return /(^|\/)(index|layout|error|launcher)\.abide$/.test(path)
}

// The site's own chrome and its assistant, which are no page's example.
function isSiteFile(path: string): boolean {
    return /^(?:lib|ask)\//.test(path)
}

// THE COMPONENTS A PAGE MOUNTS: each `.abide` in a page's `lib` that no other file of it but a
// page imports. One another component or a handler imports is mounted through it, with the props it
// is handed there — mounted alone it has none.
async function topLevelComponents(): Promise<string[]> {
    const components: string[] = []
    const imported = new Set<string>()
    for (const path of new Bun.Glob('**/*.{ts,abide}').scanSync({
        cwd: `${APP}${SRC}`,
    })) {
        if (isSiteFile(path)) continue
        if (/\/lib\/[^/]+\.abide$/.test(`/${path}`))
            components.push(`${SRC}/${path}`)
        if (isRoute(path) || path.endsWith('.test.ts')) continue
        const source = await Bun.file(`${APP}${SRC}/${path}`).text()
        for (const [, name] of source.matchAll(/(\w+)\.abide'/g))
            imported.add(name as string)
    }
    const topLevel: string[] = []
    for (const component of components)
        if (!imported.has(component.slice(component.lastIndexOf('/') + 1, -6)))
            topLevel.push(component)
    return topLevel.sort()
}

// The handlers a `<script server>` declares, by the call that declares them — what the build's
// handler table keeps of the bindings the server module hands out (16.70).
// 16.70 — each name a server block exports is answered, by that name.
const HANDLER = /^export (?:const|let|var|function|async function) (\w+)/gm

// THE DOCS APP, COMPILED WHOLE: its `package.json`, every `.ts` and `.abide` under its `src`,
// and every component compiled to the pair it becomes, served at its own path as a build serves it
// (`abideModules`). The pages are left out: what is under test is each component of a `lib`.
async function appTree(session: TypeSession): Promise<{
    tree: Record<string, string>
    compilation: Compilation
}> {
    const tree: Record<string, string> = {}
    const files: { path: string; file: AbideFile; belowRoot: string }[] = []
    tree['package.json'] = await Bun.file(`${APP}package.json`).text()
    for (const path of new Bun.Glob('**/*.ts').scanSync({
        cwd: `${APP}${SRC}`,
    }))
        tree[`${SRC}/${path}`] = await Bun.file(`${APP}${SRC}/${path}`).text()
    for (const path of new Bun.Glob('**/*.abide').scanSync({
        cwd: `${APP}${SRC}`,
    })) {
        if (isRoute(path)) continue
        // The source rides along: a handler that imports a component resolves the `.abide`.
        const text = await Bun.file(`${APP}${SRC}/${path}`).text()
        tree[`${SRC}/${path}`] = text
        files.push({
            path: `${APP}${SRC}/${path}`,
            file: parseAbide(text),
            belowRoot: path,
        })
    }
    // 32.17 — which components another one invokes decides whether a module carries its own
    // markup for a row built in the browser. THE APP'S RESOLVER, not `Bun.resolveSync`: that asks
    // every plugin again, and a compilation an earlier file in this process served answers it from
    // the directory read as a file — `InvoiceDocument.abide` is then looked for one level up.
    const resolve = resolverIn()
    const invoked = componentGraph(files, resolve)
    // A component a module holds is one a tag may choose by its value (34.16).
    const modules: Parameters<typeof modulesWithFences>[1][number][] = []
    for (const relative in tree) {
        if (
            !relative.includes('/lib/') ||
            !/(?<!\.test|\.d)\.ts$/.test(relative)
        )
            continue
        const path = `${APP}${relative}`
        const text = tree[relative] as string
        modules.push({ path, relative, text })
        for (const target of abideImportsIn(path, [text], resolve).values())
            invoked.add(target)
    }
    const { answers } = await session.readsFor(files)
    const read = files.map((source, at) => ({
        ...source,
        text: tree[`${SRC}/${source.belowRoot}`] as string,
        quiet: false,
        answer: answers[at] ?? UNCHECKED,
    }))
    const compilation: Compilation = {
        files: {},
        rpcFiles: {},
        modules: await modulesWithFences(
            session.host,
            modules,
            [],
            read,
            new Diagnostics(APP, false),
        ),
        tables: {},
        workers: {},
        classes: [],
        build: 'web',
    }
    for (let at = 0; at < files.length; at += 1) {
        const {
            path: absolute,
            file,
            belowRoot,
        } = files[at] as (typeof files)[number]
        const names = answers[at]
        // Keyed by its path below the app, or by its own where it lies outside it (`addCompilation`).
        const stem = absolute.startsWith(APP)
            ? absolute.slice(APP.length, -'.abide'.length)
            : absolute.slice(0, -'.abide'.length)
        // 37.1 — a server block files its hooks at its route, or under a `lib` at its directory's.
        const server = emitComponent(
            file,
            names,
            false,
            placement(belowRoot).scope,
        )
        // A CHILD WITH NOTHING TO HYDRATE STILL NEEDS A MODULE, because its caller imports one.
        // `emitClient` answers '' for a static file — that is what makes a static page ship no
        // runtime — so the no-op stands in wherever a caller has to have something to call.
        // IN ONE PROCESS a handler is its own server module's: the browser's module of a file
        // declaring some binds them from it, where a build would write the wire in their place.
        const client =
            emitClient(
                file,
                names,
                invoked.has(absolute) ? 'invoked' : 'none',
            ) || 'export default () => {}'
        const name = stem.slice(stem.lastIndexOf('/') + 1)
        // Bound by name, as a build's stand-ins are: the file's own `<script>` calls them, and the
        // server's module hands each out as `__handler_<name>` (16.70).
        const handlers: string[] = []
        for (const [, declared] of file.servers.join('\n').matchAll(HANDLER))
            handlers.push(declared as string)
        // Through a module of the app's own, which reaches the server's module where the
        // browser's, importing it directly, would reach its own.
        if (handlers.length > 0)
            tree[`${stem}.handlers.ts`] =
                `export { ${handlers.map((one) => `${PRIVATE_EXPORT}${one} as ${one}`).join(', ')} } from './${name}.abide?component'\n`
        compilation.files[`${stem}.abide`] = {
            server,
            client:
                handlers.length > 0
                    ? `${client}\nimport { ${handlers.join(', ')} } from './${name}.handlers.ts'\n`
                    : client,
            sheet: undefined,
            serverMappings: undefined,
            clientMappings: undefined,
        }
    }
    return { tree, compilation }
}

/** What `/__abide/pairing` answers a browser with nothing paired. */
const UNPAIRED = JSON.stringify({
    paired: false,
    missing: [],
    command: 'bunx @abide/bridge@0.0.0 http://example.test one',
    link: 'abide-bridge://pair?code=one',
    install: 'bunx @abide/bridge@0.0.0 install',
})

test('every example renders on the server and mounts on the client', async () => {
    const session = await TypeSession.open(TSCONFIG, APP)
    const broken: string[] = []
    let painting = ''

    // A MOUNT'S FAILURE CAN ARRIVE AFTER THE MOUNT. The effects a mount schedules run in a later
    // turn, so a component that throws there throws outside the `try` below and would be counted as
    // RUNNING. Nothing here can tear a mount down — the emitted `mount` hands back no disposer —
    // so the escape is caught and counted instead, and the drain after each mount is what puts it
    // in the right example's turn.
    //
    // ON THE WINDOW, NOT ON THE PROCESS. happy-dom wraps every queued task in its own try/catch
    // and turns a throw into an `error` event it also prints, so `process.on('uncaughtException')`
    // never sees one.
    const escaped = (event: Event): void => {
        const thrown =
            (event as ErrorEvent).error ??
            (event as PromiseRejectionEvent).reason
        broken.push(`${painting}: ${String(thrown).split('\n')[0] ?? ''}`)
    }
    addEventListener('error', escaped)
    addEventListener('unhandledrejection', escaped)

    // THE ROUND TRIP — the server paints, `innerHTML` parses, and the client module adopts what it
    // finds — needs its own ASSERTION: a mismatch warns and rebuilds the block (41.10), it does not
    // throw, so a component whose every binding missed its node still mounts. 41.9 is what this
    // holds: where the client looks for a node is decided by the walk that wrote the server's
    // markup, and this is the check that the decision holds against real components.
    const mismatched: string[] = []
    const warned = console.warn
    console.warn = (...args: unknown[]): void => {
        if (args[0] === 'abide:hydrate')
            mismatched.push(`${painting}: ${String(args[1] ?? '')}`)
        warned(...args)
    }

    const serverCookies = COOKIES.current
    const serverPrincipal = { ...PRINCIPAL }
    const fetched = globalThis.fetch
    // NO APP ANSWERS A `raw` CALL IN PROCESS, whatever ran first: an app booted earlier in this
    // process is the one a call outside every request falls to (16.42), stopped or not, and the
    // `null` the stub below would have answered is that app's refusal instead. THE REVERT: drop the
    // pin; after `socketScope.test.ts` in one process `json-null` reports a `SyntaxError`.
    const serverRaw = RPC_SERVER.raw
    RPC_SERVER.raw = null
    try {
        const { tree, compilation } = await appTree(session)
        const dir = temporaryModule(tree)
        serveCompilation(dir, compilation)
        // 16.9 — A HANDLER HAS ITS ADDRESS FROM BOOT, so a card reading `rpc.url` or `rpc.raw` has
        // one before anything is called; the copy is given the address `mountHandlers` would give:
        // a private handler's below `/__abide/handlers` (16.70), an rpc file's at its path.
        for (const path of new Bun.Glob('**/*.abide').scanSync({
            cwd: `${APP}${SRC}`,
        })) {
            if (isRoute(path)) continue
            const module = await import(`${dir}/${SRC}/${path}?component`)
            for (const [bound, handler] of Object.entries(module))
                if (
                    bound.startsWith(PRIVATE_EXPORT) &&
                    typeof handler === 'function' &&
                    'method' in handler
                )
                    (handler as { address?: string }).address = privateAddress(
                        path,
                        bound.slice(PRIVATE_EXPORT.length),
                    )
        }
        for (const belowRoot of appFiles(
            `${APP}${SRC}`,
            new Diagnostics(APP, true),
        ).rpcFiles) {
            // 16.2 — an rpc file's one export is its default, answering at its route.
            const { default: answering } = (await import(
                `${dir}/${SRC}/${belowRoot}`
            )) as { default: { address?: string } }
            answering.address = routeOf(belowRoot)
        }
        // A `raw` CALL GOES OVER THE WIRE, and there is no server here: it is answered `null`, which
        // is what is under test — the card paints and adopts — and not what the handler says.
        // The browser's principal is loaded from its address, and answered signed out; its pairing
        // (44.67), which is never `null`, answered unpaired.
        globalThis.fetch = Object.assign(
            async (url: string | URL | Request) =>
                new Response(
                    String(url) === PRINCIPAL_ADDRESS
                        ? '{"authenticated":false}'
                        : String(url) === PAIRING_ADDRESS
                          ? UNPAIRED
                          : 'null',
                    { headers: { 'content-type': 'application/json' } },
                ),
            { preconnect: () => {} },
        ) as typeof fetch
        for (const component of await topLevelComponents()) {
            painting = component
            const stem = component.slice(0, -'.abide'.length)
            try {
                const { default: Component } = await import(
                    `${dir}/${stem}.abide?component`
                )
                let html = ''
                // IN A REQUEST, as a page is always rendered: `principal` reads the request's
                // cookie and throws outside one (22.1).
                COOKIES.current = serverCookies
                Object.assign(PRINCIPAL, serverPrincipal)
                await inScope(new Request('http://example.test/'), async () => {
                    html = new TextDecoder().decode(await render(Component))
                })

                // EACH EXAMPLE GETS ITS OWN ROOT, AND THAT IS NOT DECORATION. Overwriting one
                // root for the next leaves the previous component's readers holding nodes that
                // have been deleted, and a value that lands 200 ms later — `memo-await` has one —
                // then walks a tree nobody emptied on purpose and reports against whichever
                // example happened to be mounting. A root per component is what a page gives it.
                const host = document.createElement('div')
                host.innerHTML = html.slice(
                    html.indexOf('<body>') + '<body>'.length,
                    html.indexOf('</body>'),
                )
                document.body.replaceChildren(host)
                const { default: mount } = await import(
                    `${dir}/${stem}.abide?client`
                )
                // A BROWSER'S COOKIES ON THE CLIENT HALF. Importing `@abide/abide/server` pointed the slot
                // at the request scope, which a browser never does, so a mount reading `cookies()`
                // would refuse as if it ran outside a request.
                COOKIES.current = browserCookies
                // And its principal: the server's slots refuse outside a request (22.1), and the one
                // document outside every request is the browser's, loaded again under its slots.
                Object.assign(PRINCIPAL, BROWSER_PRINCIPAL)
                principalMembers().document.invalidate()
                // The host holds the component and nothing else, so the pair `render` wrote round
                // it (41.9) is its first child and its last.
                mount({ open: host.firstChild, close: host.lastChild })
                await Bun.sleep(0)
            } catch (thrown) {
                broken.push(
                    `${component}: ${String(thrown).split('\n')[0] ?? ''}`,
                )
            }
        }
        // ONE LONG DRAIN AT THE END, because the per-example one is a single macrotask and a value
        // can land 200 ms later. Without it a failure the LAST example defers arrives after the
        // listeners are gone, and that example is scored as running.
        await Bun.sleep(300)
    } finally {
        globalThis.fetch = fetched
        RPC_SERVER.raw = serverRaw
        COOKIES.current = serverCookies
        Object.assign(PRINCIPAL, serverPrincipal)
        console.warn = warned
        removeEventListener('error', escaped)
        removeEventListener('unhandledrejection', escaped)
        session.close()
        removeTemporaryModules()
    }

    expect(broken).toEqual([])
    expect(mismatched).toEqual([])
})
