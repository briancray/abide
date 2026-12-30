// SECTION 26 — THE PRINCIPAL, RESOLVED ON A SERVER. The claims ride in a cookie the server sealed —
// a JWT signed HS256, the claims its payload beside `exp` and `iat`, signed rather than encrypted
// (26.11), so any service holding the secret can verify it — and so there is no
// store to look them up in and nothing to revoke (26.16). Resolved at most once per request (26.14),
// by `onPrincipal` where the app registered one, and the baseline is laid over what it answered (26.4).

import { PRINCIPAL_ADDRESS } from '#shared/ADDRESSES.ts'
import { fromBase64url, toBase64url } from '#shared/base64url.ts'
import { COOKIE_BYTES } from '#shared/COOKIE_BYTES.ts'
import { cookies } from '#shared/cookies.ts'
import { isFailed, problemOf } from '#shared/Failed.ts'
import { isRecord } from '#shared/isRecord.ts'
import { namedLogger } from '#shared/log.ts'
import { unmounted } from '#shared/mount.ts'
import {
    type PRINCIPAL,
    type Principal,
    principalMembers,
    type SealOptions,
} from '#shared/principal.ts'
import { PRINCIPAL_HEADER } from '#shared/PRINCIPAL_HEADER.ts'
import { refuse } from '#shared/refuse.ts'
import { reachOf, rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { bearerOf } from './bearerOf.ts'
import { callerOf, callerOrMint, mintCaller } from './callerOf.ts'
import { listSetting, positiveSetting } from './config.ts'
import { cookieOf } from './cookieOf.ts'
import { type Allows, HOOKS, inOrder } from './hooks.ts'
import { handlerKey, mountedOwn } from './mountHandlers.ts'
import { renewWindowSeal, windowSealed } from './nativeWindow.ts'
import { PRINCIPAL_COOKIE } from './PRINCIPAL_COOKIE.ts'
import {
    currentRequestScope,
    type RequestScope,
    type Sealed,
    within,
} from './requestScope.ts'
import { SEAL_HEADER } from './SEAL_HEADER.ts'
import { signInChanged } from './signInChanged.ts'

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000

const PRINCIPAL_LOG = namedLogger('abide:principal')

const ANONYMOUS: Principal = { authenticated: false }

function ttl(): number {
    return positiveSetting('ABIDE_PRINCIPAL_TTL', DEFAULT_TTL_MS)
}

/**
 * The secrets in `ABIDE_PRINCIPAL_SECRET`, signing one first.
 *
 * 36.5 — A LIST: the first secret signs, and every one verifies, so a secret can be rotated in.
 */
export function principalSecrets(): string[] {
    return listSetting('ABIDE_PRINCIPAL_SECRET')
}

/** The HMAC-SHA256 of `signed` under `secret`, to digest as bytes or as a JWT's unpadded base64url. */
function signature(secret: string, signed: string): Bun.CryptoHasher {
    return new Bun.CryptoHasher('sha256', secret).update(signed)
}

/** The JWT header a sign-in's seal carries. A seal is read under it or `ISSUED_HEADER`: HS256, never `none`. */
const JWT_HEADER = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))

// 26.40 — WHAT TELLS AN ISSUED SEAL FROM A SIGN-IN'S, in the signed header rather than the payload,
// where it would be a claim an app's own could collide with.
const ISSUED_HEADER = sealHeader('issued')

/** The header of a seal of `kind`: signed as a principal's is, and never read as one. */
export function sealHeader(kind: string, allow?: readonly string[]): string {
    return base64url(
        JSON.stringify({ alg: 'HS256', typ: `${kind}+jwt`, allow }),
    )
}

/**
 * What the issued seal `header` heads opens, or `undefined` where it heads none that says.
 *
 * 26.70 — IN THE SIGNED HEADER, as what tells an issued seal is, and so in no claim's way. A server
 * from before `allow` knows no such header, and reads the seal as none rather than as opening everything.
 */
function allowIn(header: string): readonly string[] | undefined {
    try {
        const { alg, typ, allow } = JSON.parse(
            new TextDecoder().decode(fromBase64url(header)),
        ) as Record<string, unknown>
        return alg === 'HS256' && typ === 'issued+jwt' && Array.isArray(allow)
            ? allow.map(String)
            : undefined
    } catch {
        return undefined
    }
}

function base64url(text: string): string {
    return toBase64url(new TextEncoder().encode(text))
}

