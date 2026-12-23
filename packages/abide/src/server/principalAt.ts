// 26.31-26.36 — `principal.at`, AS A SERVER DOES IT: the other app's own `principal` document read
// through `at` (16.134), so the seal kept for that app is its bearer (38.287); the login every other
// login is (38.288); and the seal forgotten. A page asks through the three handlers mounted here,
// each doing what `principal.at` does on this server (26.36).

import {
    PRINCIPAL_AT_ADDRESS,
    PRINCIPAL_AT_CLEAR_ADDRESS,
    PRINCIPAL_AT_LOGIN_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { build } from '#shared/build.ts'
import { type Failed, isFailed } from '#shared/Failed.ts'
import type { Principal } from '#shared/principal.ts'
import {
    appAddressOf,
    type PRINCIPAL_AT,
    principalAt,
    principalOf,
} from '#shared/principalAt.ts'
import { untracked } from '#shared/reactive/tracking.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { reachedWebBuild } from './elsewhere.ts'
import { logIn, refuseConfigured, SEALS } from './heldSeals.ts'
import { mountedOwn } from './mountHandlers.ts'
import { principalDocument } from './principal.ts'

/**
 * The app `url` names, with no trailing slash, else the web build (26.33) — or the refusal saying why
 * there is none: 26.34 in the web build.
 */
function appOf(
    url: string | undefined,
): string | Failed<'HttpError', undefined> {
    if (build() === 'web')
        return refuse(
            501,
            "principal.at is the Mac and Linux builds': the web build keeps no seal for another app and has no browser to log in through. Read it from one of those. RULEBOOK 26.34.",
        )
    if (url === undefined)
        return reachedWebBuild('principal.at reads the web build')
    const app = appAddressOf(url)
    return app instanceof Error ? refuse(400, app.message) : app
}

/** 26.31 — the app's own `principal` document, as it answers this app; a refusal is the one 26.23 reads. */
async function documentAt(url: string | undefined): Promise<Principal> {
    const app = appOf(url)
    if (isFailed(app)) return principalOf(app)
    // UNTRACKED: the call is a value of its own, and a document reading it would run again as it
    // landed, making another call — without end.
    return untracked(readAt, app, undefined)
}

async function readAt(app: string): Promise<Principal> {
    const read = principalDocument.at(
        app,
    ) as unknown as () => Promise<Principal>
    try {
        return await read()
    } catch (refusal) {
        if (isFailed(refusal)) return principalOf(refusal)
        throw refusal
    }
}

/** 26.35 — `action` done for the app `url` names, or its refusal thrown. */
async function forApp(
    url: string | undefined,
    action: (app: string) => Promise<void>,
): Promise<void> {
    const app = appOf(url)
    if (isFailed(app)) throw app
    await action(app)
}

export const SERVER_PRINCIPAL_AT: typeof PRINCIPAL_AT = {
    document: documentAt,
    login: (url) => forApp(url, (app) => logIn(app)),
    clear: (url) =>
        forApp(url, async (app) => {
            refuseConfigured(app, 'forget')
            await SEALS.delete(app)
        }),
}

/** A page's `url`, none for the web build. */
type Asked = { url?: string | undefined } | undefined

// 26.36 — A PAGE'S `principal.at`, answered by its own server: the document read at each call, as
// a `GET` through `at` is (16.136), and `login` and `clear` done as this server's `principal.at`
// does them, which reloads its own.
export const PRINCIPAL_AT_MOUNTS = [
    mountedOwn(
        PRINCIPAL_AT_ADDRESS,
        'principalAt',
        rpc((asked: Asked) => documentAt(asked?.url), UNLISTED),
    ),
    mountedOwn(
        PRINCIPAL_AT_LOGIN_ADDRESS,
        'principalAtLogin',
        rpc.POST((asked: Asked) => principalAt(asked?.url).login(), UNLISTED),
        'POST',
    ),
    mountedOwn(
        PRINCIPAL_AT_CLEAR_ADDRESS,
        'principalAtClear',
        rpc.POST((asked: Asked) => principalAt(asked?.url).clear(), UNLISTED),
        'POST',
    ),
] as const
