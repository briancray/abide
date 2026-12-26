const encoded = (bytes: Uint8Array) =>
    bytes.toBase64({ alphabet: 'base64url', omitPadding: true })
const part = (value: object) =>
    encoded(new TextEncoder().encode(JSON.stringify(value)))

/** A JWT signed with the key Apple gave the app, good for five minutes. */
export async function appleSecret(): Promise<string> {
    const pem = process.env.APPLE_PRIVATE_KEY ?? ''
    const key = await crypto.subtle.importKey(
        'pkcs8',
        Uint8Array.fromBase64(pem.replace(/-----[^-]+-----|\\n/g, '')),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
    )
    const now = Math.floor(Date.now() / 1000)
    const claims = [
        part({ alg: 'ES256', kid: process.env.APPLE_KEY_ID }),
        part({
            iss: process.env.APPLE_TEAM_ID,
            sub: process.env.APPLE_CLIENT_ID,
            aud: 'https://appleid.apple.com',
            iat: now,
            exp: now + 300,
        }),
    ].join('.')
    const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        new TextEncoder().encode(claims),
    )
    return `${claims}.${encoded(new Uint8Array(signature))}`
}
