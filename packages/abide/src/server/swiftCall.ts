import {
    dlopen,
    FFIType,
    JSCallback,
    type Pointer,
    toArrayBuffer,
} from 'bun:ffi'

import { config } from './config.ts'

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
    free: (pointer: Pointer) => void
    done: JSCallback
}

let bridge: Bridge | undefined
let nextCall = 0
const pending = new Map<
    number,
    {
        resolve: (value: unknown) => void
        reject: (error: Error) => void
        bytes: boolean
    }
>()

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
    })
    // 38.244 — THREADSAFE: Swift answers from a thread of its own, and bun queues the call onto this
    // one, so what it hands back is read here and freed after.
    const done = new JSCallback(
        (id: number, pointer: Pointer, length: number, ok: boolean) => {
            const text = new TextDecoder().decode(
                new Uint8Array(toArrayBuffer(pointer, 0, Number(length))),
            )
            library.symbols.abide_swift_free(pointer)
            const call = pending.get(Number(id))
            if (call === undefined) return
            pending.delete(Number(id))
            if (!ok) {
                call.reject(new Error(text))
                return
            }
            const value = JSON.parse(text, withoutNull)
            call.resolve(
                call.bytes && typeof value === 'string'
                    ? Uint8Array.fromBase64(value)
                    : value,
            )
        },
        {
            args: [
                FFIType.i64_fast,
                FFIType.ptr,
                FFIType.i64_fast,
                FFIType.bool,
            ],
            returns: FFIType.void,
            threadsafe: true,
        },
    )
    return {
        call: library.symbols.abide_swift_call as Bridge['call'],
        free: library.symbols.abide_swift_free as Bridge['free'],
        done,
    }
}

/**
 * 38.242, 38.244 — calls the Swift function `name` (its module and signature, as the bridge's dispatch
 * names it) with `values`, answering what it returns; `bytes` where that is `Data`. What emitted
 * `.swift` modules call.
 */
export function swiftCall(
    name: string,
    values: unknown[],
    bytes: boolean,
): Promise<unknown> {
    const directory = config.get().APP_LIBRARY_DIR
    if (typeof directory !== 'string' || directory === '')
        return Promise.reject(
            new Error(
                `${name} is Swift, which runs in the native app and under abide dev — where APP_LIBRARY_DIR names the library it is built into.`,
            ),
        )
    bridge ??= opened(directory)
    const { call, done } = bridge
    return new Promise((resolve, reject) => {
        const id = nextCall++
        pending.set(id, { resolve, reject, bytes })
        const input = Buffer.from(JSON.stringify(values))
        call(
            id,
            Buffer.from(`${name}\0`),
            input,
            input.length,
            done.ptr as Pointer,
        )
    })
}
