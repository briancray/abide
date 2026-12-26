// 26.61-26.63 — A PASSKEY, IN THE BROWSER THAT HOLDS IT: `passkey`'s two members a page calls, each
// asking the page's own server for a challenge and the browser for its answer. The server's `passkey`
// adds `verify`, which reads that answer (`#server/passkeys.ts`).
//
// THE ANSWER IS ENCODED HERE rather than by the credential's own `toJSON`: a password manager standing in
// for the browser may hand back one without it.

import { PASSKEY_CHALLENGE_ADDRESS } from './ADDRESSES.ts'
import { answeredValue } from './answerOf.ts'
import { fromBase64url, toBase64url } from './base64url.ts'
import { orThrow } from './Failed.ts'
import { mounted } from './mount.ts'
import { rpcRequest } from './rpcRequest.ts'

/** 26.61 — what a server answers a page about to ask for a passkey. */
export type PasskeyChallenge = {
    challenge: string
    /** The domain the passkey is for, and the app's name the browser shows beside it. */
    domain: string
    name: string
}

/** ES256 and RS256: every authenticator signs with one of them. */
const ALGORITHMS = [-7, -257]

function heldCredentials(name: string): CredentialsContainer {
    const held = globalThis.navigator?.credentials
    if (held === undefined)
        throw new Error(
            `abide: \`${name}\` was called where there are no passkeys: on a server, or on a page not served over https. RULEBOOK 26.62.`,
        )
    return held
}

async function challenged(): Promise<PasskeyChallenge> {
    return orThrow(
        await answeredValue(
            rpcRequest('POST', mounted(PASSKEY_CHALLENGE_ADDRESS), {}),
        ),
    ) as PasskeyChallenge
}

/** Makes a passkey for `user` on this device or its password manager, for the server to verify and keep. */
export async function create(options: {
    /** Who it signs in: the app's own id for them, and the name the browser lists the passkey under. */
    user: { id: string; name: string }
    /** The ids of the passkeys they already have, so one device makes no second. */
    exclude?: readonly string[] | undefined
}): Promise<RegistrationResponseJSON> {
    const credentials = heldCredentials('passkey.create')
    const { challenge, domain, name } = await challenged()
    const made = (await credentials.create({
        publicKey: {
            challenge: fromBase64url(challenge),
            rp: { id: domain, name },
            user: {
                id: new TextEncoder().encode(options.user.id),
                name: options.user.name,
                displayName: options.user.name,
            },
            pubKeyCredParams: ALGORITHMS.map((alg) => ({
                type: 'public-key',
                alg,
            })),
            excludeCredentials: (options.exclude ?? []).map((id) => ({
                type: 'public-key',
                id: fromBase64url(id),
            })),
            authenticatorSelection: {
                residentKey: 'required',
                requireResidentKey: true,
                userVerification: 'required',
            },
        },
    })) as PublicKeyCredential
    const answer = made.response as AuthenticatorAttestationResponse
    const publicKey = answer.getPublicKey()
    return {
        ...described(made),
        response: {
            clientDataJSON: toBase64url(answer.clientDataJSON),
            authenticatorData: toBase64url(answer.getAuthenticatorData()),
            attestationObject: toBase64url(answer.attestationObject),
            publicKeyAlgorithm: answer.getPublicKeyAlgorithm(),
            transports: answer.getTransports(),
            ...(publicKey === null
                ? {}
                : { publicKey: toBase64url(publicKey) }),
        },
    }
}

/** Asks the person for a passkey of this app's, whichever they pick, for the server to verify. */
export async function sign(): Promise<AuthenticationResponseJSON> {
    const credentials = heldCredentials('passkey.sign')
    const { challenge, domain } = await challenged()
    const signed = (await credentials.get({
        publicKey: {
            challenge: fromBase64url(challenge),
            rpId: domain,
            userVerification: 'required',
        },
    })) as PublicKeyCredential
    const answer = signed.response as AuthenticatorAssertionResponse
    return {
        ...described(signed),
        response: {
            clientDataJSON: toBase64url(answer.clientDataJSON),
            authenticatorData: toBase64url(answer.authenticatorData),
            signature: toBase64url(answer.signature),
            ...(answer.userHandle === null
                ? {}
                : { userHandle: toBase64url(answer.userHandle) }),
        },
    }
}

/** What either answer says of the credential itself. */
function described(credential: PublicKeyCredential) {
    const id = toBase64url(credential.rawId)
    return {
        id,
        rawId: id,
        type: credential.type,
        clientExtensionResults: {},
        ...(credential.authenticatorAttachment === null
            ? {}
            : { authenticatorAttachment: credential.authenticatorAttachment }),
    }
}