/** The claims as a JWT (RFC 7519): their own members, with `exp` and `iat` in seconds. */
function seal(
    claims: Record<string, unknown>,
    expires: number,
    secret: string,
    header: string,
): string {
    const payload = base64url(
        JSON.stringify({
            ...claims,
            iat: Math.floor(Date.now() / 1000),
            exp: Math.floor(expires / 1000),
        }),
    )
    const signed = `${header}.${payload}`
    return `${signed}.${signature(secret, signed).digest('base64url')}`
}

/**
 * The claims and expiry a sealed cookie holds, or `undefined`.
 *
 * 26.13 — A BAD SIGNATURE, A LAPSED SEAL AND A MALFORMED COOKIE ARE ONE ANSWER: nothing.
 */
function unseal(sealed: string | null | undefined): Sealed | undefined {
    const header = sealed?.split('.', 1)[0] ?? ''
    const plain = header === JWT_HEADER || header === ISSUED_HEADER
    const allow = plain ? undefined : allowIn(header)
    if (!plain && allow === undefined) return undefined
    const opened = openedUnder(header, sealed)
    return opened === undefined
        ? undefined
        : { ...opened, issued: header !== JWT_HEADER, allow }
}

/**
 * The claims and expiry `sealed` holds under `header`, or `undefined`: a token naming another header —
 * another `alg`, `none` above all, or a seal of another kind — opens to nothing.
 */
export function openedUnder(
    header: string,
    sealed: string | null | undefined,
): Omit<Sealed, 'issued' | 'allow'> | undefined {
    if (sealed === null || sealed === undefined) return undefined
    const [named, payload, signed, ...rest] = sealed.split('.')
    if (named !== header || payload === undefined || rest.length > 0)
        return undefined
    try {
        const given = fromBase64url(signed ?? '')
        let verified = false
        for (const secret of principalSecrets()) {
            const expected = signature(secret, `${header}.${payload}`).digest()
            if (
                expected.length === given.length &&
                crypto.timingSafeEqual(expected, given)
            )
                verified = true
        }
        if (!verified) return undefined
        const opened: unknown = JSON.parse(
            new TextDecoder().decode(fromBase64url(payload)),
        )
        if (!isRecord(opened)) return undefined
        const { exp, iat: _, ...claims } = opened
        if (typeof exp !== 'number' || exp * 1000 <= Date.now())
            return undefined
        return { claims, expires: exp * 1000 }
    } catch {
        return undefined
    }
}

/** `claims` sealed until `expires` under the first principal secret, throwing where there is none, for `name`. */
export function sealedClaims(
    claims: Record<string, unknown>,
    expires: number,
    name = 'principal.set',
    header = JWT_HEADER,
): string {
    const [secret] = principalSecrets()
    if (secret === undefined)
        throw new Error(
            `abide: ${name} needs ABIDE_PRINCIPAL_SECRET to seal the claims with.`,
        )
    return seal(claims, expires, secret, header)
}

function writeSeal(claims: Record<string, unknown>, expires: number): void {
    const sealed = sealedClaims(claims, expires)
    // 26.20.
    const bytes = PRINCIPAL_COOKIE.length + 1 + sealed.length
    if (bytes > COOKIE_BYTES)
        throw new Error(
            `abide: principal.set would write a ${bytes}-byte cookie, over the ${COOKIE_BYTES} bytes a browser keeps. Seal less in the claims.`,
        )
    // 26.12.
    cookies().set(PRINCIPAL_COOKIE, sealed, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: Math.floor((expires - Date.now()) / 1000),
    })
    windowSealed(within('principal').request, sealed)
}

async function documentOf(
    claims: unknown,
    expires: number,
): Promise<Principal> {
    const baseline = {
        authenticated: true,
        expiresAt: new Date(expires).toISOString(),
        error: undefined,
    }
    const resolvers = inOrder(HOOKS.principal)
    if (resolvers.length === 0)
        return { ...(isRecord(claims) ? claims : {}), ...baseline }
    try {
        // 37.7 — EVERY RESOLVER, handed the claims, its answer merged over the ones before it.
        const resolved: Record<string, unknown> = {}
        for (const resolve of resolvers) {
            const answered = await resolve(claims)
            if (isRecord(answered)) Object.assign(resolved, answered)
        }
        return { ...resolved, ...baseline }
    } catch (thrown) {
        // 26.3 — a resolver that failed leaves the caller unauthenticated, and says why.
        PRINCIPAL_LOG.warning('onPrincipal threw', thrown)
        return {
            authenticated: false,
            expiresAt: undefined,
            error: problemOf(
                isFailed(thrown) ? thrown : refuse(500, 'onPrincipal failed'),
            ),
        }
    }
}

