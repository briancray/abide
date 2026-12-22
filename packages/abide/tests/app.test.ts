// SECTIONS 37 AND 42 — the lifecycle hooks a root layout's `<script server>` calls, and the `App`
// they wrap.
// Served by a served build, and held in process by a script calling `createApp` — both spawned, for
// `serve.test.ts`'s reason: happy-dom's preload clobbers `Response`.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { onStart } from '#server'

import abidePackage from '../package.json' with { type: 'json' }
import {
    appFixture,
    buildApp,
    lastLinePrinted,
    serveApp,
    startApp,
    UNBUNDLED_BUILD,
} from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const PAGE = `<main><h1>home</h1></main>`

// One rpc file a handler (16.73), each answered at its own path below `probe`.
const IMPORTS = `import { config, cookies, request, response, rpc, trace } from '@abide/abide/server'\n\n`

const HANDLERS: Record<string, string> = {
    'probe/settings.rpc.ts': `${IMPORTS}export default rpc(() => {
    const resolved = config.get()
    return {
        limit: resolved.LIMIT,
        feature: resolved.FEATURE,
        label: resolved.LABEL,
        name: resolved.APP_NAME,
        dataDir: String(resolved.APP_DATA_DIR).endsWith('/fixture'),
    }
})
`,
    'probe/remember.rpc.ts': `${IMPORTS}export default rpc.POST(() => {
    const theme = cookies().get('theme')
    cookies().set('seen', '1')
    cookies().set('session', 'abc', { httpOnly: true })
    return theme
})
`,
    'probe/seen.rpc.ts': `${IMPORTS}export default rpc(() => response().headers.get('x-rung') ?? 'none')
`,
    'probe/rewritten.rpc.ts': `${IMPORTS}export default rpc(() => request().headers.get('x-rewritten') ?? 'the original')
`,
    'probe/who.rpc.ts': `${IMPORTS}import { principal } from '@abide/abide'

export default rpc(async () => {
    const resolved = (await principal.resolved) as { authenticated: boolean; id?: string }
    return \`\${resolved.authenticated} \${resolved.id} \${principal.caller.get()}\`
})
`,
    'probe/traced.rpc.ts': `${IMPORTS}export default rpc(() =>
    trace.span('lookup', () => ({
        id: trace(),
        sampled: trace.sampled(),
        parent: trace.headers().traceparent,
    })),
)
`,
}

// Every hook, each leaving a mark a request or a script can read back.
const APP = `import { cookies, middleware, onConfig, onError, onHealth, onStart, onStop, refuse, request, response } from '@abide/abide/server'
import { marks } from './lib/marks.server.ts'

onConfig(() => ({ LIMIT: 5, FEATURE: false, LABEL: 'default' }))
onHealth(() => ({ db: 'up', version: 'the app wins' }))
// 25.5 — a report that refuses, asked for by a header so the account above still answers 200.
onHealth(() =>
    request().headers.get('x-down') === null ? {} : refuse(503, 'The database does not open.'),
)
// A later report spelling a status of its own, which a refusal merged as a record would take.
onHealth(() => ({ status: 'ok' }))

onStart(async (start) => {
    marks.push('before start')
    await start()
    marks.push('after start')
})
onStop(async (stop) => {
    await stop()
    marks.push('stopped')
})
onError((error) => {
    marks.push(\`error: \${(error as Error).message}\`)
})

middleware(async (next, { request: asked }) => {
    // 22.9 through a rung: collected onto the response the lane builds.
    response().headers.set('x-rung', 'outer')
    const answer = await next()
    answer.headers.set('x-onion', \`outer(\${answer.headers.get('x-onion') ?? ''})\`)
    return answer
})
middleware(async (next, { request: asked }) => {
    // 16.16 — a rung that answers in the route's place.
    if (new URL(asked.url).pathname === '/short') return new Response('short-circuited')
    const answer = await next()
    answer.headers.set('x-onion', 'inner')
    return answer
})
middleware(async (next, { request: asked }) => {
    // 30.16 — a rung that decides a page: a redirect written through \`response\`, and a refusal
    // answered in the page's place.
    const path = new URL(asked.url).pathname
    if (path === '/invoices/moved') response.redirect('/invoices/42')
    if (path === '/invoices/refused') return new Response('refused', { status: 403 })
    return next()
})
middleware(async (next, { request: asked }) => {
    // 37.3 — a rung that hands the lane a request of its own.
    if (asked.headers.get('x-rewrite') === null) return next()
    const headers = new Headers(asked.headers)
    headers.set('x-rewritten', 'by the rung')
    return next({ request: new Request(asked, { headers }) })
})

middleware(async (next, { request: asked }) => {
    // 37.3 — an address nothing else answers, answered by a root rung in the app's own name.
    const path = new URL(asked.url).pathname
    if (path === '/own') return new Response(\`own route for \${request().method}\`)
    if (path === '/own-cookie') {
        cookies().set('from', 'own')
        return new Response('set')
    }
    if (path === '/explode') throw new Error('the app route blew up')
    return next()
})
`

// 23.1 — A PAGE READS WHERE IT IS off `route`, and `online` answers true on a server (23.8), where
// `route.index` is 0 (23.29).
const WHERE = `<script>
import { busy, online, outbox, route } from '@abide/abide'
</script>

<main><p id="where">{route.name}|{route.params.id}|{route.url.pathname}|{route.navigating}|{online}</p>
<p id="named">{route.name.toUpperCase()}|{route.params.id}|{route.url.pathname}|{route.navigating ? 'moving' : 'still'}|{route.index + 1}</p>
<p id="outbox">{outbox().map((call) => call.id).join(',') || 'none'}|{busy() ? 'sending' : 'idle'}</p></main>`

