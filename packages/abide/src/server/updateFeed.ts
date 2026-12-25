// 38.143, 38.146, 38.147 — THE FEED A NATIVE APP UPDATES FROM: `abide build` writes it beside the
// `.app`, signed, and the app reads it back through the public key the bundle built into it.
//
// SIGNED, AND NOT ONLY HASHED: the digest rides in the feed, so a host that can rewrite the zip can
// rewrite the digest beside it. The signature is over every field the app acts on — `required` and
// `notes` among them — so none can be changed apart from the rest.

import { chmod, mkdir, readdir, rm } from 'node:fs/promises' // bun exposes no permission change, directory creation, listing or removal of its own
import { basename, dirname } from 'node:path' // bun has no path utilities of its own

import { isRecord } from '#shared/isRecord.ts'

import { dataDirectory } from './config.ts'
import { envNamed } from './envNamed.ts'
import { ran } from './ran.ts'

/** What a feed says, signed. */
export type UpdateFeed = {
    version: string
    /** The zipped `.app`, relative to the feed. */
    file: string
    sha256: string
    required: boolean
    notes: string | null
    /** 38.363 — the `--target` an executable's update is for; absent from the `.app`'s. */
    target?: string | undefined
    signature: string
}

/** The feed's address below what `onLauncher`'s `update` names. */
export const FEED_FILE = 'latest.json'

/** The text a feed's signature is over: every field but the signature, in one order. */
function signedText(
    feed: Omit<UpdateFeed, 'signature'>,
): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(
        JSON.stringify([
            feed.version,
            feed.file,
            feed.sha256,
            feed.required,
            feed.notes,
            // The `.app`'s is signed as it was before executables had updates, so installed copies read it.
            ...(feed.target === undefined ? [] : [feed.target]),
        ]),
    )
}

const base64 = (bytes: ArrayBuffer): string => new Uint8Array(bytes).toBase64()

/** The Ed25519 key `privateKey` holds, as the PKCS #8 text `ABIDE_UPDATE_KEY` is written in. */
function signingKey(
    privateKey: string,
    extractable: boolean,
): Promise<CryptoKey> {
    return crypto.subtle.importKey(
        'pkcs8',
        Uint8Array.fromBase64(privateKey),
        'Ed25519',
        extractable,
        ['sign'],
    )
}

