// 26.64-26.67 — A PASSKEY'S ANSWER CHECKED: what `passkey.create` and `passkey.sign` answered in a page,
// per Web Authentication 7.1 and 7.2. THE APP KEEPS ITS PASSKEYS: `verify` answers what to
// keep and is handed what was kept, and no store of abide's stands between them.

import { PASSKEY_CHALLENGE_ADDRESS } from '#shared/ADDRESSES.ts'
import { fromBase64url, toBase64url } from '#shared/base64url.ts'
import { isRecord } from '#shared/isRecord.ts'
import { namedLogger } from '#shared/log.ts'
import type { PasskeyChallenge } from '#shared/passkeys.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { CeremonyCookie } from './CeremonyCookie.ts'
import { appIdentity, isOwnOrigin, ownOrigin, passkeyDomain } from './config.ts'
import { mountedOwn } from './mountHandlers.ts'
import { request } from './requestScope.ts'
import { response } from './response.ts'

const PASSKEY_LOG = namedLogger('abide:passkey')

const LIFE_SECONDS = 300
const PENDING = new CeremonyCookie('abide-passkey-', 'passkey', LIFE_SECONDS)

/** 26.66 — the challenges answered here, by when each would have lapsed. */
const SPENT = new Map<string, number>()

/** A passkey as an app keeps it, beside whose it is. */
export type Passkey = {
    /** The id the browser names it by, and no other passkey has. */
    id: string
    /** The key its signatures are checked with, public and safe to keep as it is. */
    publicKey: string
    /** How often its device says it has signed: 0 always, for one that does not count. */
    counter: number
}

const passkeyRefused = refuse.named('PasskeyRefused', {
    status: 401,
    message: 'That passkey was not accepted. Try again.',
})

/** The flags of authenticator data: the person was there, was verified, and a credential is attached. */
const PRESENT = 0x01
const VERIFIED = 0x04
const ATTACHED = 0x40

function bytesOf(text: unknown): Uint8Array<ArrayBuffer> {
    if (typeof text !== 'string') throw new Error('a member of it is missing')
    return fromBase64url(text)
}

function sha256(bytes: Uint8Array | string): Uint8Array {
    return new Bun.CryptoHasher('sha256').update(bytes).digest()
}

function domainOf(url: string): string {
    return passkeyDomain() ?? new URL(ownOrigin(url)).hostname
}

/** What was signed, checked for this request's challenge, origin and domain. */
async function checked(
    answer: Record<string, unknown>,
    type: 'webauthn.create' | 'webauthn.get',
): Promise<{
    clientData: Uint8Array<ArrayBuffer>
    authenticatorData: Uint8Array<ArrayBuffer>
    flags: number
    counter: number
}> {
    const clientData = bytesOf(answer.clientDataJSON)
    const said: unknown = JSON.parse(new TextDecoder().decode(clientData))
    if (!isRecord(said)) throw new Error('its client data is no object')
    // A SIGNATURE MADE TO REGISTER NEVER SIGNS IN, and the reverse.
    if (said.type !== type)
        throw new Error(`it is a ${String(said.type)}, not a ${type}`)
    const challenge = String(said.challenge)
    if (PENDING.take(challenge)?.challenge !== challenge)
        throw new Error('no challenge stands for it')
    const now = Date.now()
    for (const [spent, lapses] of SPENT) if (lapses <= now) SPENT.delete(spent)
    if (SPENT.has(challenge)) throw new Error('its challenge was spent')
    SPENT.set(challenge, now + LIFE_SECONDS * 1000)
    const { url } = request()
    if (typeof said.origin !== 'string' || !isOwnOrigin(said.origin, url))
        throw new Error(`it was made at ${String(said.origin)}`)
    if (said.crossOrigin === true)
        throw new Error("it was made in another site's frame")
    const authenticatorData = bytesOf(answer.authenticatorData)
    if (authenticatorData.length < 37)
        throw new Error('its authenticator data is cut short')
    const domain = sha256(domainOf(url))
    if (domain.some((byte, index) => byte !== authenticatorData[index]))
        throw new Error('it is for another domain')
    const view = new DataView(authenticatorData.buffer)
    const flags = view.getUint8(32)
    if ((flags & PRESENT) === 0 || (flags & VERIFIED) === 0)
        throw new Error('its device did not verify the person')
    return { clientData, authenticatorData, flags, counter: view.getUint32(33) }
}

/** The object identifiers a public key's own bytes name its algorithm by. */
const RSA = '2a864886f70d010101'
const P256 = '2a8648ce3d030107'

/** A public key as kept, to verify with: its algorithm read off the key, never off what is verified. */
async function keyOf(
    publicKey: Uint8Array<ArrayBuffer>,
): Promise<{ key: CryptoKey; elliptic: boolean }> {
    const head = publicKey.subarray(0, 32).toHex()
    const elliptic = head.includes(P256)
    if (!elliptic && !head.includes(RSA))
        throw new Error('its key is of no algorithm read')
    const key = await crypto.subtle.importKey(
        'spki',
        publicKey,
        elliptic
            ? { name: 'ECDSA', namedCurve: 'P-256' }
            : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
    )
    return { key, elliptic }
}

