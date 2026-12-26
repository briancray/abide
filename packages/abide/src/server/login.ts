// 26.51-26.60 — SIGNING IN WITH ANOTHER SERVICE'S ACCOUNT: the authorization code flow (RFC 6749 4.1)
// with PKCE (RFC 7636), over OpenID Connect or over OAuth alone. ABIDE OWNS THE PROTOCOL AND THE APP
// OWNS ITS PEOPLE: `finish` answers who the provider says it is, and the app's own rpc looks them up
// and calls `principal.set`.
//
// NOTHING IS HELD HERE BETWEEN THE TWO LEGS: the `state`, the `nonce` and the PKCE verifier stand
// sealed in a cookie of the browser that began (`CeremonyCookie`), so another process of the app may
// finish it, and an answer brought by any other browser finishes nothing.

import { type Failed, isFailedNamed } from '#shared/Failed.ts'
import { isRecord } from '#shared/isRecord.ts'
import { namedLogger } from '#shared/log.ts'
import { mounted } from '#shared/mount.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'

import { askedJson } from './askedJson.ts'
import { CeremonyCookie } from './CeremonyCookie.ts'
import { isOwnOrigin, ownOrigin, pageSetting } from './config.ts'
import { Published } from './Published.ts'
import { request } from './requestScope.ts'
import { response } from './response.ts'
import { type PublishedKey, verifiedIdToken } from './verifiedIdToken.ts'

const LOGIN_LOG = namedLogger('abide:login')

const PENDING = new CeremonyCookie('abide-login-', 'login', 600)

/** 26.57 — why a login did not sign anyone in: what an app shows a person by. */
type LoginRefused = Failed<
    'LoginRefused',
    { reason: 'denied' | 'stale' | 'failed' }
>

const REASONS: Record<LoginRefused['data']['reason'], string> = {
    denied: 'The login was canceled.',
    stale: 'The login took too long, or began in another browser. Start again.',
    failed: 'The login could not be completed. Try again.',
}

const loginRefused = refuse.named('LoginRefused', {
    status: 401,
    message: ({ reason }: LoginRefused['data']) => REASONS[reason],
    schema: (value) => value as LoginRefused['data'],
})

/** What a provider sends the browser back with, as an rpc's args take it off the query or the form. */
export type LoginAnswer = {
    code?: string | undefined
    state?: string | undefined
    iss?: string | undefined
    error?: string | undefined
    error_description?: string | undefined
    /** The name Apple sends beside the first login alone, as JSON. Nothing signs it. */
    user?: string | undefined
    /** What else a provider adds, unread: named here so the rpc's own args do not refuse it (19.9). */
    [parameter: string]: unknown
}

/** The claims an OpenID Connect provider signed. */
export type LoginClaims = {
    /** Who it is to this provider, and to no other. */
    sub: string
    email?: string | undefined
    /** Whether the provider checked that the address is theirs. */
    email_verified?: boolean | undefined
    name?: string | undefined
    picture?: string | undefined
    [claim: string]: unknown
}

/** One provider an app signs people in with. */
export type Login<Claims> = {
    /**
     * Sends the browser to the provider, to come back to `redirectUri` and on to `returnTo`: an address
     * of the app's own, its root by default.
     */
    start(options?: { returnTo?: string | undefined }): Promise<undefined>
    /** Who the provider says came back, and where `start` was asked to send them on to. */
    finish(answer: LoginAnswer): Promise<{ claims: Claims; returnTo: string }>
}