/** A new signing key, as the PKCS #8 text `ABIDE_UPDATE_KEY` holds. */
export async function newUpdateKey(): Promise<string> {
    const pair = (await crypto.subtle.generateKey('Ed25519', true, [
        'sign',
        'verify',
    ])) as CryptoKeyPair
    return base64(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
}

/** The public half of `privateKey`, as the text the executable is built with. */
export async function publicKeyOf(privateKey: string): Promise<string> {
    const { x } = await crypto.subtle.exportKey(
        'jwk',
        await signingKey(privateKey, true),
    )
    return Uint8Array.fromBase64(x as string, {
        alphabet: 'base64url',
    }).toBase64()
}

/**
 * 38.147 — the key an app's updates are signed with: `ABIDE_UPDATE_KEY`, or the file the first
 * `abide build` made for the app under `keys`, which `made` names where this call made it.
 */
export async function updateKey(
    appName: string,
    keys: string = `${dataDirectory('abide')}/update-keys`,
): Promise<{ privateKey: string; made: string | undefined }> {
    const given = envNamed('ABIDE_UPDATE_KEY')
    if (given) return { privateKey: given, made: undefined }
    const path = `${keys}/${appName}.key`
    const file = Bun.file(path)
    if (await file.exists())
        return { privateKey: (await file.text()).trim(), made: undefined }
    const privateKey = await newUpdateKey()
    await mkdir(dirname(path), { recursive: true })
    await Bun.write(path, `${privateKey}\n`)
    // Readable by its owner alone: it is what every installed copy trusts.
    await chmod(path, 0o600)
    return { privateKey, made: path }
}

/** 38.147 — `unsigned`, signed with `privateKey` over every field the native app acts on. */
export async function signedFeed(
    unsigned: Omit<UpdateFeed, 'signature'>,
    privateKey: string,
): Promise<UpdateFeed> {
    const key = await signingKey(privateKey, false)
    return {
        ...unsigned,
        signature: base64(
            await crypto.subtle.sign('Ed25519', key, signedText(unsigned)),
        ),
    }
}

/**
 * 38.146 — zips the `.app` at `app` into `directory` and writes the feed naming it, signed with
 * `privateKey`; answers the feed. A zip of an earlier bundle of the same app is removed.
 */
export async function publishUpdate(
    app: string,
    directory: string,
    release: { version: string; required: boolean; notes: string | null },
    privateKey: string,
): Promise<UpdateFeed> {
    const name = basename(app, '.app')
    const file = `${name}-${release.version}.zip`
    await mkdir(directory, { recursive: true })
    for (const entry of await readdir(directory))
        if (entry.startsWith(`${name}-`) && entry.endsWith('.zip'))
            await rm(`${directory}/${entry}`)
    // `ditto` rather than a zip of our own: it keeps the bundle's symlinks, modes and extended
    // attributes, which the code signature covers.
    await ran([
        'ditto',
        '-c',
        '-k',
        '--keepParent',
        app,
        `${directory}/${file}`,
    ])
    const sha256 = new Bun.CryptoHasher('sha256')
        .update(await Bun.file(`${directory}/${file}`).bytes())
        .digest('hex')
    const feed = await signedFeed({ ...release, file, sha256 }, privateKey)
    await Bun.write(
        `${directory}/${FEED_FILE}`,
        `${JSON.stringify(feed, null, 4)}\n`,
    )
    return feed
}

/**
 * 38.143 — the feed `answered` is, where `publicKey` signed it; otherwise the refusal naming what
 * is wrong with it.
 */
export async function verifiedFeed(
    answered: unknown,
    publicKey: string,
    target?: string,
): Promise<UpdateFeed | string> {
    if (
        !isRecord(answered) ||
        typeof answered.version !== 'string' ||
        typeof answered.file !== 'string' ||
        typeof answered.sha256 !== 'string' ||
        typeof answered.required !== 'boolean' ||
        (answered.notes !== null && typeof answered.notes !== 'string') ||
        (answered.target !== undefined &&
            typeof answered.target !== 'string') ||
        typeof answered.signature !== 'string'
    )
        return 'the update feed is not one `abide build` writes'
    const feed = answered as UpdateFeed
    const key = await crypto.subtle.importKey(
        'raw',
        Uint8Array.fromBase64(publicKey),
        'Ed25519',
        false,
        ['verify'],
    )
    // A signature that is not base64 at all is one this key did not make.
    const signed = await Promise.try(() =>
        crypto.subtle.verify(
            'Ed25519',
            key,
            Uint8Array.fromBase64(feed.signature),
            signedText(feed),
        ),
    ).catch(() => false)
    if (!signed)
        return 'the update feed is not signed by the key this app was bundled with'
    // 38.364 — signed for another platform, a build this one may not even start.
    return feed.target === target
        ? feed
        : `the update is for ${feed.target ?? 'the Mac app'}, and this is ${target ?? 'the Mac app'}`
}

/**
 * 38.363 — compresses the executable at `executable`, built for `target`, into `directory` and writes
 * the feed naming it, signed with `privateKey`; answers the feed.
 */
export async function publishExecutable(
    executable: string,
    directory: string,
    release: {
        version: string
        required: boolean
        notes: string | null
        target: string
    },
    privateKey: string,
): Promise<UpdateFeed> {
    await rm(directory, { recursive: true, force: true })
    const file = `${basename(executable)}-${release.version}.zst`
    const packed = await Bun.zstdCompress(await Bun.file(executable).bytes(), {
        level: 10,
    })
    await Bun.write(`${directory}/${file}`, packed)
    const sha256 = new Bun.CryptoHasher('sha256').update(packed).digest('hex')
    const feed = await signedFeed({ ...release, file, sha256 }, privateKey)
    await Bun.write(
        `${directory}/${FEED_FILE}`,
        `${JSON.stringify(feed, null, 4)}\n`,
    )
    return feed
}
