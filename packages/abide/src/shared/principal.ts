// SECTION 26 — WHO IS CALLING, on both sides. Each member is its own `Reactive` (26.1) and the identity
// members read ONE document, resolved once per request (26.2, 26.14): the server resolves it from the
// sealed cookie (`#server/principal.ts`, which `installServer` fills `PRINCIPAL` with), and a browser loads it from
// `/__abide/principal` — the handler abide mounts there, seeded as any handler is (26.17).
//
// THE MEMBERS ARE BUILT ON FIRST ACCESS. A body runs when its value is built, so members built at
// import would load the document on every page whether anything read it or not.

import { PRINCIPAL_ADDRESS } from './ADDRESSES.ts'
import type { Problem } from './Failed.ts'
import { type PrincipalAt, principalAt, principalOf } from './principalAt.ts'
import { type PrincipalDevice, principalDevice } from './principalDevice.ts'
import { onPrincipalRotated } from './principalRotated.ts'
import { ambient } from './reactive/index.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { seededDocument } from './seededDocument.ts'

/**
 * The principal document: whether the caller is authenticated, and its claims.
 *
 * AN INTERFACE, as `Config` (27.12) and `Health` (25.4) are, so an app declares what its `onPrincipal` resolves to by merging into it, and
 * `principal.resolved()` reads those fields typed. A claim is absent for a caller who is not signed in,
 * so one declared without `?` is a promise the app is making about every reader.
 */
export interface Principal {
    [claim: string]: unknown
    authenticated: boolean
    expiresAt?: string | undefined
    error?: Problem | undefined
}

/** How long a seal `principal.seal` answers lasts, and what it opens: everything, or what `allow` lists. */
export type SealOptions = {
    /** In milliseconds. */
    ttl: number
    /** 26.70, 26.71 — the handlers it opens, and `'install'` for the native app's installer and updates. */
    allow?:
        | readonly (
              | 'install'
              | { address: string | undefined; methods: readonly string[] }
          )[]
        | undefined
}

/** A browser's defaults for the slots `principal` reads through. */
export const BROWSER_PRINCIPAL: {
    document: () => Principal | Promise<Principal>
    caller: () => string
    set: (claims: Record<string, unknown>) => Promise<void>
    presume: (claims: Record<string, unknown>) => Promise<void>
    seal: (claims: Record<string, unknown>, options: SealOptions) => string
    clear: () => void
} = {
    // 26.17 — seeded as any handler's answer is. 26.23 — a refused one is the unauthenticated
    // document carrying the refusal, as a resolver that failed is on the server (26.3), so
    // `principal` is never without a document (26.10). 41.27 — settled at once where the seed is.
    document: () => {
        const seeded = seededDocument<Principal>(PRINCIPAL_ADDRESS)
        return seeded instanceof Promise
            ? seeded.then(principalOf)
            : principalOf(seeded)
    },
    // 26.22.
    caller: () => {
        throw new Error(
            "abide: principal.caller was read in a browser. Which browser is calling is the server's to know. RULEBOOK 26.22.",
        )
    },
    set: () =>
        Promise.reject(
            new Error(
                'abide: principal.set runs where the sealed cookie is written — call it in a handler.',
            ),
        ),
    presume: () =>
        Promise.reject(
            new Error(
                'abide: principal.presume runs where a request is served — call it in a handler or a middleware rung.',
            ),
        ),
    seal: () => {
        throw new Error(
            'abide: principal.seal runs where the secret is held — call it in a handler. RULEBOOK 26.41.',
        )
    },
    clear: () => {
        throw new Error(
            'abide: principal.clear runs where the sealed cookie is written — call it in a handler.',
        )
    },
}

/**
 * The slots `principal` reads through: a browser's defaults, which the server replaces
 * (`#server/principal.ts`).
 */
export const PRINCIPAL: typeof BROWSER_PRINCIPAL = { ...BROWSER_PRINCIPAL }

type Members = {
    document: Reactive<Principal>
    authenticated: Reactive<boolean>
    expiresAt: Reactive<string | undefined>
    error: Reactive<Problem | undefined>
    resolved: Reactive<Principal>
    caller: Reactive<string>
}

let members: Members | undefined
let heardRotation = false

/** The principal's members, each its own `Reactive`, built on first access. */
export function principalMembers(): Members {
    if (members !== undefined) return members
    const document = ambient('principal.document')(() =>
        PRINCIPAL.document(),
    ) as unknown as Reactive<Principal>
    members = {
        document,
        authenticated: ambient('principal.authenticated')(
            () => document.get().authenticated,
        ) as unknown as Reactive<boolean>,
        expiresAt: ambient('principal.expiresAt')(
            () => document.get().expiresAt,
        ) as unknown as Reactive<string | undefined>,
        error: ambient('principal.error')(
            () => document.get().error,
        ) as unknown as Reactive<Problem | undefined>,
        resolved: ambient('principal.resolved')(() =>
            document.get(),
        ) as unknown as Reactive<Principal>,
        // 26.5 — NEEDS NO RESOLUTION: read off its own cookie, apart from the document.
        caller: ambient('principal.caller')(() =>
            PRINCIPAL.caller(),
        ) as unknown as Reactive<string>,
    }
    // 26.24 — A SIGN-IN OR SIGN-OUT A HANDLER ANSWERED reloads the document, and every member reads
    // through it: with everything else the tab holds where the call was not a `GET`, and alone
    // where it was. A REFRESH, not an invalidate: 7.4 keeps the document a click handler reads
    // served until the new one lands. Another tab's is heard too (`principalRotated.ts`); a
    // browser's alone: a server, which replaced these slots, answers no `abide-principal` to itself.
    // ONCE, and through whichever members stand: a test's session builds them again.
    if (!heardRotation) {
        heardRotation = true
        onPrincipalRotated((everything) => {
            if (!everything) members?.document.refresh()
        }, PRINCIPAL.document === BROWSER_PRINCIPAL.document)
    }
    return members
}

/**
 * Drops the members for the next access to build again — 38.212, as a test's session opens: built
 * before it, outside every request, they hold the last test's principal or what 22.1 threw there,
 * and a value that failed is served while it reloads.
 */
export function forgetPrincipalMembers(): void {
    members = undefined
}

/**
 * Who is calling (26.1): each member a `Reactive`, `set` / `clear` for the sealed cookie, and
 * `presume` for this request alone, `seal` for a machine's bearer (26.38) — and `at`, who this app is
 * to another (26.31).
 */
export const principal = {
    get authenticated(): Reactive<boolean> {
        return principalMembers().authenticated
    },
    get expiresAt(): Reactive<string | undefined> {
        return principalMembers().expiresAt
    },
    get error(): Reactive<Problem | undefined> {
        return principalMembers().error
    },
    get resolved(): Reactive<Principal> {
        return principalMembers().resolved
    },
    get caller(): Reactive<string> {
        return principalMembers().caller
    },
    set(claims: Record<string, unknown>): Promise<void> {
        return PRINCIPAL.set(claims)
    },
    presume(claims: Record<string, unknown>): Promise<void> {
        return PRINCIPAL.presume(claims)
    },
    seal(claims: Record<string, unknown>, options: SealOptions): string {
        return PRINCIPAL.seal(claims, options)
    },
    clear(): void {
        PRINCIPAL.clear()
    },
    at(url?: string): PrincipalAt {
        return principalAt(url)
    },
    device(code: string | Reactive<string>): PrincipalDevice {
        return principalDevice(code)
    },
}
