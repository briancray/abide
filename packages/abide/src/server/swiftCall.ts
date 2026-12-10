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
        length: number,
        done: Pointer,
    ) => void
    pull: (id: number) => void
    cancel: (id: number) => void
    done: JSCallback
}

/** A call waiting on its one answer, or a stream on its next, by the id it was made under. */
type Waiting =
    | {
          stream: false
          resolve: (value: unknown) => void
          reject: (error: Error) => void
          base64: boolean
      }
    | {
          stream: true
          controller: ReadableStreamDefaultController<unknown>
          arrived: (() => void) | undefined
          base64: boolean
      }

let bridge: Bridge | undefined
let nextCall = 0
const waiting = new Map<number, Waiting>()

/** 38.245 — a JSON `null` is the Swift `nil` an optional answers, which reads as `undefined`. */
function withoutNull(_key: string, value: unknown): unknown {
    return value === null ? undefined : value
}

function opened(directory: string): Bridge {
    const library = dlopen(`${directory}/${BRIDGE_LIBRARY}`, {
        abide_swift_call: {
            args: [
                FFIType.i64,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.i64,
                FFIType.function,
            ],
            returns: FFIType.void,
        },
        abide_swift_free: { args: [FFIType.ptr], returns: FFIType.void },
        abide_swift_pull: { args: [FFIType.i64], returns: FFIType.void },
        abide_swift_cancel: { args: [FFIType.i64], returns: FFIType.void },
    })
    // 38.244 — THREADSAFE: Swift answers from a thread of its own, and bun queues the call onto this
    // one, so what it hands back is copied here and freed after.
    const done = new JSCallback(
        (id: number, pointer: Pointer, length: number, kind: number) => {
            const bytes =
                length === 0
                    ? new Uint8Array()
                    : new Uint8Array(
                          toArrayBuffer(pointer, 0, Number(length)),
                      ).slice()
            library.symbols.abide_swift_free(pointer)
            const call = waiting.get(Number(id))
            if (call === undefined) return
            let value: unknown
            if (kind === SWIFT_REPLY.bytes || kind === SWIFT_REPLY.byteChunk)
                value = bytes
            else if (kind !== SWIFT_REPLY.end) {
                const text = new TextDecoder().decode(bytes)
                if (kind === SWIFT_REPLY.failure) value = new Error(text)
                else {
                    value = JSON.parse(text, withoutNull)
                    if (call.base64 && typeof value === 'string')
                        value = Uint8Array.fromBase64(value)
                }
            }
            if (!call.stream) {
                waiting.delete(Number(id))
                if (kind === SWIFT_REPLY.failure) call.reject(value as Error)
                else call.resolve(value)
                return
            }
            if (kind === SWIFT_REPLY.chunk || kind === SWIFT_REPLY.byteChunk)
                call.controller.enqueue(value)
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

/** Hands `values` to the Swift function `name` under `id`. */
function called(opened: Bridge, id: number, name: string, values: unknown[]) {
    const input = Buffer.from(JSON.stringify(values))
    opened.call(
        id,
        Buffer.from(`${name}\0`),
        input,
        input.length,
        opened.done.ptr as Pointer,
    )
}

/**
 * 38.242, 38.244 — calls the Swift function `name` (its module and signature, as the bridge's dispatch
 * names it) with `values`, answering what it returns; `base64` where that is an optional `Data`.
 * What emitted `.swift` modules call.
 */
export function swiftCall(
    name: string,
    values: unknown[],
    base64: boolean,
): Promise<unknown> {
    const opened = bridgeFor(name)
    if (opened instanceof Error) return Promise.reject(opened)
    return new Promise((resolve, reject) => {
        const id = nextCall++
        waiting.set(id, { stream: false, resolve, reject, base64 })
        called(opened, id, name, values)
    })
}

/**
 * 38.249-38.251 — calls the Swift function `name`, which answers a stream, and reads it as a `ReadableStream`
 * whose every pull asks the Swift side for one element, and whose cancel cancels the task reading it.
 */
export function swiftStream(
    name: string,
    values: unknown[],
    base64: boolean,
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
                base64,
            })
            called(opened, id, name, values)
        },
        // Settled by the element, the end or the failure it asked for, so the next pull waits on it.
        pull() {
            const call = waiting.get(id)
            if (opened === undefined || call?.stream !== true) return
            const asking = opened
            return new Promise<void>((resolve) => {
                call.arrived = resolve
                asking.pull(id)
            })
        },
        cancel() {
            waiting.delete(id)
            opened?.cancel(id)
        },
    })
}