let base = ''
let stop = (): void => {}
let app = ''

beforeAll(async () => {
    ;({ app, base, stop } = await serveApp(
        {
            'index.abide': PAGE,
            ...HANDLERS,
            'layout.abide': `<script server>
${APP}</script>
`,
            'lib/marks.server.ts': 'export const marks: string[] = []\n',
            'invoices/[id]/index.abide': WHERE,
        },
        // 27.8 — read by the spawned server: one that coerces, and one that will not.
        { ...process.env, LIMIT: '9', FEATURE: 'maybe' },
    ))
}, 30_000)

afterAll(() => {
    stop()
    removeTemporaryModules()
})

// 37.3, 16.14 — THE RUNGS RUN PRE-ROUTING, IN REGISTRATION ORDER, the first outermost. THE REVERT:
// fold the rungs in `compose` from the front rather than the back; the header reads `inner`
// rewritten by nothing, or `outer()` wrapping nothing, rather than `outer(inner)`.
test('middleware wraps every lane, first registered outermost — 37.3, 16.14', async () => {
    const page = await Bun.fetch(`${base}/`)
    expect(page.status).toBe(200)
    expect(page.headers.get('x-onion')).toBe('outer(inner)')
    // 21.10, 22.9 — a rung's write through `response` lands on the page it wrapped.
    expect(page.headers.get('x-rung')).toBe('outer')

    const answer = await Bun.fetch(`${base}/probe/seen`)
    expect(answer.headers.get('x-onion')).toBe('outer(inner)')
})

// 42.6 — ONE SCOPE PER REQUEST. A handler reads what the rung wrote through `response` in the same
// request, which it only can if the rpc lane did not open a second scope under the one `App.fetch`
// opened. THE REVERT: have `answerRpc` call `inScope` again; the handler answers "none".
test('a handler shares the scope the middleware ran in — 42.6', async () => {
    const answer = await Bun.fetch(`${base}/probe/seen`)
    expect(await answer.json()).toBe('outer')
})

// 42.6 — A RUNG THAT HANDS `next` A NEW REQUEST IS STILL IN THE ONE SCOPE: what the rung outside it
// wrote through `response` is read inside, what the handler writes reaches the answer, and `request`
// is the request the lane was handed. THE REVERT: in `answerRequest`, open a scope for a request that
// is not the scope's own (`inScope(request, …)`); the handler reads "none" and its cookies are lost.
test('a rung that rewrites the request stays in the scope App.fetch opened — 42.6, 37.3', async () => {
    const rewrite = { headers: { 'x-rewrite': '1' } }
    const seen = await Bun.fetch(`${base}/probe/seen`, rewrite)
    expect(await seen.json()).toBe('outer')
    const asked = await Bun.fetch(`${base}/probe/rewritten`, rewrite)
    expect(await asked.json()).toBe('by the rung')
    const remembered = await Bun.fetch(`${base}/probe/remember`, {
        method: 'POST',
        headers: { 'x-rewrite': '1' },
    })
    expect(remembered.headers.getSetCookie().length).toBe(2)
})

// 16.16 — a rung that never calls `next` is the answer.
test('a rung short-circuits by returning — 16.16', async () => {
    const answer = await Bun.fetch(`${base}/short`)
    expect(await answer.text()).toBe('short-circuited')
})

// 37.3 — A ROOT RUNG ANSWERS AN ADDRESS NO ROUTE DOES, inside the request scope; an address it
// passes on is still a 404.
test('a root rung answers where no route does, ahead of the 404 — 37.3', async () => {
    const own = await Bun.fetch(`${base}/own`)
    expect(own.status).toBe(200)
    expect(await own.text()).toBe('own route for GET')
    expect((await Bun.fetch(`${base}/nowhere`)).status).toBe(404)
})

// 37.5 — AN UNEXPECTED THROW IS A 500 and is handed to `onError`. The script below reads the mark.
test('an unexpected throw is answered 500 — 37.5', async () => {
    expect((await Bun.fetch(`${base}/explode`)).status).toBe(500)
})

