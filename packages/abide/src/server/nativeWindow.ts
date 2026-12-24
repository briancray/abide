// 44.77, 44.79, 44.100 — THE NATIVE APP'S WINDOW, as the server knows it: the credential the process
// minted for it and its window carries in a cookie, and the window's latest request with the app it
// reached. What a request from the window is told apart by — the bridge lending it this machine's
// Claude Code, a report carrying the server's lines, a conversation run before the window has asked
// anything — read here rather than off the bridge or the assistant, which each only ask.

import { randomToken } from '#shared/randomToken.ts'

import { askerOf } from './askerOf.ts'
import { CALLER_COOKIE } from './callerOf.ts'
import { cookieOf } from './cookieOf.ts'
import { PRINCIPAL_COOKIE } from './PRINCIPAL_COOKIE.ts'
import {
    type AnsweringApp,
    request,
    type RequestScope,
    scopeFor,
} from './requestScope.ts'

/** The cookie the native app's window carries its credential in. 44.79. */
const NATIVE_COOKIE = 'abide-native-credential'

/**
 * The `set-cookie` handing the window `secret`: the host's and not the port's, so the app on
 * loopback reads it too, and `SameSite=Strict`, so a page of any other site cannot send it there.
 */
export function windowCookie(secret: string): string {
    return `${NATIVE_COOKIE}=${secret}; Path=/; HttpOnly; SameSite=Strict`
}

// The credential, `''` outside the native app; the window's latest request as a tool call carries
// it, and the app it reached — or, before it has made one, the app booted last; and the caller a
// conversation before the window's first request is, minted once: a bridge pairs with a browser
// (44.13), and the window has not been handed one yet. 38.360 — and the seal the window is signed in
// with, `keepSeal` told of each other one, where the native app keeps it for its own commands.
const WINDOW: {
    secret: string
    asker: Request | undefined
    app: AnsweringApp | undefined
    caller: string | undefined
    seal: string | undefined
    keepSeal: ((seal: string | undefined) => void) | undefined
} = {
    secret: '',
    asker: undefined,
    app: undefined,
    caller: undefined,
    seal: undefined,
    keepSeal: undefined,
}

/** Holds `secret` as the credential the native app's window carries. 44.79. */
export function holdWindowCredential(secret: string): void {
    WINDOW.secret = secret
}

/** The native app's window credential, or `undefined` outside the native app. 44.79, 44.100. */
function windowCredential(): string | undefined {
    return WINDOW.secret === '' ? undefined : WINDOW.secret
}

/** Whether `given` carries the native app's window credential. 44.79. */
function carriesWindowCredential(given: Request): boolean {
    if (WINDOW.secret === '') return false
    return cookieOf(given, NATIVE_COOKIE) === WINDOW.secret
}

/**
 * 44.127 — drops the window's credential from `given`'s cookies, in place: a request the network
 * listener receives never reads as the window's, whatever it carries.
 */
export function dropWindowCredential(given: Request): void {
    const header = given.headers.get('cookie')
    if (header === null || !header.includes(NATIVE_COOKIE)) return
    // the other cookies as sent, rather than decoded by a `CookieMap` and encoded again
    const kept: string[] = []
    for (const part of header.split(';')) {
        const trimmed = part.trim()
        if (trimmed !== '' && !trimmed.startsWith(`${NATIVE_COOKIE}=`))
            kept.push(trimmed)
    }
    if (kept.length === 0) given.headers.delete('cookie')
    else given.headers.set('cookie', kept.join('; '))
}

/** Whether the request being answered is from the native app's window, by its credential. 44.79. */
export function fromNativeWindow(): boolean {
    return carriesWindowCredential(request())
}

/** Keeps `given` as the window's latest request, where it carries the window's credential. 44.100. */
export function noteWindow(given: Request, app: AnsweringApp): void {
    if (!carriesWindowCredential(given)) return
    WINDOW.asker = askerOf(given)
    WINDOW.app = app
}

/** Holds `seal` as the one the window is signed in with, and tells `keep` of each that replaces it. 38.360. */
export function holdWindowSeal(
    seal: string | undefined,
    keep: (seal: string | undefined) => void,
): void {
    WINDOW.seal = seal
    WINDOW.keepSeal = keep
}

/**
 * 38.360 — the seal `given` carries, where it is the window's. ASKED BY THE LISTENER, not by
 * `App.fetch`: a `GET` over the socket mux is answered as its upgrade's request (16.93), whose
 * cookies may be from before a sign-in or a sign-out.
 */
export function noteWindowSeal(given: Request): void {
    if (WINDOW.keepSeal !== undefined)
        windowSealed(given, cookieOf(given, PRINCIPAL_COOKIE))
}

/** 38.360 — the window is signed in with `seal`, or with none, where `given` is a request of its. */
export function windowSealed(
    given: Request | undefined,
    seal: string | undefined,
): void {
    if (
        WINDOW.keepSeal === undefined ||
        WINDOW.seal === seal ||
        given === undefined ||
        !carriesWindowCredential(given)
    )
        return
    WINDOW.seal = seal
    WINDOW.keepSeal(seal)
}

/** 38.360 — `renewed` kept in place of `sent`, where a command sent the window's seal and it was refreshed. */
export function renewWindowSeal(
    sent: string | undefined,
    renewed: string,
): void {
    if (WINDOW.keepSeal === undefined || sent !== WINDOW.seal) return
    WINDOW.seal = renewed
    WINDOW.keepSeal(renewed)
}

/** 44.100 — the app a conversation runs through before the window has made a request of it. */
export function noteBooted(app: AnsweringApp): void {
    if (WINDOW.asker === undefined) WINDOW.app = app
}

/**
 * 44.100, 44.113 — the window's asker and a scope over it in the window's app, for a call no request
 * made; `undefined` outside the native app. The caller releases the scope.
 */
export function windowScope():
    { asker: Request; scope: RequestScope } | undefined {
    const asker = windowAsker()
    if (asker === undefined || WINDOW.app === undefined) return undefined
    return { asker, scope: scopeFor(asker, asker, WINDOW.app) }
}

/**
 * The window's latest request, or — 44.100, before it has made one — a request carrying the window's
 * credential, which the process minted and so holds before the window does, and a caller of its own.
 * `undefined` outside the native app.
 */
function windowAsker(): Request | undefined {
    if (WINDOW.asker !== undefined) return WINDOW.asker
    const credential = windowCredential()
    if (credential === undefined || WINDOW.app === undefined) return undefined
    WINDOW.caller ??= randomToken(16, 'hex')
    return new Request('http://localhost/', {
        headers: {
            cookie: `${NATIVE_COOKIE}=${credential}; ${CALLER_COOKIE}=${WINDOW.caller}`,
        },
    })
}
