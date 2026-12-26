const WEEK = 7 * 24 * 60 * 60 * 1000

/** `claims` sealed as a sign-in's (26.11) under `secret`, lapsing in `lapsesIn` milliseconds. */
export function signedSeal(
    claims: object,
    secret: string,
    lapsesIn = WEEK,
): string {
    const part = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Date.now()
    const signed = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
        ...claims,
        iat: Math.floor(now / 1000),
        exp: Math.floor((now + lapsesIn) / 1000),
    })}`
    return `${signed}.${new Bun.CryptoHasher('sha256', secret).update(signed).digest('base64url')}`
}