// 42.16 — UNDER `bun test`, `createApp` BOOTS A BUILD OF THE SOURCES AS THEY STAND, and never one
// they did not make: an `abide build` left beside the app from before an edit is not it. THE REVERT:
// drop the `NODE_ENV` test from `createApp`; it boots the build beside the app, which says `before`.
test('createApp under bun test boots the sources as they stand, not a build left beside them — 42.16', async () => {
    const fresh = temporaryModule({
        'package.json': JSON.stringify({
            name: 'fixture',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'src/index.abide': '<main><p id="fresh">before</p></main>',
        'host.test.ts': `import { expect, test } from 'bun:test'
import { createApp } from '@abide/abide/server'

test('boots', async () => {
    const app = await createApp()
    const page = await (await app.fetch(new Request('http://app.test/'))).text()
    await app.stop()
    expect(page).toContain('after')
}, 60_000)
`,
    })
    const built = await spawned([
        'bun',
        UNBUNDLED_BUILD,
        '--root',
        `${fresh}/src`,
        '--out',
        `${fresh}/.abide`,
    ])
    expect(built.exitCode).toBe(0)
    await Bun.write(
        `${fresh}/src/index.abide`,
        '<main><p id="fresh">after</p></main>',
    )
    const ran = await spawned(['bun', 'test', './host.test.ts'], { cwd: fresh })
    expect(`${ran.exitCode} ${ran.stderr.includes('1 pass')}`).toBe('0 true')
}, 90_000)

// 38.267 — A BUILD NAMED BY NO FLAG IS THE ONE 42.23 NAMES, whichever entry builds it: the unbundled
// build a test or a served build spawns reads `defaultBuild` as `abide` does. THE REVERT: hand
// `buildFlagged` a fixed `'web'` in `unbundledBuild.ts`, and an app with `src/macos/` is built as
// its web build, `.abide/macos` never written.
test('the unbundled build makes the Mac build of an app with src/macos/ where no flag names one — 38.267', async () => {
    const fresh = temporaryModule({
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        'src/macos/index.abide': '<main><p>the Mac build</p></main>',
    })
    const built = await spawned([
        'bun',
        UNBUNDLED_BUILD,
        '--root',
        `${fresh}/src`,
        '--out',
        `${fresh}/.abide`,
    ])
    expect(built.exitCode).toBe(0)
    expect(
        `${await Bun.file(`${fresh}/.abide/macos/compilation.json`).exists()} ${await Bun.file(`${fresh}/.abide/web/compilation.json`).exists()}`,
    ).toBe('true false')
}, 90_000)

// 38.100 — AN APP NOBODY BUILT IS BUILT, by a served build and by `createApp` outside a test. THE
// REVERT: drop the `build` call from `servedBuild`, and a served build reports nothing to serve while
// `createApp` throws that it found nothing to build.
test('the shell and createApp build an app nobody built — 38.100', async () => {
    const fresh = temporaryModule({
        'package.json': JSON.stringify({
            name: 'fixture',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'src/index.abide': '<main><p id="unbuilt">never built</p></main>',
        'host.ts': `import { createApp } from '@abide/abide/server'

const app = await createApp()
const page = await (await app.fetch(new Request('http://app.test/'))).text()
await app.stop()
console.log(JSON.stringify(page.includes('never built')))
`,
    })
    const started = await startApp(
        `${fresh}/src`,
        process.env,
        `${fresh}/.abide`,
    )
    try {
        expect(await (await Bun.fetch(`${started.base}/`)).text()).toContain(
            'never built',
        )
    } finally {
        started.stop()
    }
    await spawned(['rm', '-rf', `${fresh}/.abide`])
    expect(
        await lastLinePrinted<boolean>(['bun', `${fresh}/host.ts`], {
            cwd: fresh,
            env: { ...process.env, NODE_ENV: 'production' },
        }),
    ).toBe(true)
}, 90_000)

// 12.19 — A PAGE'S WATCH RUNS NOTHING IN THE RENDER A REQUEST ANSWERS, and the page is the markup
// its setup and build wrote. 12.5 — A HANDLER'S WATCH STOPS WHEN ITS REQUEST IS ANSWERED: it opens
// one over a global value per call, and a write after both calls wakes neither. THE REVERTS: have
// `setUpComponent` call the component without marking it — the page's tally `{ runs: 2, disposed:
// 2 }` where `{ runs: 0, disposed: 0 }` is due; drop the `releaseScope` `inReleasedScope` makes for
// `App.fetch` — the write wakes the dead calls, the handler's `runs` 4 where 2 are due.
test("a page's watch runs nothing in its render, and a handler's stops with its request — 12.19, 12.5", async () => {
    const fresh = appFixture({
        'lib/level.ts': `import { memo } from '@abide/abide'

export const level = memo(() => 0, { global: true })
let bumps = 0
;(globalThis as { bump?: () => void }).bump = () => level.set(++bumps)
export const tallyOf = (name: string): { runs: number; disposed: number } => {
    const tallies = ((globalThis as { tallies?: Record<string, { runs: number; disposed: number }> }).tallies ??= {})
    return (tallies[name] ??= { runs: 0, disposed: 0 })
}
export const counted = (name: string): (() => void) => {
    const tally = tallyOf(name)
    tally.runs += 1
    return () => {
        tally.disposed += 1
    }
}
`,
        'index.abide': `<script>
import { reactive, watch } from '@abide/abide'
import { counted, level } from '#src/lib/level.ts'

const shown = reactive(() => level())
watch(() => {
    shown
    return counted('page')
})
</script>

<main>page {shown}</main>`,
        'opens.rpc.ts': `import { watch } from '@abide/abide'
import { rpc } from '@abide/abide/server'
import { counted, level } from '#src/lib/level.ts'

export default rpc(() => {
    watch(() => {
        level()
        return counted('handler')
    })
    return 'opened'
})
`,
        'tests/host.test.ts': `import { expect, test } from 'bun:test'
import { flushSync } from '@abide/abide'
import { createApp } from '@abide/abide/server'

test('renders and calls twice', async () => {
    const app = await createApp()
    const pages: string[] = []
    for (const _ of [1, 2]) {
        const html = await (await app.fetch(new Request('http://app.test/'))).text()
        pages.push(html.slice(html.indexOf('<main>'), html.indexOf('</main>') + 7))
        await (await app.fetch(new Request('http://app.test/opens'))).text()
    }
    ;(globalThis as { bump?: () => void }).bump?.()
    flushSync()
    await app.stop()
    expect(pages).toEqual(['<main>page 0</main>', '<main>page 0</main>'])
    expect((globalThis as { tallies?: unknown }).tallies).toEqual({
        handler: { runs: 2, disposed: 2 },
    })
}, 60_000)
`,
    })
    const ran = await spawned(['bun', 'test', './tests/host.test.ts'], {
        cwd: fresh,
    })
    expect(`${ran.exitCode} ${ran.stderr.includes('1 pass')}`, ran.stderr).toBe(
        '0 true',
    )
}, 90_000)

// 42.5, 42.7, 42.8, 37.4, 37.5 — `createApp` IN PROCESS, with no socket. The script is the host.
//
// 17.8 — IN PROCESS IS WHERE A REASON PHRASE IS OURS TO GIVE: over a socket bun writes one into the
// status line itself, but a `Response` handed straight back reads '' until `stamp` names it. THE
// REVERT: drop the `statusText` default from `stamp`; `exploded` reads '500 '.
//
// 42.19 — A RUN GIVEN A PRINCIPAL IS SIGNED IN AS IT, with no request given and no principal cookie written.
// THE REVERT: drop `presumePrincipal` from `run`; `presumed` reads 'false undefined false'.
//
// 42.20, 42.21 — A FETCH GIVEN A PRINCIPAL AND A CALLER IS ANSWERED AS THEM, over the cookies its
// request carries, with neither cookie written; and a run given a caller alone reads it. THE REVERT:
// drop `presume(options)` from `fetch`; `who` reads 'false undefined from-cookie 0'. Drop
// `presumeCaller` from `presume`; `who` reads 'true grace from-cookie 0' and `ranAs` reads a caller
// minted in the given one's place.
test('createApp boots inside onStart, answers with no socket, and stops inside onStop — 42, 37.4, 17.8', async () => {
    await Bun.write(
        `${app}/lib/host.ts`,
        `import { principal } from '@abide/abide'
import { createApp, request, response } from '@abide/abide/server'
import { marks } from './marks.server.ts'

const app = await createApp()
const own = await app.fetch(new Request('http://app.test/own', { method: 'POST' }))
const exploded = await app.fetch(new Request('http://app.test/explode'))
const inRequest = await app.run(() => request().url, { request: new Request('http://app.test/x') })
let outside = ''
try {
    await app.run(() => request())
} catch (thrown) {
    outside = (thrown as Error).message.includes('22.1') ? 'threw' : 'wrong throw'
}
const presumed = await app.run(async () => {
    const resolved = (await principal.resolved) as { authenticated: boolean; id?: string }
    return \`\${resolved.authenticated} \${resolved.id} \${response().headers.getSetCookie().some((cookie) => cookie.startsWith('abide-principal='))}\`
}, { principal: { id: 'ada' } })
const asked = await app.fetch(
    new Request('http://app.test/probe/who', { headers: { cookie: 'abide-caller=from-cookie' } }),
    { principal: { id: 'grace' }, caller: 'one-browser' },
)
const written = asked.headers.getSetCookie().filter((cookie) => cookie.startsWith('abide-')).length
const who = \`\${await asked.json()} \${written}\`
const ranAs = await app.run(() => principal.caller.get(), { caller: 'two-browser' })
await app.stop()
console.log(JSON.stringify({ own: await own.text(), exploded: \`\${exploded.status} \${exploded.statusText}\`, inRequest, outside, presumed, who, ranAs, marks }))
`,
    )
    expect(
        await lastLinePrinted<Record<string, unknown>>(
            ['bun', `${app}/lib/host.ts`],
            { cwd: app },
        ),
    ).toEqual({
        own: 'own route for POST',
        exploded: '500 Internal Server Error',
        inRequest: 'http://app.test/x',
        outside: 'threw',
        presumed: 'true ada false',
        who: 'true grace one-browser 0',
        ranAs: 'two-browser',
        marks: [
            'before start',
            'after start',
            'error: the app route blew up',
            'stopped',
        ],
    })
}, 30_000)

// 42.14 — `await using` STOPS THE APP where its block ends, through `stop` itself. THE REVERT: drop
// `[Symbol.asyncDispose]` from the `App` `createApp` returns; `await using` throws a TypeError at
// the declaration and the script exits non-zero.
test('an App held by await using stops when its block ends — 42.14', async () => {
    await Bun.write(
        `${app}/lib/disposed.ts`,
        `import { createApp } from '@abide/abide/server'
import { marks } from './marks.server.ts'

{
    await using held = await createApp()
    marks.push(held[Symbol.asyncDispose] === held.stop ? 'held' : 'a second stop')
}
console.log(JSON.stringify(marks))
`,
    )
    expect(
        await lastLinePrinted<string[]>(['bun', `${app}/lib/disposed.ts`], {
            cwd: app,
        }),
    ).toEqual(['before start', 'after start', 'held', 'stopped'])
}, 30_000)

// 42.3 — AN APP IS ANSWERED BEFORE IT IS SERVED: `createApp` boots it and `App.fetch` answers, and
// no socket is bound until `listen`. `PORT` names a port nothing holds, which a `Bun.serve` given no
// port would bind, so an app that bound one is reached there. THE REVERT: `await app.listen()` in
// `createApp` before it returns; `served` reads 200 where `refused` is due.
test('createApp answers fetch with no socket bound until listen — 42.3', async () => {
    const probe = Bun.listen({
        hostname: '127.0.0.1',
        port: 0,
        socket: { data() {} },
    })
    const port = probe.port
    probe.stop(true)
    await Bun.write(
        `${app}/lib/unbound.ts`,
        `import { createApp } from '@abide/abide/server'

const app = await createApp()
const fetched = await app.fetch(new Request('http://app.test/own'))
const served = await fetch('http://127.0.0.1:${port}/own').then(
    (answer) => answer.status,
    () => 'refused',
)
await app.stop()
console.log(JSON.stringify({ fetched: await fetched.text(), served }))
`,
    )
    expect(
        await lastLinePrinted<Record<string, unknown>>(
            ['bun', `${app}/lib/unbound.ts`],
            { cwd: app, env: { ...process.env, PORT: String(port) } },
        ),
    ).toEqual({ fetched: 'own route for GET', served: 'refused' })
}, 30_000)

// 37.6 — A THROWING `onStart` FAILS HARD: a served build exits rather than serving. THE REVERT: catch
// around `compose(HOOKS.starts, …)` in `bootApp`; the command prints an address and serves.
test('a throwing onStart stops the server starting — 37.6', async () => {
    const broken = appFixture({
        'index.abide': PAGE,
        'layout.abide': `<script server>
import { onStart } from '@abide/abide/server'\n\nonStart(async () => {\n    throw new Error('no database')\n})\n</script>
`,
    })
    expect((await buildApp(broken)).exitCode).toBe(0)
    const started = await spawned([
        'bun',
        Bun.fileURLToPath(new URL('../bin/abide.ts', import.meta.url)),
        '--root',
        broken,
        '--out',
        `${broken}/.abide`,
        '--port',
        '0',
    ])
    expect(started.exitCode).not.toBe(0)
    expect(started.stderr).toContain('no database')
    expect(started.stdout).not.toContain('http://')
}, 30_000)

const CALLER_TRACE = '4bf92f3577b34da6a3ce929d0e0e4736'

// 24.1, 24.2, 24.5, 21.2 — THE CALLER'S TRACE IS ADOPTED, its sampling flag carried verbatim, and
// an outbound `traceparent` inside a span names THAT span as the parent — not the caller's, and
// not the request's own, which is what `traceresponse` names. THE REVERT: have `trace.headers` name
// `traceOf(scope).span` rather than `currentSpan(scope)`; the parent equals the response's span.
test('a traceparent is adopted and a span is the parent of what goes out — 24, 21.2', async () => {
    const answer = await Bun.fetch(`${base}/probe/traced`, {
        headers: { traceparent: `00-${CALLER_TRACE}-00f067aa0ba902b7-01` },
    })
    const body = (await answer.json()) as {
        id: string
        sampled: boolean
        parent: string
    }
    expect(body.id).toBe(CALLER_TRACE)
    expect(body.sampled).toBe(true)
    const responded = answer.headers.get('traceresponse') as string
    const [, respondedTrace, respondedSpan] = responded.split('-')
    const [, parentTrace, parentSpan, flags] = body.parent.split('-')
    expect(respondedTrace).toBe(CALLER_TRACE)
    expect(parentTrace).toBe(CALLER_TRACE)
    expect(flags).toBe('01')
    expect(parentSpan).not.toBe('00f067aa0ba902b7')
    expect(parentSpan).not.toBe(respondedSpan)
})

// 21.1, 21.2, 21.6 — EVERY ANSWER, a 404 and the bundle included; the referrer policy on a page.
test('every answer carries nosniff and traceresponse; a page its referrer policy — 21.1, 21.2, 21.6', async () => {
    for (const path of [
        '/',
        '/nowhere',
        '/probe/seen',
        '/__abide/client/none.js',
    ]) {
        const answer = await Bun.fetch(`${base}${path}`)
        expect(`${path} ${answer.headers.get('x-content-type-options')}`).toBe(
            `${path} nosniff`,
        )
        expect(answer.headers.get('traceresponse')).toMatch(
            /^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/,
        )
    }
    const page = await Bun.fetch(`${base}/`)
    expect(page.headers.get('referrer-policy')).toBe(
        'strict-origin-when-cross-origin',
    )
    // 21.3 — `ABIDE_OFFLINE` is off unless asked for (45.14), so no worker keeps the page.
    expect(page.headers.get('cache-control')).toBe('private, no-store')
})

// 21.18 — a page may not be framed unless the app says so. THE REVERT: drop the
// `content-security-policy` default from `DOCUMENT_HEADERS`; the header reads null.
test('a page may not be framed by default — 21.18', async () => {
    const page = await Bun.fetch(`${base}/`)
    expect(page.headers.get('content-security-policy')).toBe(
        "frame-ancestors 'none'",
    )
})

// 21.3 — A REFUSAL ABIDE ANSWERS AS TEXT is typed as text and uncached, through `stamp`'s rebuild
// for its reason phrase. THE REVERT: `notFoundResponse` as a bare `new Response('not found', …)`; the type
// reads `application/octet-stream`, which `nosniff` turns into a download, and `cache-control` null.
test('a refusal answered as text is typed and uncached — 21.3', async () => {
    const answer = await Bun.fetch(`${base}/__abide/client/none.js`)
    expect(answer.status).toBe(404)
    expect(answer.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
})

// 30.15, 30.16 — THE CLIENT ROUTER ASKING runs `middleware` and not the render: a go-ahead is a
// bodiless 204, and what a rung wrote or answered stands in its place. THE REVERT: drop the
// `NAVIGATION_HEADER` branch in `answerRequest`; the go-ahead reads 200 with the page's markup.
test('a navigation passes through middleware and is not rendered — 30.15, 30.16', async () => {
    const ask = (path: string) =>
        Bun.fetch(`${base}${path}`, {
            headers: { 'abide-navigation': '1' },
            redirect: 'manual',
        })
    const allowed = await ask('/invoices/42')
    expect(allowed.status).toBe(204)
    expect(await allowed.text()).toBe('')
    // 21.3 — a page answer, so the page default.
    expect(allowed.headers.get('cache-control')).toBe('private, no-store')
    const moved = await ask('/invoices/moved')
    expect(moved.status).toBe(302)
    expect(moved.headers.get('location')).toBe('/invoices/42')
    expect((await ask('/invoices/refused')).status).toBe(403)
})

// 23.1, 23.2, 23.6, 23.8 — THE PAGE LANE FILLS `route` before the page's setup runs, in the request's
// own instances, so two requests for two invoices each render their own. THE REVERT: build the four
// members with `reactive` rather than `ambient`; `answerRequest` imports `route.ts` before the
// provider is installed, the members are one per process, and the first request renders invoice 7.
test('a server-rendered page reads route and online — 23.1, 23.8', async () => {
    const [first, second] = await Promise.all([
        Bun.fetch(`${base}/invoices/42`).then((answer) => answer.text()),
        Bun.fetch(`${base}/invoices/7`).then((answer) => answer.text()),
    ])
    expect(first).toContain('/invoices/[id]|42|/invoices/42|false|true')
    expect(second).toContain('/invoices/[id]|7|/invoices/7|false|true')
})

// 31.15 — `route`'s FIVE VALUES ARE READ BY NAME, each as a name bound to a `Reactive` is: a member
// after one reaches the value. THE REVERT: drop `memberAccesses` from the classify pass; `route.name`
// is handed on as the `Reactive`, `toUpperCase` is not a member of one, and the page answers 500.
// 23.29 — and the index a server renders is 0.
test('route.name, params, url, navigating and index are read by name — 31.15, 23.29', async () => {
    const page = await (await Bun.fetch(`${base}/invoices/42`)).text()
    expect(page).toContain('/INVOICES/[ID]|42|/invoices/42|still|1')
})

// 46.15 — ON A SERVER THE OUTBOX ANSWERS NO CALLS, and nothing is in flight from it: both sides call
// `outbox` by one name, and the server's has nothing to show. THE REVERT: answer a call from
// `outbox` on a server; the page reads it where `none` is due.
test('outbox answers no calls on a server — 46.15', async () => {
    const page = await (await Bun.fetch(`${base}/invoices/42`)).text()
    expect(page).toContain('<p id="outbox">none|idle</p>')
})

// 22.2, 22.3 — THE REQUEST'S COOKIES, READ AND WRITTEN, the writes collected onto the answer as one
// `set-cookie` each. THE REVERT: merge the written headers with `set` rather than `append` in
// `applyWritten`; the answer carries 1 cookie of the 2 the handler wrote.
test('cookies reads the request and writes onto the response — 22.2, 22.3', async () => {
    const answer = await Bun.fetch(`${base}/probe/remember`, {
        method: 'POST',
        headers: { cookie: 'theme=dark; other=x' },
    })
    expect(await answer.json()).toBe('dark')
    const written = answer.headers.getSetCookie()
    expect(written).toHaveLength(2)
    expect(written[0]).toBe('seen=1; Path=/; SameSite=Lax')
    expect(written[1]).toBe('session=abc; Path=/; HttpOnly; SameSite=Lax')
})

// 22.9 — A LANE THAT BUILT ITS OWN `Response` still carries what was written: a root rung's.
test('a cookie written in a rung that answers reaches its answer — 22.9', async () => {
    const answer = await Bun.fetch(`${base}/own-cookie`)
    expect(answer.headers.getSetCookie()).toEqual([
        'from=own; Path=/; SameSite=Lax',
    ])
})

// 27.2, 27.3, 27.8 — THE ENVIRONMENT WINS OVER THE APP'S DEFAULTS, coerced to the default's type, and
// a value that will not coerce leaves the default standing; the name is derived from the app's
// `package.json`. THE REVERT: return `text` from `coerce` whatever the default's type; the limit
// arrives as "9" and the feature as "maybe".
test('config layers derived, onConfig and the environment — 27.2, 27.3, 27.8', async () => {
    const answer = await Bun.fetch(`${base}/probe/settings`)
    expect(await answer.json()).toEqual({
        limit: 9,
        feature: false,
        label: 'default',
        name: 'fixture',
        dataDir: true,
    })
})

// 25.1, 25.2, 21.3 — THE ACCOUNT, with the app's own fields winning each collision, never cached.
test('/__abide/health answers the account, the app winning collisions — 25.1, 25.2, 21.3', async () => {
    const answer = await Bun.fetch(`${base}/__abide/health`)
    // Answered as a handler's is (25.3), so with a handler's spelling of it.
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    // A load balancer is no caller: the check hands it no cookie to keep.
    expect(answer.headers.get('set-cookie')).toBeNull()
    const account = (await answer.json()) as Record<string, string>
    expect(account.version).toBe('the app wins')
    expect(account.db).toBe('up')
    expect(account.abide).toBe(abidePackage.version)
    expect(Number.isNaN(Date.parse(account.startedAt as string))).toBe(false)
})

// 25.6 — THE ACCOUNT NAMES THE BUILD ANSWERING, which a command reaching the app reads to refuse a
// server of the other build (38.278). THE REVERT: drop `build` from `reportHealth`'s account; it reads
// `undefined`.
test('/__abide/health names the build answering — 25.6', async () => {
    const account = (await (
        await Bun.fetch(`${base}/__abide/health`)
    ).json()) as Record<string, unknown>
    expect(account.build).toBe('web')
    // 25.7 — no `APP_LOGIN_URL`, so no login.
    expect(account.login).toBe(false)
})

// 25.5 — A REPORT THAT REFUSES IS THE ANSWER, at its own status, so a load balancer's check can read an
// app as down whatever a later report spells. THE REVERT: drop the `isFailed` arm from `reportHealth`;
// the refusal is merged as a record, the later report's `status: 'ok'` lands over its 503, and the
// check answers 200.
test('an onHealth report that refuses answers /__abide/health at its status — 25.5', async () => {
    const answer = await Bun.fetch(`${base}/__abide/health`, {
        headers: { 'x-down': '1' },
    })
    expect(answer.status).toBe(503)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    const refusal = (await answer.json()) as { detail: string }
    expect(refusal.detail).toBe('The database does not open.')
})

// 42.4 — A HOOK `onStart` WRAPS OBSERVES NO PORT: what it is handed boots the app and answers nothing,
// since the boot binds no socket (42.3). THE REVERT: type `start` as `() => Promise<{ port: number }>`;
// the read below type-checks, and `bun run typecheck` reports the directive unused.
test('the boot onStart wraps answers no port — 42.4', () => {
    const unfile = onStart(async (start) => {
        const booted = await start()
        // @ts-expect-error — the boot answers nothing, so there is no port to read.
        void booted.port
    })
    unfile()
    expect(typeof unfile).toBe('function')
})

// 35.2, 35.25, 37.7 — A BUILD'S LAYOUT STANDS INSIDE THE ONE AT ITS ROUTE OUTSIDE BOTH, and its hooks
// follow that one's: the native build renders the shared layout around the native one, and its
// `onConfig` merges over the shared layout's, where the web build has neither. Under `zines/`, so
// the native layout's path sorts AHEAD of the shared one's and nothing but the rule puts it inside.
// THE REVERT: sort `layouts` in `routesOf` by depth alone; the native build's page reads `native
// shared`. Drop the `platform` arm from `byRoute`; `label` reads `shared` in the native build. Drop
// the `errors.sort` from `routesOf`; under `archive/`, which sorts ahead of `macos/`, the native
// build's missing page is painted by the shared error page.
test('a build directory layout nests inside the shared one, and its onConfig merges over it — 35.25, 37.7', async () => {
    const split = temporaryModule({
        'package.json': JSON.stringify({
            name: 'fixture',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'src/macos/zines/layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'
onConfig(() => ({ LABEL: 'macos' }))
</script>
<section data-layout="native"><slot/></section>`,
        'src/zines/layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'
onConfig(() => ({ LABEL: 'shared' }))
</script>
<div data-layout="shared"><slot/></div>`,
        'src/zines/index.abide': '<p>zines</p>',
        'src/archive/error.abide': '<p>shared error</p>',
        'src/macos/archive/error.abide': '<p>native error</p>',
        'src/zines/label.rpc.ts': `import { config, rpc } from '@abide/abide/server'
export default rpc(() => config.get().LABEL as string)
`,
        'host.ts': `import { createApp } from '@abide/abide/server'

const app = await createApp({ build: process.argv[2] as 'macos' | 'web' })
const page = await (await app.fetch(new Request('http://app.test/zines'))).text()
const label = await (await app.fetch(new Request('http://app.test/zines/label'))).json()
const missing = await (await app.fetch(new Request('http://app.test/archive/missing', { headers: { accept: 'text/html' } }))).text()
await app.stop()
const order = [...page.matchAll(/data-layout="(\\w+)"/g)].map((found) => found[1]).join(' ')
const error = /(\\w+) error/.exec(missing)?.[1]
console.log(JSON.stringify({ order, label, error }))
`,
    })
    const ran = async (build: 'macos' | 'web') =>
        lastLinePrinted<{ order: string; label: string; error: string }>(
            ['bun', `${split}/host.ts`, build],
            { cwd: split, env: { ...process.env, NODE_ENV: 'production' } },
        )
    expect(await ran('macos')).toEqual({
        order: 'shared native',
        label: 'macos',
        error: 'native',
    })
    expect(await ran('web')).toEqual({
        order: 'shared',
        label: 'shared',
        error: 'shared',
    })
}, 90_000)

// 38.274 — `build()` IS THE BUILD THE WORK WAS MADE FOR, on the server that entered it and in the
// browser bundle made of it, where it is written in rather than read. THE REVERT: drop the
// `ABIDE_BUILD` line from `enterApp`; the native build's handler and page answer `web`. Drop the
// define from `clientBundle`; each build's bundle still reads `ABIDE_BUILD` off a `process` a
// browser has none of — and `ABIDE_DEV` the same, where its define is dropped (38.324).
test('build() reads the build on the server and is written into the browser bundle — 38.274', async () => {
    const split = temporaryModule({
        'package.json': JSON.stringify({
            name: 'fixture',
            type: 'module',
            imports: { '#src/*': './src/*' },
        }),
        'src/index.abide': `<script>
import { build, dev } from '@abide/abide'
</script>
<p>made for {build()}</p>
<p>dev is {String(dev())}</p>`,
        'src/macos/settings.abide': '<p>settings</p>',
        'src/made.rpc.ts': `import { build } from '@abide/abide'
import { rpc } from '@abide/abide/server'
export default rpc(() => build())
`,
        // 38.324 — and nothing a built app runs is `abide dev`'s.
        'src/isDev.rpc.ts': `import { dev } from '@abide/abide'
import { rpc } from '@abide/abide/server'
export default rpc(() => dev())
`,
        'host.ts': `import { createApp } from '@abide/abide/server'

const app = await createApp({ build: process.argv[2] as 'macos' | 'web' })
const page = await (await app.fetch(new Request('http://app.test/'))).text()
const made = await (await app.fetch(new Request('http://app.test/made'))).json()
const dev = await (await app.fetch(new Request('http://app.test/isDev'))).json()
await app.stop()
console.log(JSON.stringify({ page: /made for (\\w+)/.exec(page)?.[1], made, dev, pageDev: /dev is (\\w+)/.exec(page)?.[1] }))
`,
    })
    const ran = async (build: 'macos' | 'web') => {
        const read = await lastLinePrinted<{
            page: string
            made: string
            dev: boolean
            pageDev: string
        }>(['bun', `${split}/host.ts`, build], {
            cwd: split,
            env: { ...process.env, NODE_ENV: 'production' },
        })
        let reads = 0
        for (const file of new Bun.Glob(`.abide/${build}/client/*.js`).scanSync(
            split,
        ))
            if (
                (await Bun.file(`${split}/${file}`).text()).includes(
                    'ABIDE_BUILD',
                ) ||
                (await Bun.file(`${split}/${file}`).text()).includes(
                    'ABIDE_DEV',
                )
            )
                reads += 1
        return { ...read, reads }
    }
    expect(await ran('macos')).toEqual({
        page: 'macos',
        made: 'macos',
        dev: false,
        pageDev: 'false',
        reads: 0,
    })
    expect(await ran('web')).toEqual({
        page: 'web',
        made: 'web',
        dev: false,
        pageDev: 'false',
        reads: 0,
    })
}, 90_000)

// 27.17 — `.env.<build>` IS READ OVER `.env` IN THAT BUILD ALONE, and never over what the process was
// started with. THE REVERT: drop the `buildEnvironment` call from `enterApp`; the native build reads
// `.env`'s `shared`.
test('.env.macos is read over .env in the native build alone — 27.17', async () => {
    const split = temporaryModule({
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        '.env': 'LABEL=shared\nKEPT=file\n',
        '.env.macos': 'LABEL="native"\nKEPT=native\n',
        'src/index.abide': '<p>shared</p>',
        'src/macos/only.abide': '<p>macos</p>',
        'src/label.rpc.ts': `import { rpc } from '@abide/abide/server'
export default rpc(() => [process.env.LABEL ?? null, process.env.KEPT ?? null])
`,
        'host.ts': `import { createApp } from '@abide/abide/server'

const app = await createApp({ build: process.argv[2] as 'macos' | 'web' })
const read = await (await app.fetch(new Request('http://app.test/label'))).json()
await app.stop()
console.log(JSON.stringify(read))
`,
    })
    const ran = (build: 'macos' | 'web') =>
        lastLinePrinted<string[]>(['bun', `${split}/host.ts`, build], {
            cwd: split,
            env: { ...process.env, NODE_ENV: 'production', KEPT: 'started' },
        })
    expect(await ran('macos')).toEqual(['native', 'started'])
    expect(await ran('web')).toEqual(['shared', 'started'])
}, 90_000)

// 42.24, 37.32 — BOTH BUILDS BOOT IN ONE PROCESS, each over its own tables and hooks: the web build
// booted after the native one answers the page, the handler and the middleware under `src/web/`,
// none of the native build's under `src/macos/`, and the handler the native build relays (23.39)
// as the file rather than the stand-in. THE REVERT: key the runtime's tables at one directory
// whichever build (`tablePath`); the web build answers the native one's table — `signIn` 404,
// `only` 200, `hello` 503 and no `x-build`. Drop `entered` from `rootRungs`; `home` reads `web,
// macos`. Hand the stand-in at the file's own path, as `RPC_FILE_FACE` did; the web build's `hello`
// is the native build's relay, 503. Drop the tables from `carriers` in `addCompilation`; the web build's
// table is handed the stand-in, and its `hello` 503.
test('a second build booted in one process answers its own pages, handlers and middleware — 42.24, 37.32', async () => {
    const split = temporaryModule({
        'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
        'src/index.abide': '<p>shared</p>',
        'src/macos/only.abide': `<script>
import hello from '../web/hello.rpc.ts'
</script>
<p>macos {typeof hello}</p>`,
        'src/macos/layout.abide': `<script server>
import { middleware } from '@abide/abide/server'
middleware(async (next) => { const answered = await next(); answered.headers.append('x-build', 'macos'); return answered })
</script>
<slot />`,
        'src/web/layout.abide': `<script server>
import { middleware } from '@abide/abide/server'
middleware(async (next) => { const answered = await next(); answered.headers.append('x-build', 'web'); return answered })
</script>
<slot />`,
        'src/web/signIn/index.abide': '<p>sign in</p>',
        'src/web/hello.rpc.ts': `import { rpc } from '@abide/abide/server'
export default rpc(() => 'web hello')
`,
        'host.ts': `import { createApp } from '@abide/abide/server'

const read = async (build: 'macos' | 'web') => {
    const app = await createApp({ build })
    const home = await app.fetch(new Request('http://app.test/'))
    const signIn = await app.fetch(new Request('http://app.test/signIn'))
    const only = await app.fetch(new Request('http://app.test/only'))
    const hello = await app.fetch(new Request('http://app.test/hello'))
    const answer = { home: home.headers.get('x-build'), signIn: signIn.status, only: only.status, hello: hello.status === 200 ? await hello.json() : hello.status }
    await app.stop()
    return answer
}
console.log(JSON.stringify([await read('macos'), await read('web')]))
`,
    })
    expect(
        await lastLinePrinted<unknown>(['bun', `${split}/host.ts`], {
            cwd: split,
            env: { ...process.env, NODE_ENV: 'production' },
        }),
    ).toEqual([
        // 23.39 — the native build's is the stand-in relaying it, with no web build to reach.
        { home: 'macos', signIn: 404, only: 200, hello: 503 },
        { home: 'web', signIn: 200, only: 404, hello: 'web hello' },
    ])
}, 90_000)
