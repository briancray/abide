// AN `id_token` CHECKED, per OpenID Connect Core 3.1.3.7: signed by a key its issuer publishes, for this
// app, for this login, and still standing. Throws a plain `Error` saying which check failed, which
// `login` logs and never sends (26.57).

import { fromBase64url } from '#shared/base64url.ts'
import { isRecord } from '#shared/isRecord.ts'

/** How far a provider's clock and this one's may stand apart. */
const SKEW_SECONDS = 60

/** Each algorithm read: an asymmetric one alone, so no secret and no `none` signs a token. */
const ALGORITHMS: Record<
    string,
    {
        key: RsaHashedImportParams | EcKeyImportParams | Algorithm
        signature: RsaPssParams | EcdsaParams | Algorithm
    }
> = {
    RS256: {
        key: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        signature: { name: 'RSASSA-PKCS1-v1_5' },
    },
    PS256: {
        key: { name: 'RSA-PSS', hash: 'SHA-256' },
        signature: { name: 'RSA-PSS', saltLength: 32 },
    },
    ES256: {
        key: { name: 'ECDSA', namedCurve: 'P-256' },
        signature: { name: 'ECDSA', hash: 'SHA-256' },
    },
    EdDSA: { key: { name: 'Ed25519' }, signature: { name: 'Ed25519' } },
}

/** A key as a provider's key set publishes it. */
export type PublishedKey = JsonWebKey & { kid?: string | undefined }

function jsonOf(part: string): Record<string, unknown> {
    const parsed: unknown = JSON.parse(
        new TextDecoder().decode(fromBase64url(part)),
    )
    if (!isRecord(parsed)) throw new Error('its parts are not JSON objects')
    return parsed
}

/** The claims of `token`, verified for `expected`, its key found by `keyFor`. */
export async function verifiedIdToken(
    token: string,
    expected: { issuer: string; clientId: string; nonce: string },
    keyFor: (kid: string | undefined) => Promise<PublishedKey | undefined>,
): Promise<Record<string, unknown> & { sub: string }> {
    const [header, payload, signature, ...rest] = token.split('.')
    if (
        header === undefined ||
        payload === undefined ||
        signature === undefined ||
        rest.length > 0
    )
        throw new Error('it is no signed JWT')
    const { alg, kid, crit } = jsonOf(header)
    const algorithm =
        typeof alg === 'string' && Object.hasOwn(ALGORITHMS, alg)
            ? ALGORITHMS[alg]
            : undefined
    if (algorithm === undefined)
        throw new Error(`it is signed ${String(alg)}, which is not read`)
    if (crit !== undefined)
        throw new Error('it names a critical header, and none is read')
    const published = await keyFor(typeof kid === 'string' ? kid : undefined)
    if (published === undefined)
        throw new Error(
            `its key ${String(kid)} is not one the issuer publishes`,
        )
    const { kty, n, e, crv, x, y } = published
    const members = Object.entries({ kty, n, e, crv, x, y }).filter(
        ([, value]) => value !== undefined,
    )
    const key = await crypto.subtle.importKey(
        'jwk',
        Object.fromEntries(members) as JsonWebKey,
        algorithm.key,
        false,
        ['verify'],
    )
    if (
        !(await crypto.subtle.verify(
            algorithm.signature,
            key,
            fromBase64url(signature),
            new TextEncoder().encode(`${header}.${payload}`),
        ))
    )
        throw new Error('its signature does not verify')
    const claims = jsonOf(payload)
    const now = Date.now() / 1000
    const { iss, aud, azp, exp, nbf, nonce, sub } = claims
    if (iss !== expected.issuer)
        throw new Error(`it was issued by ${String(iss)}`)
    const audiences: unknown[] = Array.isArray(aud) ? aud : [aud]
    if (!audiences.includes(expected.clientId))
        throw new Error('it was issued to another client')
    if (azp === undefined ? audiences.length > 1 : azp !== expected.clientId)
        throw new Error('its authorized party is another client')
    if (typeof exp !== 'number' || exp + SKEW_SECONDS <= now)
        throw new Error('it has lapsed')
    if (typeof nbf === 'number' && nbf - SKEW_SECONDS > now)
        throw new Error('it does not stand yet')
    if (nonce !== expected.nonce) throw new Error('it answers another login')
    if (typeof sub !== 'string' || sub === '')
        throw new Error('it names no sub')
    return { ...claims, sub }
}
