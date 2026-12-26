// 26.61, 26.64-26.68 — A PASSKEY VERIFIED, served, by an authenticator written here: it signs as a
// device does, and signs wrongly where a case asks. The browser's half is `e2e/passkey.spec.ts`.

import { afterAll, beforeAll, expect, test } from 'bun:test'

import { serveApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

const HANDLER = `import { passkey, type Passkey, rpc } from '@abide/abide/server'
`
const CREATED = `${HANDLER}
export default rpc.POST((created: RegistrationResponseJSON) => passkey.verify(created))
`
const SIGNED = `${HANDLER}
export default rpc.POST(({ signed, kept }: { signed: AuthenticationResponseJSON; kept?: Passkey }) =>
    passkey.verify(signed, kept))
`
// A handler whose type says nothing, so `verify` is all that reads what it was sent.
const UNTYPED = `${HANDLER}
export default rpc.POST(({ signed }: { signed: unknown }) =>
    passkey.verify(signed as AuthenticationResponseJSON, undefined))
`
const FILES = {
    'index.abide': '<main>home</main>',
    'created.rpc.ts': CREATED,
    'signed.rpc.ts': SIGNED,
    'untyped.rpc.ts': UNTYPED,
}

let base = ''
let stop = (): void => {}
let named = ''
let stopNamed = (): void => {}

beforeAll(async () => {
    const environment = {
        ...process.env,
        ABIDE_PRINCIPAL_SECRET: 'passkey-secret',
    }
    ;[{ base, stop }, { base: named, stop: stopNamed }] = await Promise.all([
        serveApp(FILES, environment),
        serveApp(FILES, {
            ...environment,
            ABIDE_PASSKEY_DOMAIN: 'example.com',
        }),
    ])
})

afterAll(() => {
    stop()
    stopNamed()
    removeTemporaryModules()
})

const base64url = (bytes: Uint8Array) =>
    bytes.toBase64({ alphabet: 'base64url', omitPadding: true })
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
const text = (value: string) => new TextEncoder().encode(value)

function joined(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const whole = new Uint8Array(
        parts.reduce((sum, { length }) => sum + length, 0),
    )
    let at = 0
    for (const bytes of parts) {
        whole.set(bytes, at)
        at += bytes.length
    }
    return whole
}

/** The two halves `crypto.subtle` signs, in the DER an authenticator answers. */
function der(raw: Uint8Array): Uint8Array {
    const integers = [raw.subarray(0, 32), raw.subarray(32)].map((half) => {
        let start = 0
        while (start < 31 && half[start] === 0) start++
        const bytes = half.subarray(start)
        const signed =
            (bytes[0] ?? 0) > 127 ? joined(new Uint8Array(1), bytes) : bytes
        return joined(new Uint8Array([2, signed.length]), signed)
    })
    const body = joined(...integers)
    return joined(new Uint8Array([0x30, body.length]), body)
}

type Wrong = {
    type?: string
    origin?: string
    domain?: string
    flags?: number
    counter?: number
    challenge?: string
    crossOrigin?: boolean
}

type Device = { id: Uint8Array; keys: CryptoKeyPair; rsa: boolean }

async function device(rsa = false): Promise<Device> {
    const algorithm = rsa
        ? {
              name: 'RSASSA-PKCS1-v1_5',
              hash: 'SHA-256',
              modulusLength: 2048,
              publicExponent: new Uint8Array([1, 0, 1]),
          }
        : { name: 'ECDSA', namedCurve: 'P-256' }
    return {
        id: crypto.getRandomValues(new Uint8Array(32)),
        keys: (await crypto.subtle.generateKey(algorithm, true, [
            'sign',
            'verify',
        ])) as CryptoKeyPair,
        rsa,
    }
}

async function challenged(at = base) {
    const answer = await fetch(`${at}/__abide/passkey/challenge`, {
        method: 'POST',
        headers: { origin: at },
    })
    const [cookie] = answer.headers.getSetCookie()
    return {
        answer,
        set: cookie ?? '',
        cookie: cookie?.split(';')[0] ?? '',
        ...((await answer.json()) as { challenge: string; domain: string }),
    }
}

type Asked = Awaited<ReturnType<typeof challenged>>

async function answered(
    asked: Asked,
    type: string,
    attached: Uint8Array,
    wrong: Wrong,
) {
    const clientData = text(
        JSON.stringify({
            type: wrong.type ?? type,
            challenge: wrong.challenge ?? asked.challenge,
            origin: wrong.origin ?? base,
            crossOrigin: wrong.crossOrigin ?? false,
        }),
    )
    const counter = new Uint8Array(4)
    new DataView(counter.buffer).setUint32(0, wrong.counter ?? 0)
    const authenticatorData = joined(
        await sha256(text(wrong.domain ?? asked.domain)),
        new Uint8Array([wrong.flags ?? (attached.length > 0 ? 0x45 : 0x05)]),
        counter,
        attached,
    )
    return { clientData, authenticatorData }
}

async function creation(asked: Asked, from: Device, wrong: Wrong = {}) {
    const { clientData, authenticatorData } = await answered(
        asked,
        'webauthn.create',
        joined(
            new Uint8Array(16),
            new Uint8Array([0, from.id.length]),
            from.id,
        ),
        wrong,
    )
    const id = base64url(from.id)
    return {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
            clientDataJSON: base64url(clientData),
            authenticatorData: base64url(authenticatorData),
            attestationObject: '',
            publicKeyAlgorithm: from.rsa ? -257 : -7,
            transports: ['internal'],
            publicKey: base64url(
                new Uint8Array(
                    await crypto.subtle.exportKey('spki', from.keys.publicKey),
                ),
            ),
        },
    }
}