/** What both kinds of provider are configured by. */
type LoginOptions = {
    /** The id the provider gave the app. */
    clientId: string
    /** The secret it gave beside it, or what makes one, asked at each login: Apple's is a JWT that lapses. */
    clientSecret?: string | (() => string | Promise<string>) | undefined
    /** The app's own address the provider sends people back to: a path below the mount, or a URL. */
    redirectUri: string
    /** What is asked for: `['email', 'profile']`, say. */
    scopes?: readonly string[] | undefined
    /** `'form_post'` has the provider post its answer, as Apple does where it is asked for a name or an email. */
    responseMode?: 'form_post' | undefined
    /** How the secret is sent with the code: `'client_secret_basic'` unless the provider says it takes only the other. */
    tokenEndpointAuthMethod?:
        'client_secret_basic' | 'client_secret_post' | undefined
    /** More for the provider's login page, under its own names: `{ prompt: 'select_account' }`. */
    parameters?: Record<string, string> | undefined
}

export type OidcOptions = LoginOptions & {
    /** The provider's address, as its own documents name it: `'https://accounts.google.com'`. */
    issuer: string
}

export type OauthOptions<Claims extends { sub: string }> = LoginOptions & {
    /** The provider's login page. */
    authorize: string
    /** Where the code is exchanged. */
    token: string
    /** Who an access token is for, asked of the provider's own API: OAuth alone never says. */
    identify: (accessToken: string) => Claims | Promise<Claims>
}

/** Where a provider is asked, and how it is held to its answer. */
type Provider<Claims> = {
    /** The issuer an `iss` beside the code must name, and whether one must be there: RFC 9207. */
    issuer: string | undefined
    issuerRequired: boolean
    authorize: string
    token: string
    authMethod: 'client_secret_basic' | 'client_secret_post'
    claimsOf: (
        granted: Record<string, unknown>,
        nonce: string,
    ) => Promise<Claims>
}

/** `text`, which `named` gave, as a URL reached over https, or over http on this machine alone. 26.59. */
function secureUrl(text: unknown, named: string): string {
    const url = typeof text === 'string' ? URL.parse(text) : null
    const local =
        url?.protocol === 'http:' &&
        /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)
    if (url === null || (url.protocol !== 'https:' && !local))
        throw new TypeError(
            `abide: ${named} is ${JSON.stringify(text)}, which is no https URL. RULEBOOK 26.59.`,
        )
    return text as string
}

/** Where a login is sent back to and on to, held to the app's own origins. 26.54. */
function ownAddress(address: string | undefined): string {
    const own = ownOrigin(request().url)
    if (address === undefined) return `${own}${mounted('/')}`
    const url = URL.parse(address, own)
    // THE WHOLE URL IS KEPT, never its path: `https://own//evil.test` has the path `//evil.test`, which a
    // `location` reads as another host.
    if (url === null || !isOwnOrigin(url.origin, request().url))
        throw refuse(
            400,
            'A login returns to an address of this app. RULEBOOK 26.54.',
        )
    return url.href
}

/** The grant a code is exchanged for. RFC 6749 4.1.3. */
async function exchanged(
    provider: Provider<unknown>,
    options: LoginOptions,
    code: string,
    verifier: string,
): Promise<Record<string, unknown>> {
    const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUriOf(options),
        code_verifier: verifier,
    })
    const headers: Record<string, string> = {}
    const secret =
        typeof options.clientSecret === 'function'
            ? await options.clientSecret()
            : options.clientSecret
    if (secret !== undefined && provider.authMethod === 'client_secret_basic') {
        // RFC 6749 2.3.1 — each half form-encoded, then the pair base64.
        const encoded = (text: string) =>
            new URLSearchParams([['', text]]).toString().slice(1)
        headers.authorization = `Basic ${new TextEncoder()
            .encode(`${encoded(options.clientId)}:${encoded(secret)}`)
            .toBase64()}`
    } else {
        body.set('client_id', options.clientId)
        if (secret !== undefined) body.set('client_secret', secret)
    }
    return askedJson(provider.token, { method: 'POST', headers, body })
}

function redirectUriOf(options: LoginOptions): string {
    return pageSetting(options.redirectUri, request().url).href
}

