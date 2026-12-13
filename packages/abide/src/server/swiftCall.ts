import {
    dlopen,
    FFIType,
    JSCallback,
    type Pointer,
    toArrayBuffer,
} from 'bun:ffi'

import { config } from './config.ts'
import { SWIFT_REPLY } from './SWIFT_REPLY.ts'

/** The library every `.swift` import calls into, beside the app's own in `APP_LIBRARY_DIR`. */
export const BRIDGE_LIBRARY = 'libAbideSwift.dylib'

type Bridge = {
    call: (
        id: number,
        name: Uint8Array,
        input: Uint8Array,
        jsonLength: number,
        length: number,
        done: Pointer,
    ) => void
    pull: (id: number) => void
    cancel: (id: number) => void
    serveMain: () => boolean
    done: JSCallback
}

/**
 * Where a `Data` lies in a JSON value, as base64: the value itself (`1`), each element of an array
 * (`[shape]`), each value of a dictionary (`{ '*': shape }` — no Swift field is named `*`), or the
 * fields of a struct named. A struct reaching itself is a shape reaching itself.
 */
type Shape = 1 | [Shape] | { [field: string]: Shape }

/**
 * How a function's answers read: as JSON, as the bytes of a `Data` themselves, or as JSON whose
 * `Data` lie where the shape says — decided by the generated module, which knows the type.
 */
type Decoding = 'json' | 'bytes' | Shape

/** A call waiting on its one answer, or a stream on its next, by the id it was made under. */
type Waiting =
    | {
          stream: false
          resolve: (value: unknown) => void
          reject: (error: Error) => void
          decoding: Decoding
      }
    | {
          stream: true
          controller: ReadableStreamDefaultController<unknown>
          arrived: (() => void) | undefined
          decoding: Decoding
      }

let bridge: Bridge | undefined
let nextCall = 0
const waiting = new Map<number, Waiting>()
const DECODER = new TextDecoder()

/** 38.248 — a JSON `null` is the Swift `nil` an optional answers, which reads as `undefined`. */
function withoutNull(_key: string, value: unknown): unknown {
    return value === null ? undefined : value
}

/** `value`, read back from JSON, with every base64 string `shape` places turned to its bytes in place. */
function revived(value: unknown, shape: Shape): unknown {
    if (value === undefined || value === null) return value
    if (shape === 1)
        return typeof value === 'string' ? Uint8Array.fromBase64(value) : value
    const record = value as Record<string, unknown>
    if (Array.isArray(shape)) {
        const list = value as unknown[]
        for (let index = 0; index < list.length; index++)
            list[index] = revived(list[index], shape[0])
        return value
    }
    const each = shape['*']
    if (each !== undefined) {
        for (const key in record) record[key] = revived(record[key], each)
        return value
    }
    // A field read back as `undefined` has no key, and keeps none.
    for (const field in shape)
        if (field in record)
            record[field] = revived(record[field], shape[field] as Shape)
    return value
}

/** A copy of `value` with every `Uint8Array` `shape` places as base64, as `Codable` reads `Data`. */
function encoded(value: unknown, shape: Shape): unknown {
    if (value === undefined || value === null) return value
    if (shape === 1)
        return value instanceof Uint8Array ? value.toBase64() : value
    if (Array.isArray(shape)) {
        const list = value as unknown[]
        const copy = new Array<unknown>(list.length)
        for (let index = 0; index < list.length; index++)
            copy[index] = encoded(list[index], shape[0])
        return copy
    }
    const record = value as Record<string, unknown>
    const each = shape['*']
    if (each !== undefined) {
        const copy: Record<string, unknown> = {}
        for (const key in record) copy[key] = encoded(record[key], each)
        return copy
    }
    const copy = { ...record }
    for (const field in shape)
        if (field in record)
            copy[field] = encoded(record[field], shape[field] as Shape)
    return copy
}

