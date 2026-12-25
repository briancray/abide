import { FFIType } from 'bun:ffi'

import {
    type Bridge,
    bridgeCall,
    bridgeStream,
    bridgeWaiting,
    type Decoding,
    openedBridge,
    type Shape,
} from './bridgeCall.ts'
import { BRIDGED_LANGUAGES } from './bridgedFileOf.ts'
import { config } from './config.ts'
import { SWIFT_BRIDGE_NAME } from './SWIFT_BRIDGE_NAME.ts'

let bridge: Bridge | undefined
let serveMain: (() => boolean) | undefined

/**
 * The bridge, or why there is none: only the native app and `abide dev` build one, beside the app's
 * own libraries in `ABIDE_LIBRARY_DIR`.
 */
function bridgeFor(name: string): Bridge | Error {
    if (bridge === undefined) {
        const directory = config.get().ABIDE_LIBRARY_DIR
        if (typeof directory !== 'string' || directory === '')
            return new Error(
                `${name} is Swift, which runs in the native app and under abide dev — where ABIDE_LIBRARY_DIR names the library it is built into.`,
            )
        const opened = openedBridge(
            `${directory}/lib${SWIFT_BRIDGE_NAME}.dylib`,
            BRIDGED_LANGUAGES.swift,
            { abide_swift_serve_main: { args: [], returns: FFIType.bool } },
        )
        if (opened instanceof Error) return opened
        bridge = opened
        serveMain = opened.symbols.abide_swift_serve_main as () => boolean
    }
    serveMainWhileWaiting()
    return bridge
}

// 38.256 — AN APPLE API ANSWERING ON THE MAIN THREAD answers into the main queue or the main run
// loop, which only a thread waiting in that loop serves. In the native window AppKit's wait is that
// thread (`appKitLoop`) and the app runs on another; under `abide dev` and `start` the main thread
// is bun's own loop, which never waits in it. So while a call is outstanding, each tick runs one
// pass of it from here — the pass answers false off the main thread, and the ticks stop for good.
const MAIN_PASS_INTERVAL_MS = 5
let mainPasses: Timer | undefined
let mainIsBuns = true

function serveMainWhileWaiting() {
    if (mainPasses !== undefined || !mainIsBuns) return
    mainPasses = setInterval(() => {
        if (bridgeWaiting() && (mainIsBuns = serveMain?.() === true)) return
        clearInterval(mainPasses)
        mainPasses = undefined
    }, MAIN_PASS_INTERVAL_MS).unref()
}

/**
 * 38.245, 38.247 — calls the Swift function `name` (its module and signature, as the bridge's dispatch
 * names it) with `values`, each with its `Data` where `shapes` says, answering what it returns, read
 * as `decoding` says.
 * What emitted `.swift` modules call.
 */
export function swiftCall(
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): Promise<unknown> {
    return bridgeCall(bridgeFor(name), name, values, decoding, shapes)
}

/** 38.252-38.254 — calls the Swift function `name`, which answers a stream, as a `ReadableStream`. */
export function swiftStream(
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): ReadableStream<unknown> {
    return bridgeStream(() => bridgeFor(name), name, values, decoding, shapes)
}
