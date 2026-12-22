// 38.109 — `@abide/abide/test`, PRELOADED BY `bun test`: the app's compilation served before any test
// file is loaded, so a test imports a `.abide` as any module — beside the code it tests, at the top
// of the file, with no `createApp` run first. Bun loads every import of a file before it evaluates
// any, so registering the compilation from inside a test is always too late; a preload is the
// one place that runs first. The build is `createApp`'s own under `bun test` (42.16), so a test that
// boots the app afterwards reuses it rather than building twice.

import { beforeEach } from 'bun:test'

import { forgetMediaQueries } from '#shared/media.ts'
import { forgetPrincipalMembers } from '#shared/principal.ts'
import { invalidate } from '#shared/reactive/index.ts'
import { keepLoads } from '#shared/reactive/producer.ts'

import { importConfigured } from './abideModules.ts'
import { processBuild, servedBuild, spawnedBuild } from './appBuild.ts'
import { buildEnvironment } from './buildEnvironment.ts'
import { buildsOf, defaultBuild } from './buildsOf.ts'
import { addDerived, APP_PACKAGE, packageUnder } from './config.ts'
import { appRoot } from './createApp.ts'
import { LOGIN_BROWSER, SEALS } from './heldSeals.ts'
import { refusedLogin } from './loginAs.ts'
import { openTestSession } from './requestScope.ts'

// 38.200 — the loads `settled` waits on, kept from here on and in no process that did not load this.
keepLoads()

const root = appRoot(undefined)

// 38.334 — A TEST KEEPS NO LOGIN A PERSON KEPT, AND OPENS NO BROWSER: seals are this process's memory
// alone, and a login is refused until a `loginAs` names the app that answers it.
const keptInMemory = new Map<string, string>()
SEALS.get = async (app) => keptInMemory.get(app) ?? null
SEALS.set = async (app, seal) => {
    keptInMemory.set(app, seal)
}
SEALS.delete = async (app) => {
    keptInMemory.delete(app)
}
LOGIN_BROWSER.open = refusedLogin

// 38.224 — THE IDENTITY `createApp` BOOTS UNDER, the app's own `package.json` as `serveApp` reads it,
// from before the first test: a database a test opens outside `createApp` is the file one inside
// opens, and the file a thread that call starts is handed (55.15).
if (root !== undefined) APP_PACKAGE.current = packageUnder(root)

// 38.120 — a sign-in seals under test where the app declared no secret: derived, so the app's
// `onConfig` default and the env both still win (27.2), where an env value would beat the default.
// The invalidation it makes re-resolves the identity above too.
addDerived({ ABIDE_PRINCIPAL_SECRET: 'abide-test-principal-secret' })

// A run from a directory that holds no app preloads nothing — nor from a workspace's root, whose
// packages' `.abide` files are each their own app's rather than one app laid out across them.
// Fresh whatever `NODE_ENV` says: `bun test` sets it only where nothing else has.
//
// AND THE DEFAULTS THE APP FILES, which a test reads with no layout rendered and no `createApp` run.
if (root !== undefined && !(await isWorkspaceRoot(root))) {
    // 42.25 — EVERY OTHER BUILD STARTS HERE, before any test: a child a test starts is killed when
    // that test times out, and a cold build outlasts bun's five seconds.
    const standing = defaultBuild(root)
    const standingBuilt = processBuild(root, true, standing)
    standingBuilt.catch(() => {})
    // 38.109 — AND EACH IS SERVED, so a test imports a `.abide` under that build's directory too.
    // Served BEFORE the default build: a file every build compiles is answered by the compile
    // served last, which is the default build's — the one `build()` answers in the test. A build
    // that failed serves nothing, and `createApp` naming it reports why.
    const others: Promise<unknown>[] = []
    for (const each of buildsOf(root))
        if (each !== standing)
            others.push(
                processBuild(root, true, each)
                    .then((out) => servedBuild(root, out, undefined, each))
                    .catch(() => {}),
            )
    await Promise.all(others)
    const served = await servedBuild(
        root,
        await standingBuilt,
        spawnedBuild,
        standing,
    )
    if (served !== undefined) {
        // 38.274 — a test reads the build `createApp` boots, before any boots it (42.23).
        process.env.ABIDE_BUILD = served.origin.build
        // 27.17 — and its `.env.<build>`, before a test reads the configuration.
        await buildEnvironment(served.origin.build)
        await importConfigured(served.table)
    }
}

// 38.133 — EACH TEST STARTS COLD: a handler's answer another test settled is otherwise served at once
// to the next in the process, so a test passes or fails by the order `bun test` happened to run it in
// — and, a test being a browser of its own (38.212), an answer a rung admitted one caller to is
// served to the next caller unasked. Outside the test runner — a bench or a script importing
// `mount`'s module — there is no runner to register with, and nothing to reset.
//
// 38.198 — AND EACH TEST WAITS ON ITS OWN LOADS: a value an earlier test left loading — a stream
// still open, a call nothing answered — is that test's, and `settled` in this one does not wait on it.
//
// 38.212 — AND EACH TEST IS A FRESH BROWSER: a session of its own, signed out, that what it calls
// outside every request reads as the request. The principal's members are built again from it:
// built before, outside every request, they hold the last test's, or what 22.1 threw there.
//
// 38.213 — AND EACH TEST ASKS ITS OWN `matchMedia`: a query an earlier test asked is otherwise held
// with that test's list, and a fake this test installs is never asked.
let first = true
try {
    beforeEach(() => {
        keepLoads()
        openTestSession(
            typeof location === 'undefined'
                ? 'http://localhost/'
                : location.href,
        )
        forgetPrincipalMembers()
        forgetMediaQueries()
        if (!first) invalidate()
        first = false
    })
} catch {}

async function isWorkspaceRoot(directory: string): Promise<boolean> {
    const manifest = Bun.file(`${directory}/package.json`)
    if (!(await manifest.exists())) return false
    const json = (await manifest.json()) as { workspaces?: unknown }
    return json.workspaces !== undefined
}

export { loginAs } from './loginAs.ts'
export { settled } from './settled.ts'
export { type Mounted, mount } from './testMount.ts'