/**
 * Whether this request's caller is one any hook of `hooks` allows: `allowSnapshot`'s (38.297),
 * `allowRelease`'s (38.321) and `allowInstall`'s (38.331) gate, answering `unfiled` where the app files
 * none — closed for the first two, open for the third.
 */
export async function allowedBy(
    hooks: Parameters<typeof inOrder<Allows>>[0],
    unfiled = false,
): Promise<boolean> {
    const filed = inOrder(hooks)
    if (filed.length === 0) return unfiled
    const caller = await resolvePrincipal()
    for (const allows of filed) if (await allows(caller)) return true
    return false
}

/**
 * This request's principal, resolved from its cookie at most once.
 *
 * 26.14 — ONCE PER REQUEST, and 26.15 — a seal half spent is sealed again for another full life.
 */
function resolvePrincipal(): Promise<Principal> {
    const scope = within('principal')
    scope.principal ??= (async () => {
        const opened = openedSeal(scope)
        if (opened === null) return ANONYMOUS
        let expires = opened.expires
        const life = ttl()
        // 26.40 — an issued seal lapses when it was issued to, so whoever took one cannot renew it.
        if (
            !opened.issued &&
            expires - Date.now() < life / 2 &&
            scope.applied === false
        ) {
            expires = Date.now() + life
            // 26.29 — A SEAL CARRIED AS A BEARER IS REFRESHED IN A HEADER: its caller keeps it where a
            // cookie jar is not, and a cookie set on it would sign in a browser nobody asked about.
            if (cookies().get(PRINCIPAL_COOKIE) === null) {
                const renewed = sealedClaims(opened.claims, expires)
                scope.response.headers.set(SEAL_HEADER, renewed)
                renewWindowSeal(bearerOf(scope.request), renewed)
            } else writeSeal(opened.claims, expires)
        }
        return documentOf(opened.claims, expires)
    })()
    return scope.principal
}

/**
 * This request's principal, resolved from `claims` as a sealed cookie's are, with no cookie written,
 * by `name` — what it throws naming.
 *
 * 42.19, 42.20, 54.28 — `App.run`'s and `App.fetch`'s `principal`, `trustedIdentity`'s, and
 * `principal.presume` (26.27), which is why it throws where `principal.set` does.
 */
export function presumePrincipal(
    claims: Record<string, unknown>,
    name: string,
): Promise<Principal> {
    const scope = within(name)
    if (!isRecord(claims))
        throw new Error(
            `abide: ${name} takes an object of claims, as principal.set does. RULEBOOK 26.11.`,
        )
    return presumed(scope, claims, Date.now() + ttl())
}

/** `claims`, until `expires`, made `scope`'s principal: the document they resolve to. */
function presumed(
    scope: RequestScope,
    claims: Record<string, unknown>,
    expires: number,
): Promise<Principal> {
    const resolved = documentOf(claims, expires)
    scope.principal = resolved
    scope.opened = {
        claims: asSealed(claims),
        expires,
        issued: false,
        allow: undefined,
    }
    // 26.17 — the handler's answer, where a read before this made it, is what a page would seed.
    principalDocument.refresh()
    return resolved
}

/**
 * Signs this caller in with `claims` for the request being served alone, sealing nothing.
 *
 * 26.27 — as `principal.set` does, save the cookie and the answer's `abide-principal` header: a
 * member read before it reads what it resolved to, as one read after it does.
 */
async function presume(claims: Record<string, unknown>): Promise<void> {
    principalMembers().document.set(
        await presumePrincipal(claims, 'principal.presume'),
    )
    PRINCIPAL_LOG.debug('presume')
}

/** What this request's principal cookie, or else its bearer, opened to, read and verified once a request. */
function openedSeal(scope: RequestScope): Sealed | null {
    if (scope.opened === undefined)
        scope.opened =
            unseal(
                // 26.28 — the seal carried as a bearer is read as the cookie is, and only where there is
                // no cookie.
                cookies().get(PRINCIPAL_COOKIE) ?? bearerOf(scope.request),
            ) ?? null
    return scope.opened
}

/**
 * What the seal this request is signed in by opens, or `undefined` where it opens everything. 26.70.
 *
 * ASKED OF EVERY REQUEST, so a seal under either header that says nothing of it is passed over unverified:
 * a page of files is not a signature checked for each.
 */
export function sealAllows(request: Request): readonly string[] | undefined {
    const scope = within('principal')
    if (scope.opened === undefined) {
        const carried = cookieOf(request, PRINCIPAL_COOKIE) ?? bearerOf(request)
        if (
            carried === undefined ||
            carried.startsWith(`${JWT_HEADER}.`) ||
            carried.startsWith(`${ISSUED_HEADER}.`)
        )
            return undefined
    }
    return openedSeal(scope)?.allow
}

