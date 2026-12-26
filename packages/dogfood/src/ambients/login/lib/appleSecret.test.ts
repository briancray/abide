import { afterEach, expect, test } from 'bun:test'

import { appleSecret } from './appleSecret.ts'

const SAVED = process.env.APPLE_PRIVATE_KEY

afterEach(() => {
    if (SAVED === undefined) delete process.env.APPLE_PRIVATE_KEY
    else process.env.APPLE_PRIVATE_KEY = SAVED
})

// THE REVERT: leave the PEM's own lines in, and the key is refused before anything is signed.
test('the secret is a JWT the key Apple gave verifies, however the key is written', async () => {
    const keys = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify'],
    )
    const pkcs8 = new Uint8Array(
        await crypto.subtle.exportKey('pkcs8', keys.privateKey),
    ).toBase64()
    const lines = [
        '-----BEGIN PRIVATE KEY-----',
        ...(pkcs8.match(/.{1,64}/g) ?? []),
        '-----END PRIVATE KEY-----',
    ]
    // Over lines, as the file has it, and on one line of an environment file.
    for (const between of ['\n', '\\n']) {
        process.env.APPLE_PRIVATE_KEY = lines.join(between)
        const [header, claims, signature] = (await appleSecret()).split('.')
        expect(
            await crypto.subtle.verify(
                { name: 'ECDSA', hash: 'SHA-256' },
                keys.publicKey,
                Uint8Array.fromBase64(signature ?? '', {
                    alphabet: 'base64url',
                }),
                new TextEncoder().encode(`${header}.${claims}`),
            ),
        ).toBe(true)
    }
})