function opened(directory: string): Bridge {
    const library = dlopen(`${directory}/${BRIDGE_LIBRARY}`, {
        abide_swift_call: {
            args: [
                FFIType.i64,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.i64,
                FFIType.i64,
                FFIType.function,
            ],
            returns: FFIType.void,
        },
        abide_swift_free: { args: [FFIType.ptr], returns: FFIType.void },
        abide_swift_pull: { args: [FFIType.i64], returns: FFIType.void },
        abide_swift_cancel: { args: [FFIType.i64], returns: FFIType.void },
        abide_swift_serve_main: { args: [], returns: FFIType.bool },
    })
    // 38.247 — THREADSAFE: Swift answers from a thread of its own, and bun queues the call onto this
    // one, so what it hands back is copied here and freed after.
    const done = new JSCallback(
        (id: number, pointer: Pointer, length: number, kind: number) => {
            const call = waiting.get(Number(id))
            let value: unknown
            if (call !== undefined && kind !== SWIFT_REPLY.end) {
                const view =
                    length === 0
                        ? new Uint8Array()
                        : new Uint8Array(
                              toArrayBuffer(pointer, 0, Number(length)),
                          )
                if (kind === SWIFT_REPLY.failure)
                    value = new Error(DECODER.decode(view))
                // A copy, since the bytes outlive the buffer freed below.
                else if (call.decoding === 'bytes') value = view.slice()
                else {
                    const text = DECODER.decode(view)
                    // A reviver costs a call per value, so it runs only where a `null` may be.
                    value = text.includes('null')
                        ? JSON.parse(text, withoutNull)
                        : JSON.parse(text)
                    if (call.decoding !== 'json')
                        value = revived(value, call.decoding)
                }
            }
            library.symbols.abide_swift_free(pointer)
            if (call === undefined) return
            if (!call.stream) {
                waiting.delete(Number(id))
                if (kind === SWIFT_REPLY.failure) call.reject(value as Error)
                else call.resolve(value)
                return
            }
            if (kind === SWIFT_REPLY.answer) call.controller.enqueue(value)
            else {
                waiting.delete(Number(id))
                if (kind === SWIFT_REPLY.end) call.controller.close()
                else call.controller.error(value)
            }
            const arrived = call.arrived
            call.arrived = undefined
            arrived?.()
        },
        {
            args: [
                FFIType.i64_fast,
                FFIType.ptr,
                FFIType.i64_fast,
                FFIType.i32,
            ],
            returns: FFIType.void,
            threadsafe: true,
        },
    )
    return {
        call: library.symbols.abide_swift_call as Bridge['call'],
        pull: library.symbols.abide_swift_pull as Bridge['pull'],
        cancel: library.symbols.abide_swift_cancel as Bridge['cancel'],
        serveMain: library.symbols
            .abide_swift_serve_main as Bridge['serveMain'],
        done,
    }
}

/** The bridge, or why there is none: only the native app and `abide dev` build one. */
function bridgeFor(name: string): Bridge | Error {
    const directory = config.get().APP_LIBRARY_DIR
    if (typeof directory !== 'string' || directory === '')
        return new Error(
            `${name} is Swift, which runs in the native app and under abide dev — where APP_LIBRARY_DIR names the library it is built into.`,
        )
    bridge ??= opened(directory)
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

function serveMainWhileWaiting(opened: Bridge) {
    if (mainPasses !== undefined || !mainIsBuns) return
    mainPasses = setInterval(() => {
        if (waiting.size > 0 && (mainIsBuns = opened.serveMain())) return
        clearInterval(mainPasses)
        mainPasses = undefined
    }, MAIN_PASS_INTERVAL_MS).unref()
}

/**
 * Hands `values` to the Swift function `name` under `id`: as JSON, save a `Uint8Array`, whose bytes
 * follow the JSON and whose place in it holds their start and end there (`abideBytes`), and the
 * `Data` each of `shapes` places inside a value, as base64.
 */
function called(
    opened: Bridge,
    id: number,
    name: string,
    values: unknown[],
    shapes: (Shape | undefined)[] | undefined,
) {
    serveMainWhileWaiting(opened)
    const bytes: Uint8Array[] = []
    let end = 0
    for (let index = 0; index < values.length; index++) {
        const value = values[index]
        const shape = shapes?.[index]
        // A value with a shape is JSON throughout, its `Data` base64 where the shape says.
        if (shape !== undefined) {
            values[index] = encoded(value, shape)
            continue
        }
        if (!(value instanceof Uint8Array)) continue
        bytes.push(value)
        values[index] = [end, (end += value.byteLength)]
    }
    const json = Buffer.from(JSON.stringify(values))
    const input = bytes.length === 0 ? json : Buffer.concat([json, ...bytes])
    opened.call(
        id,
        Buffer.from(`${name}\0`),
        input,
        json.length,
        input.length,
        opened.done.ptr as Pointer,
    )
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
    const opened = bridgeFor(name)
    if (opened instanceof Error) return Promise.reject(opened)
    return new Promise((resolve, reject) => {
        const id = nextCall++
        waiting.set(id, { stream: false, resolve, reject, decoding })
        called(opened, id, name, values, shapes)
    })
}

/**
 * 38.252-38.254 — calls the Swift function `name`, which answers a stream, and reads it as a `ReadableStream`
 * whose every pull asks the Swift side for one element, and whose cancel cancels the task reading it.
 */
export function swiftStream(
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): ReadableStream<unknown> {
    const id = nextCall++
    let opened: Bridge | undefined
    return new ReadableStream<unknown>({
        start(controller) {
            const found = bridgeFor(name)
            if (found instanceof Error) {
                controller.error(found)
                return
            }
            opened = found
            waiting.set(id, {
                stream: true,
                controller,
                arrived: undefined,
                decoding,
            })
            called(opened, id, name, values, shapes)
        },
        // Settled by the element, the end or the failure it asked for, so the next pull waits on it.
        pull() {
            const call = waiting.get(id)
            if (opened === undefined || call?.stream !== true) return
            // `done` runs on this thread, so nothing arrives before `arrived` is set.
            opened.pull(id)
            return new Promise<void>((resolve) => {
                call.arrived = resolve
            })
        },
        cancel() {
            waiting.delete(id)
            opened?.cancel(id)
        },
    })
}