/** `allow` as a seal keeps it: each handler by its key below the mount, so moving the mount moves none. 26.72. */
function keptAllow(
    allow: NonNullable<SealOptions['allow']>,
): readonly string[] {
    const kept: string[] = []
    for (const opened of allow) {
        if (opened === 'install') {
            kept.push(opened)
            continue
        }
        const { address, methods } = opened
        if (address === undefined)
            throw new Error(
                'abide: principal.seal was given an `allow` listing a handler with no address yet, which nothing could open. RULEBOOK 26.72.',
            )
        for (const method of methods)
            kept.push(handlerKey(method, unmounted(address) ?? address))
    }
    return kept
}

/** `claims` as a later request opens them from their seal: through JSON, and `exp` and `iat` aside. */
function asSealed(claims: Record<string, unknown>): Record<string, unknown> {
    const { exp: _, iat: __, ...sealed } = JSON.parse(JSON.stringify(claims))
    return sealed
}

/** Who `opened` signs in, as one string: its claims as JSON, or `null`'s. 44.33. */
function identityOf(opened: Sealed | null): string {
    return JSON.stringify(opened === null ? null : opened.claims)
}

/**
 * The seal this request is signed in with by a person, or `null` where the caller is not
 * authenticated, or is by an issued seal, which is a machine's and is never sealed again (26.40).
 */
async function personsSeal(): Promise<Sealed | null> {
    const scope = within('login')
    const resolved = await resolvePrincipal()
    const opened = openedSeal(scope)
    return resolved.authenticated && opened !== null && !opened.issued
        ? opened
        : null
}

/** 26.44, 26.46 — whether this request is signed in by a person rather than by an issued seal. */
export async function signedInPerson(): Promise<boolean> {
    return (await personsSeal()) !== null
}

/** 26.45 — this request's principal sealed again for a full life, for the device login it approves. */
export async function handedSeal(): Promise<
    { token: string; expires: number } | undefined
> {
    const opened = await personsSeal()
    if (opened === null) return undefined
    const expires = Date.now() + ttl()
    return { token: sealedClaims(opened.claims, expires), expires }
}

/**
 * Who this request is signed in as, as one string.
 *
 * 44.33 — THE CLAIMS, NOT THE RESOLVED DOCUMENT: what `onPrincipal` reads off them can change
 * between requests, and a seal sealed again for another life (26.15) holds the same claims. Read
 * synchronously, off the cookie, so the pairing command stays a plain call.
 */
export function signedInAs(): string {
    return identityOf(openedSeal(within('agent.bridge')))
}

/**
 * The claims this request is signed in with — sealed in its cookie, or presumed (26.27) — or
 * `undefined` where it is signed in with none.
 *
 * 44.7 — THE CLAIMS, NOT THE RESOLVED DOCUMENT: a tool call answered as them resolves them through
 * `onPrincipal` again (42.20), as every request resolves its own.
 */
export function signedInClaims(): Record<string, unknown> | undefined {
    return openedSeal(within('assistant'))?.claims
}

/** Who `request` is signed in as, as `signedInAs` says it, read off its own cookie alone. 16.98. */
export function signedInBy(request: Request): string {
    return identityOf(
        unseal(cookieOf(request, PRINCIPAL_COOKIE) ?? bearerOf(request)) ??
            null,
    )
}

/**
 * Who a pairing code minted for `caller` signed in as `signedIn` is minted for, as a bridge is told it
 * (44.63): one string per sign-in — signed by the principal secret, so no claim is read off it — or,
 * signed out, one per browser, and never the same for two.
 */
export function holderOf(caller: string, signedIn: string): string {
    const [secret] = principalSecrets()
    return signedIn === 'null' || secret === undefined
        ? `browser.${new Bun.CryptoHasher('sha256').update(caller).digest('base64url')}`
        : `account.${signature(secret, signedIn).digest('base64url')}`
}

/**
 * Signs this caller in with `claims`, sealing them into the cookie.
 *
 * 26.8, 26.21 — AUTHENTICATES THIS CALLER, before the headers are out, leaving `caller` where it
 * was. The answer says so in `PRINCIPAL_HEADER`, which is what has the browser's `principal` load
 * the document again: the cookie it rides in is `HttpOnly`, and a `set-cookie` is a header no
 * `fetch` may read.
 */
