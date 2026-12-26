// base64url without padding, as a JWT, a URL and a passkey carry bytes, written and read in one place.

export function toBase64url(bytes: Uint8Array | ArrayBuffer): string {
    return (
        bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    ).toBase64({ alphabet: 'base64url', omitPadding: true })
}

/** The bytes `text` spells: throws where it is no base64url. */
export function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
    return Uint8Array.fromBase64(text, { alphabet: 'base64url' })
}