async function signature(asked: Asked, from: Device, wrong: Wrong = {}) {
    const { clientData, authenticatorData } = await answered(
        asked,
        'webauthn.get',
        new Uint8Array(0),
        wrong,
    )
    const raw = new Uint8Array(
        await crypto.subtle.sign(
            from.rsa ? 'RSASSA-PKCS1-v1_5' : { name: 'ECDSA', hash: 'SHA-256' },
            from.keys.privateKey,
            joined(authenticatorData, await sha256(clientData)),
        ),
    )
    const id = base64url(from.id)
    return {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
            clientDataJSON: base64url(clientData),
            authenticatorData: base64url(authenticatorData),
            signature: base64url(from.rsa ? raw : der(raw)),
        },
    }
}

const sent = (path: string, asked: Asked, body: unknown, at = base) =>
    fetch(`${at}/${path}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            origin: at,
            cookie: asked.cookie,
        },
        body: JSON.stringify(body),
    })

type Kept = { id: string; publicKey: string; counter: number }

async function kept(from: Device): Promise<Kept> {
    const asked = await challenged()
    const answer = await sent('created', asked, await creation(asked, from))
    expect(answer.status).toBe(200)
    return (await answer.json()) as Kept
}

test('a challenge is kept in the browser that asked, for the domain of the app — 26.61, 26.68', async () => {
    const asked = await challenged()
    expect(asked.challenge).toHaveLength(43)
    expect(asked.domain).toBe(new URL(base).hostname)
    expect(asked.answer.headers.get('cache-control')).toBe('no-store')
    expect(asked.set).toContain('HttpOnly')
    expect((await challenged(named)).domain).toBe('example.com')
    const other = await fetch(`${base}/__abide/passkey/challenge`, {
        method: 'POST',
        headers: { origin: 'https://evil.test' },
    })
    expect(other.status).toBe(403)
})

// A hundred signatures, so a half with a leading zero, and one read as negative, both come up.
test('a passkey made is kept, and signs in either algorithm — 26.64, 26.65', async () => {
    for (const [rsa, times] of [
        [false, 100],
        [true, 1],
    ] as const) {
        const from = await device(rsa)
        const passkey = await kept(from)
        expect(passkey.id).toBe(base64url(from.id))
        expect(passkey.counter).toBe(0)
        for (let time = 0; time < times; time++) {
            const asked = await challenged()
            const answer = await sent('signed', asked, {
                signed: await signature(asked, from),
                kept: passkey,
            })
            expect(answer.status).toBe(200)
            expect(await answer.json()).toEqual({ counter: 0 })
        }
    }
})

const WRONG: Record<string, Wrong> = {
    'another origin': { origin: 'https://evil.test' },
    'another domain': { domain: 'evil.test' },
    'another challenge': { challenge: 'another' },
    "another site's frame": { crossOrigin: true },
    'nobody there': { flags: 0x44 },
    'nobody verified': { flags: 0x41 },
}

// THE REVERT: drop the check a row names from `checked`, and that row answers 200.
test('an answer made elsewhere, for elsewhere or for nobody is refused — 26.64, 26.65, 26.67', async () => {
    const from = await device()
    const passkey = await kept(from)
    const statuses: Record<string, number[]> = {}
    for (const [name, wrong] of Object.entries({
        ...WRONG,
        'the other ceremony': undefined,
    })) {
        const making = await challenged()
        const signing = await challenged()
        const made = await sent(
            'created',
            making,
            await creation(making, from, wrong ?? { type: 'webauthn.get' }),
        )
        const signed = await sent('signed', signing, {
            signed: await signature(
                signing,
                from,
                wrong ?? { type: 'webauthn.create' },
            ),
            kept: passkey,
        })
        statuses[name] = [made.status, signed.status]
        // Why it was refused is for the log, never for the caller.
        expect(await signed.text()).toContain('That passkey was not accepted')
    }
    expect(statuses).toEqual(
        Object.fromEntries(
            Object.keys(statuses).map((name) => [name, [401, 401]]),
        ),
    )
})

// THE REVERT: read which `verify` it is off the answer, and the new passkey is answered at 200.
test('a new passkey sent to a sign-in signs nobody in — 26.65', async () => {
    const asked = await challenged()
    const made = await creation(asked, await device())
    expect((await sent('untyped', asked, { signed: made })).status).toBe(401)
})

test('a passkey nobody kept, another one and a signature changed are refused — 26.65', async () => {
    const from = await device()
    const passkey = await kept(from)
    const other = await kept(await device())
    for (const [holding, changed] of [
        [undefined, false],
        [other, false],
        // Another's key under this one's id.
        [{ ...passkey, publicKey: other.publicKey }, false],
        [passkey, true],
    ] as const) {
        const asked = await challenged()
        const signed = await signature(asked, from)
        if (changed) signed.response.signature = signed.response.clientDataJSON
        const answer = await sent('signed', asked, { signed, kept: holding })
        expect(answer.status).toBe(401)
    }
    // Signed by the key kept, and said to be another passkey's.
    const asked = await challenged()
    const signed = await signature(asked, from)
    signed.id = other.id
    const answer = await sent('signed', asked, { signed, kept: passkey })
    expect(answer.status).toBe(401)
})

// THE REVERT: leave `SPENT` unread, and the second answer is 200.
test('a challenge is answered once, though its cookie is sent again — 26.66', async () => {
    const from = await device()
    const passkey = await kept(from)
    const asked = await challenged()
    const body = { signed: await signature(asked, from), kept: passkey }
    expect((await sent('signed', asked, body)).status).toBe(200)
    expect((await sent('signed', asked, body)).status).toBe(401)
    expect((await sent('signed', { ...asked, cookie: '' }, body)).status).toBe(
        401,
    )
})

test('a counter that does not move on is a copy — 26.65', async () => {
    const from = await device()
    const passkey = { ...(await kept(from)), counter: 5 }
    const statuses: number[] = []
    for (const counter of [0, 4, 5, 6]) {
        const asked = await challenged()
        const answer = await sent('signed', asked, {
            signed: await signature(asked, from, { counter }),
            kept: passkey,
        })
        statuses.push(answer.status)
    }
    expect(statuses).toEqual([401, 401, 401, 200])
})

test('what is no passkey at all is refused, never a 500 — 26.67', async () => {
    const asked = await challenged()
    const from = await device()
    const made = await creation(asked, from)
    made.response.authenticatorData = 'AAAA'
    expect((await sent('created', asked, made)).status).toBe(401)
})