/** The login over `resolved`'s provider: the two legs either kind takes. */
function loginOver<Claims>(
    options: LoginOptions,
    scopes: readonly string[],
    resolved: () => Promise<Provider<Claims>>,
): Login<Claims> {
    // The client a pending login was begun for, so one provider's answer never finishes another's.
    const client = `${options.redirectUri} ${options.clientId}`

    const failed = (thrown: unknown): LoginRefused => {
        LOGIN_LOG.warning(
            `a login at ${options.redirectUri} failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
        )
        return loginRefused({ reason: 'failed' })
    }

    return {
        async start({ returnTo } = {}) {
            const back = ownAddress(returnTo)
            let provider: Provider<Claims>
            try {
                provider = await resolved()
            } catch (thrown) {
                throw failed(thrown)
            }
            const state = randomToken(32, 'base64url')
            const nonce = randomToken(32, 'base64url')
            const verifier = randomToken(32, 'base64url')
            const page = new URL(provider.authorize)
            const asked: Record<string, string> = {
                ...options.parameters,
                response_type: 'code',
                client_id: options.clientId,
                redirect_uri: redirectUriOf(options),
                state,
                code_challenge: new Bun.CryptoHasher('sha256')
                    .update(verifier)
                    .digest('base64url'),
                code_challenge_method: 'S256',
            }
            if (scopes.length > 0) asked.scope = scopes.join(' ')
            if (provider.issuer !== undefined) asked.nonce = nonce
            if (options.responseMode !== undefined)
                asked.response_mode = options.responseMode
            for (const [name, value] of Object.entries(asked))
                page.searchParams.set(name, value)
            PENDING.keep(
                state,
                { client, state, nonce, verifier, returnTo: back },
                'login',
                options.responseMode === 'form_post',
            )
            response().headers.set('cache-control', 'no-store')
            return response.redirect(page)
        },

        async finish(answer) {
            response().headers.set('cache-control', 'no-store')
            const pending = PENDING.take(answer.state)
            // 26.53 — THE STATE IS READ BEFORE ANYTHING ELSE THE ANSWER SAYS: an answer to no login
            // this browser began is another's, its `error` with it.
            if (
                pending === undefined ||
                pending.client !== client ||
                typeof answer.state !== 'string' ||
                pending.state !== answer.state
            )
                throw loginRefused({ reason: 'stale' })
            if (
                answer.error === 'access_denied' ||
                answer.error === 'user_cancelled_authorize'
            )
                throw loginRefused({ reason: 'denied' })
            try {
                if (answer.error !== undefined)
                    throw new Error(
                        `the provider answered ${JSON.stringify(answer.error)}`,
                    )
                if (typeof answer.code !== 'string' || answer.code === '')
                    throw new Error('the provider sent no code')
                const provider = await resolved()
                // RFC 9207 — an answer naming another issuer is another provider's, mixed in.
                if (
                    provider.issuer !== undefined &&
                    (answer.iss === undefined
                        ? provider.issuerRequired
                        : answer.iss !== provider.issuer)
                )
                    throw new Error('the answer names another issuer, or none')
                const granted = await exchanged(
                    provider,
                    options,
                    answer.code,
                    String(pending.verifier),
                )
                return {
                    claims: await provider.claimsOf(
                        granted,
                        String(pending.nonce),
                    ),
                    returnTo: String(pending.returnTo),
                }
            } catch (thrown) {
                throw failed(thrown)
            }
        },
    }
}

/** A provider speaking OpenID Connect, found from its `issuer`. 26.51. */
function oidc(options: OidcOptions): Login<LoginClaims> {
    const issuer = secureUrl(options.issuer, "login.oidc's issuer")
    // What is wrong is refused as it is read, so it never takes the place of what was right.
    const metadata = new Published(async () => {
        const found = await askedJson(
            `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`,
        )
        if (found.issuer !== issuer)
            throw new Error(
                `${issuer} says its issuer is ${JSON.stringify(found.issuer)}`,
            )
        return found
    })
    const keys = new Published(async () => {
        const { jwks_uri: address } = await metadata.get()
        const { keys: published } = await askedJson(
            secureUrl(address, 'jwks_uri'),
        )
        if (!Array.isArray(published))
            throw new Error(`${issuer} publishes no keys`)
        return published.filter(
            (key): key is PublishedKey => isRecord(key) && key.use !== 'enc',
        )
    })
    const keyIn = (
        held: PublishedKey[],
        kid: string | undefined,
    ): PublishedKey | undefined =>
        kid === undefined
            ? held.length === 1
                ? held[0]
                : undefined
            : held.find((key) => key.kid === kid)
    const scopes = ['openid']
    for (const scope of options.scopes ?? [])
        if (!scopes.includes(scope)) scopes.push(scope)
    return loginOver(options, scopes, async () => {
        const found = await metadata.get()
        const methods = found.token_endpoint_auth_methods_supported
        return {
            issuer,
            issuerRequired:
                found.authorization_response_iss_parameter_supported === true,
            authorize: secureUrl(
                found.authorization_endpoint,
                'authorization_endpoint',
            ),
            token: secureUrl(found.token_endpoint, 'token_endpoint'),
            authMethod:
                options.tokenEndpointAuthMethod ??
                (Array.isArray(methods) &&
                !methods.includes('client_secret_basic') &&
                methods.includes('client_secret_post')
                    ? 'client_secret_post'
                    : 'client_secret_basic'),
            claimsOf: async ({ id_token: token }, nonce) => {
                if (typeof token !== 'string')
                    throw new Error('the provider sent no id_token')
                let claims: Record<string, unknown> & { sub: string }
                try {
                    claims = await verifiedIdToken(
                        token,
                        { issuer, clientId: options.clientId, nonce },
                        // 26.56 — a key not held is a provider that rotated, asked once a minute.
                        async (kid) =>
                            keyIn(await keys.get(), kid) ??
                            keyIn(await keys.get(true), kid),
                    )
                } catch (thrown) {
                    throw new Error(
                        `its id_token is refused: ${(thrown as Error).message}`,
                    )
                }
                // Apple sends this one as text, and `'false'` is true to an `if`.
                if (claims.email_verified !== undefined)
                    claims.email_verified =
                        claims.email_verified === true ||
                        claims.email_verified === 'true'
                return claims as LoginClaims
            },
        }
    })
}

/** A provider speaking OAuth alone, `identify` asking its API who an access token is for. 26.51, 26.58. */
function oauth<Claims extends { sub: string }>(
    options: OauthOptions<Claims>,
): Login<Claims> {
    const provider: Provider<Claims> = {
        issuer: undefined,
        issuerRequired: false,
        authorize: secureUrl(options.authorize, "login.oauth's authorize"),
        token: secureUrl(options.token, "login.oauth's token"),
        authMethod: options.tokenEndpointAuthMethod ?? 'client_secret_basic',
        claimsOf: async ({ access_token: token }) => {
            if (typeof token !== 'string' || token === '')
                throw new Error('the provider sent no access_token')
            const claims = await options.identify(token)
            // `String(undefined)` is a `sub` too, and one every caller would share.
            if (
                typeof claims.sub !== 'string' ||
                /^(|undefined|null|NaN)$/.test(claims.sub)
            )
                throw new Error('identify named no sub')
            return claims
        },
    }
    return loginOver(options, options.scopes ?? [], async () => provider)
}

/** Signing people in with an account they hold at another service. */
export const login: {
    oidc: typeof oidc
    oauth: typeof oauth
    /** Whether a caught failure is a login that signed nobody in, which `data.reason` says why. */
    isError(error: unknown, name: 'LoginRefused'): error is LoginRefused
} = {
    oidc,
    oauth,
    isError: (error, name): error is LoginRefused => isFailedNamed(error, name),
}