async function set(claims: Record<string, unknown>): Promise<void> {
    const scope = within('principal.set')
    // 26.11 — THE CLAIMS ARE A JWT's PAYLOAD, so they are its members: an object, and nothing else.
    if (!isRecord(claims))
        throw new Error(
            'abide: principal.set takes an object of claims, which become the JWT payload. RULEBOOK 26.11.',
        )
    if (scope.applied)
        throw new Error(
            'abide: principal.set was called after the response headers went out, so the cookie cannot be written. RULEBOOK 26.21.',
        )
    const expires = Date.now() + ttl()
    writeSeal(claims, expires)
    scope.response.headers.set(PRINCIPAL_HEADER, 'set')
    const resolved = presumed(scope, claims, expires)
    // 44.34 — a status stream opened before this sign-in follows it.
    const caller = callerOf()
    if (caller !== undefined)
        signInChanged(caller, caller, identityOf(scope.opened ?? null))
    principalMembers().document.set(await resolved)
    PRINCIPAL_LOG.debug('set')
}

/**
 * Signs this caller out and rotates `caller`.
 *
 * 26.7, 26.9 — SIGNS OUT NOW AND NEXT TIME, and rotates `caller` so the next visitor at this
 * browser is not the last one.
 */
function clear(): void {
    const scope = within('principal.clear')
    cookies().delete(PRINCIPAL_COOKIE)
    windowSealed(scope.request, undefined)
    scope.response.headers.set(PRINCIPAL_HEADER, 'clear')
    const signedOut = callerOf()
    const minted = mintCaller(scope)
    scope.principal = Promise.resolve(ANONYMOUS)
    scope.opened = null
    principalDocument.refresh()
    // 44.34 — and one opened before this sign-out follows it to the caller it rotated to.
    if (signedOut !== undefined)
        signInChanged(signedOut, minted, identityOf(null))
    principalMembers().document.set(ANONYMOUS)
    principalMembers().caller.set(minted)
    PRINCIPAL_LOG.debug('clear')
}

/**
 * `claims` sealed for `ttl` milliseconds, for a machine to send as its bearer (26.28): this caller is
 * not signed in with them.
 *
 * 26.39 — REFUSED WITHOUT AN `onPrincipal`: nothing is stored and nothing revoked (26.16), so the
 * app's resolver is the one place a seal that lasts this long can be turned away before it lapses.
 */
function issue(claims: Record<string, unknown>, options: SealOptions): string {
    if (!isRecord(claims))
        throw new Error(
            'abide: principal.seal takes an object of claims, which become the JWT payload. RULEBOOK 26.11.',
        )
    const life = options?.ttl
    if (!Number.isFinite(life) || life <= 0)
        throw new Error(
            'abide: principal.seal takes a `ttl`, how long the seal lasts in milliseconds. RULEBOOK 26.41.',
        )
    if (inOrder(HOOKS.principal).length === 0)
        throw new Error(
            'abide: principal.seal needs an onPrincipal, which is where the app turns a seal away before it lapses: check there that whoever it names is still allowed. RULEBOOK 26.39.',
        )
    PRINCIPAL_LOG.debug('seal')
    return sealedClaims(
        claims,
        Date.now() + life,
        'principal.seal',
        options.allow === undefined
            ? ISSUED_HEADER
            : sealHeader('issued', keptAllow(options.allow)),
    )
}

// 26.17 — THE DOCUMENT IS A `GET` LIKE ANY OTHER, so it reaches a browser as any handler's value does
// (41.5): a render's read of it is reported as the call it is, left in the seed buffer (41.13) and
// started from the head (41.20), and the browser's own read takes that answer rather than asking
// again. Built on the core's `declare` with no generated surface (20.1) — abide mounts it, not the
// app's tree. 26.31 — and the document `principal.at` reads of another app, through its `at`.
export const principalDocument = rpc(resolvePrincipal, UNLISTED)

/** The handler `/__abide/principal` is answered by. */
export const PRINCIPAL_MOUNT = mountedOwn(
    PRINCIPAL_ADDRESS,
    'principal',
    principalDocument,
)

// 21.3 — the answer is about this caller alone, and is never cached. 1.4 — the handler's value for
// the call is thenable, and a promise of it is the document, a refusal rejecting it.
export const SERVER_PRINCIPAL: typeof PRINCIPAL = {
    // 38.212 — OUTSIDE EVERY REQUEST, NOT THROUGH THE HANDLER'S ENTRY: a request's is its own, and
    // the one outside them all is the process's, which would keep what a test's session resolved
    // before the sign-in one of its calls made.
    document: () =>
        currentRequestScope()?.request === undefined
            ? resolvePrincipal()
            : Promise.resolve(reachOf(principalDocument) as Promise<Principal>),
    caller: callerOrMint,
    set,
    presume,
    seal: issue,
    clear,
}