/** An ECDSA signature as an authenticator writes it, DER, in the fixed 64 bytes `crypto.subtle` reads. */
function rawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> {
    const raw = new Uint8Array(64)
    let at = 2
    if (der[0] !== 0x30 || der[1] !== der.length - 2)
        throw new Error('its signature is malformed')
    for (const end of [32, 64]) {
        const length = der[at + 1] ?? 0
        let integer = der.subarray(at + 2, at + 2 + length)
        if (der[at] !== 0x02 || length === 0 || integer.length !== length)
            throw new Error('its signature is malformed')
        // A leading zero keeps a high first bit from reading as a sign.
        if (integer[0] === 0) integer = integer.subarray(1)
        if (integer.length > 32) throw new Error('its signature is malformed')
        raw.set(integer, end - integer.length)
        at += 2 + length
    }
    if (at !== der.length) throw new Error('its signature is malformed')
    return raw
}

/** 26.64 — the passkey `created` made. */
async function verifyCreated(
    created: RegistrationResponseJSON,
): Promise<Passkey> {
    const answer = created.response as unknown as Record<string, unknown>
    const { authenticatorData, flags, counter } = await checked(
        answer,
        'webauthn.create',
    )
    if ((flags & ATTACHED) === 0 || authenticatorData.length < 55)
        throw new Error('it holds no credential')
    const length = new DataView(authenticatorData.buffer).getUint16(53)
    const id = authenticatorData.subarray(55, 55 + length)
    if (
        length === 0 ||
        id.length !== length ||
        id.toHex() !== bytesOf(created.id).toHex()
    )
        throw new Error('its id is not its credential’s')
    const publicKey = bytesOf(answer.publicKey)
    await keyOf(publicKey)
    // Re-encoded, so one passkey has one spelling to be looked up by.
    return {
        id: toBase64url(id),
        publicKey: toBase64url(publicKey),
        counter,
    }
}

/** 26.65 — that `kept` signed `signed`: the counter to keep in place of its own. */
async function verifySigned(
    signed: AuthenticationResponseJSON,
    kept: Passkey | undefined,
): Promise<{ counter: number }> {
    const answer = signed.response as unknown as Record<string, unknown>
    const { clientData, authenticatorData, counter } = await checked(
        answer,
        'webauthn.get',
    )
    if (kept === undefined) throw new Error('no passkey is kept under its id')
    if (signed.id !== kept.id)
        throw new Error('it was signed by another passkey than the one kept')
    const { key, elliptic } = await keyOf(bytesOf(kept.publicKey))
    const signature = bytesOf(answer.signature)
    const hash = sha256(clientData)
    const over = new Uint8Array(authenticatorData.length + hash.length)
    over.set(authenticatorData)
    over.set(hash, authenticatorData.length)
    if (
        !(await crypto.subtle.verify(
            elliptic ? { name: 'ECDSA', hash: 'SHA-256' } : key.algorithm,
            key,
            elliptic ? rawSignature(signature) : signature,
            over,
        ))
    )
        throw new Error('its signature does not verify')
    if ((counter !== 0 || kept.counter !== 0) && counter <= kept.counter)
        throw new Error('its counter went back: the passkey may be copied')
    return { counter }
}

/** The passkey `passkey.create` made, to keep beside the person signed in. */
export function verify(created: RegistrationResponseJSON): Promise<Passkey>
/** That the passkey `kept` under `signed.id` signed: its counter, to keep in place of the last. */
export function verify(
    signed: AuthenticationResponseJSON,
    kept: Passkey | undefined,
): Promise<{ counter: number }>
// WHICH IT IS IS READ OFF THE CALL, never off what was sent: a caller sending a new passkey to a sign-in
// would otherwise be answered as one verified.
export async function verify(
    ...asked:
        | [created: RegistrationResponseJSON]
        | [signed: AuthenticationResponseJSON, kept: Passkey | undefined]
): Promise<Passkey | { counter: number }> {
    try {
        return asked.length === 1
            ? await verifyCreated(asked[0])
            : await verifySigned(asked[0], asked[1])
    } catch (thrown) {
        PASSKEY_LOG.warning(
            `a passkey was refused: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
        )
        throw passkeyRefused()
    }
}

/** 26.61 — a challenge, kept in the browser that asked. */
const challengeHandler = rpc.POST((): PasskeyChallenge => {
    const challenge = randomToken(32, 'base64url')
    PENDING.keep(challenge, { challenge }, 'passkey')
    response().headers.set('cache-control', 'no-store')
    return {
        challenge,
        domain: domainOf(request().url),
        name: appIdentity().name,
    }
}, UNLISTED)

export const PASSKEY_MOUNT = mountedOwn(
    PASSKEY_CHALLENGE_ADDRESS,
    'passkeyChallenge',
    challengeHandler,
    'POST',
)
