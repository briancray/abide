// 26.31-26.37 — WHO THIS APP IS TO ANOTHER: the principal the app at a URL — its web build, by default
// — resolves for the seal this Mac app keeps for it (38.287), read as that app answers its own
// callers' document (26.17), the seal its bearer (26.28). The seal is sealed under the other app's
// secret, so its claims are never read here: what `resolved` holds is what that app resolved them to.
//
// ONE DOCUMENT PER APP, FOR THE WHOLE PROCESS (26.32): the seal is the Mac app's, kept in its keychain,
// not a caller's, so a request reads the one a job reads, and a login or a logout from anywhere — the
// Log In item, a page, a job — is the one every reader sees.
//
// A PAGE ASKS ITS OWN SERVER, which holds the seal (26.36): the document at `/__abide/principal/at`,
// and the two handlers beside it for `login` and `clear`. The server fills `PRINCIPAL_AT` with what it
// does itself (`#server/principalAt.ts`).

import {
    PRINCIPAL_AT_ADDRESS,
    PRINCIPAL_AT_CLEAR_ADDRESS,
    PRINCIPAL_AT_LOGIN_ADDRESS,
} from './ADDRESSES.ts'
import { answeredValue } from './answerOf.ts'
import { type Failed, isFailed, type Problem, problemOf } from './Failed.ts'
import { httpBaseOf } from './httpBaseOf.ts'
import { mounted } from './mount.ts'
import type { Principal } from './principal.ts'
import { cellOf } from './reactive/cellShape.ts'
import { processWide } from './reactive/index.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { rpcRequest } from './rpcRequest.ts'
import { seededDocument } from './seededDocument.ts'

/** Who this app is to the app at a URL, and the login and logout of it. 26.31. */
export type PrincipalAt = {
    /** Whether that app accepted the seal this app keeps for it. */
    authenticated: Reactive<boolean>
    /** When that seal lapses. */
    expiresAt: Reactive<string | undefined>
    /** That app's resolver having failed, or the read of it refused. */
    error: Reactive<Problem | undefined>
    /** What that app's `onPrincipal` made of the claims in the seal. */
    resolved: Reactive<Principal>
    /** 26.35 — logs this app in to that app as the `login` role does (38.294). */
    login(): Promise<void>
    /** 26.35 — forgets the seal this app keeps for that app. */
    clear(): Promise<void>
}

/** What `principal.at` asks of its side, by the URL it was handed, or `undefined` for the web build. */
type Asks = {
    document: (url: string | undefined) => Principal | Promise<Principal>
    login: (url: string | undefined) => Promise<void>
    clear: (url: string | undefined) => Promise<void>
}

/** A page's: its own server, which holds the seal (26.36). */
const BROWSER_PRINCIPAL_AT: Asks = {
    document: (url) => {
        const seeded = seededDocument<Principal>(
            PRINCIPAL_AT_ADDRESS,
            url === undefined ? undefined : { url },
        )
        return seeded instanceof Promise
            ? seeded.then(principalOf)
            : principalOf(seeded)
    },
    login: (url) => posted(PRINCIPAL_AT_LOGIN_ADDRESS, url),
    clear: (url) => posted(PRINCIPAL_AT_CLEAR_ADDRESS, url),
}

/** The slots `principal.at` asks through: a page's, which the server replaces. */
export const PRINCIPAL_AT: Asks = { ...BROWSER_PRINCIPAL_AT }

/**
 * The principal a load answered: the document, or — 26.23 — the unauthenticated one carrying its
 * refusal, so a member is never without a document (26.10).
 */
export function principalOf(
    loaded: Principal | Failed<string, unknown>,
): Principal {
    return isFailed(loaded)
        ? {
              authenticated: false,
              expiresAt: undefined,
              error: problemOf(loaded),
          }
        : loaded
}

async function posted(address: string, url: string | undefined): Promise<void> {
    const value = await answeredValue(
        rpcRequest('POST', mounted(address), url === undefined ? {} : { url }),
    )
    if (isFailed(value)) throw value
}

/** 26.31 — `url` with no trailing slash, or what refuses it where it is no http or https URL. */
export function appAddressOf(url: string): string | Error {
    return (
        httpBaseOf(url) ??
        new Error(
            `abide: \`principal.at\` was handed ${JSON.stringify(url)}, which is no http or https URL. RULEBOOK 26.31.`,
        )
    )
}

/** Each app's, by its URL with no trailing slash, `''` for the web build's — and its document. */
const HELD = new Map<
    string,
    { members: PrincipalAt; document: Reactive<Principal> }
>()

/**
 * Who this app is to the app at `url`, else to its web build (26.33): built on first access, one per
 * app (26.32).
 */
export function principalAt(url?: string): PrincipalAt {
    const app = url === undefined ? undefined : appAddressOf(url)
    if (app instanceof Error) throw app
    const held = HELD.get(app ?? '')
    if (held !== undefined) return held.members
    if (HELD.size === 0) heardLogIn()
    const document = processWide(() =>
        PRINCIPAL_AT.document(app),
    ) as unknown as Reactive<Principal>
    // 38.199 — what `settled` names the document by while a login or a logout is in flight.
    cellOf(document).label = `principal.at(${app ?? ''})`
    // 26.35 — DONE, THEN READ AGAIN, settling once it has landed: every member reads through the
    // document, and a refresh would serve the one it held until then (7.4). Read again where the
    // action failed too, so a login refused leaves the document that app answers rather than none.
    // 26.37 — THE READ IS WRITTEN IN AS A LOAD FROM THE START (4.2), so the document is loading for
    // the whole of the action and `settled` waits on a login a click started; its `.then` is taken
    // before the one below, so the document has landed by the time the action's own outcome settles.
    const reloaded = (
        action: (url: string | undefined) => Promise<void>,
    ): Promise<void> => {
        const done = action(app)
        const readAgain = () => PRINCIPAL_AT.document(app)
        const read = done.then(readAgain, readAgain)
        document.set(read)
        return read.then(() => done)
    }
    const members: PrincipalAt = {
        authenticated: processWide(() => document.get().authenticated),
        expiresAt: processWide(() => document.get().expiresAt),
        error: processWide(() => document.get().error),
        resolved: processWide(() => document.get()),
        login: () => reloaded(PRINCIPAL_AT.login),
        clear: () => reloaded(PRINCIPAL_AT.clear),
    }
    HELD.set(app ?? '', { members, document })
    return members
}

/**
 * 26.36 — THE LOG IN ITEM LOGGED IN, as the native app's window tells each page it shows: every
 * document this page holds is read again. A page alone: a server's members are the ones the item's
 * login reloaded.
 */
function heardLogIn(): void {
    if (typeof window === 'undefined') return
    window.addEventListener('abide:principal', () => {
        for (const { document } of HELD.values()) document.refresh()
    })
}
