import { dirname } from 'node:path' // bun exposes no path helpers of its own

import {
    type Bridge,
    bridgeCall,
    bridgeStream,
    type Decoding,
    openedBridge,
    type Shape,
} from './bridgeCall.ts'
import { RUST_LIBRARY_NAME } from './RUST_CRATE.ts'

let bridge: Bridge | Error | undefined

/**
 * 38.309 — the bridge library a `.rs` import calls into: the one embedded in the executable `abide
 * build` wrote, where the process is one, and otherwise `built`, where the app's last build of its
 * crate left it — which is what `abide dev`, a served build and `bun test` run.
 *
 * AN EMBEDDED FILE IS NAMED BELOW THE EXECUTABLE'S OWN ROOT, which is where its entry is, so it is
 * found from the process's main module rather than from this module, which a worker's bundle holds.
 */
function bridgeFor(built: string): Bridge | Error {
    if (bridge !== undefined) return bridge
    let path = built
    for (const file of Bun.embeddedFiles) {
        const name = (file as Blob & { name: string }).name
        if (!name.startsWith(RUST_LIBRARY_NAME)) continue
        path = `${dirname(Bun.main)}/${name}`
        break
    }
    try {
        bridge = openedBridge(path, 'rust')
    } catch (thrown) {
        bridge = new Error(
            `the app's Rust library did not open: ${(thrown as Error).message}`,
        )
    }
    return bridge
}

/**
 * 38.305, 38.307 — calls the Rust function `name` (its path below the crate, as the bridge's dispatch
 * names it) with `values`, each with its bytes where `shapes` says, answering what it returns, read as
 * `decoding` says. What emitted `.rs` modules call, `built` naming the library their build wrote.
 */
export function rustCall(
    built: string,
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): Promise<unknown> {
    return bridgeCall(bridgeFor(built), name, values, decoding, shapes)
}

/** 38.311-38.313 — calls the Rust function `name`, which answers an iterator, as a `ReadableStream`. */
export function rustStream(
    built: string,
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): ReadableStream<unknown> {
    return bridgeStream(() => bridgeFor(built), name, values, decoding, shapes)
}
