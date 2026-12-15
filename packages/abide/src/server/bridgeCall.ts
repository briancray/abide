import {
    dlopen,
    type FFIFunction,
    FFIType,
    JSCallback,
    type Pointer,
    toArrayBuffer,
} from 'bun:ffi'

import { messageOf } from '#shared/messageOf.ts'

import { BRIDGE_REPLY } from './BRIDGE_REPLY.ts'
import type { BridgedLanguage } from './bridgedFileOf.ts'

// ONE CALLING CONVENTION FOR EVERY NATIVE BRIDGE: a library abide compiles from the app's Swift
// (`swiftBridge`) or Rust (`rustBridge`) exports the same four C entry points under its language's
// prefix — `abide_<language>_call`, `_pull`, `_cancel` and `_free` — so what crosses, how an answer is
// read and how a stream is pulled are decided here once, and each language's module says only where
// its library is.

/** An opened bridge library: its entry points, and the callback every answer comes back through. */
export type Bridge = {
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
    done: JSCallback
    /** Every entry point the library was opened with, the language's own among them. */
    symbols: Record<string, (...args: never[]) => unknown>
}

/**
 * Where bytes lie in a JSON value: the value itself — as base64 (`1`), as `Codable` writes a `Data`,
 * or as an array of numbers (`2`), as serde writes a `Vec<u8>` — each element of an array
 * (`[shape]`), each value of a dictionary (`{ '*': shape }` — no field is named `*`), or the fields of
 * a struct named. A struct reaching itself is a shape reaching itself.
 */
export type Shape = 1 | 2 | [Shape] | { [field: string]: Shape }

/**
 * How a function's answers read: as JSON, as bytes themselves, or as JSON whose bytes lie where the
 * shape says — decided by the generated module, which knows the type.
 */
export type Decoding = 'json' | 'bytes' | Shape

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

let nextCall = 0
const waiting = new Map<number, Waiting>()
const DECODER = new TextDecoder()

/** Whether any call or stream is still waiting on a bridge. */
export function bridgeWaiting(): boolean {
    return waiting.size > 0
}

/** 38.248 — a JSON `null` is the `nil` or `None` an optional answers, which reads as `undefined`. */
function withoutNull(_key: string, value: unknown): unknown {
    return value === null ? undefined : value
}

/** `value`, read back from JSON, with the bytes `shape` places turned to a `Uint8Array` in place. */
function revived(value: unknown, shape: Shape): unknown {
    if (value === undefined || value === null) return value
    if (shape === 1)
        return typeof value === 'string' ? Uint8Array.fromBase64(value) : value
    if (shape === 2)
        return Array.isArray(value) ? Uint8Array.from(value) : value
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

/** A copy of `value` with every `Uint8Array` `shape` places written as that shape reads it back. */
function encoded(value: unknown, shape: Shape): unknown {
    if (value === undefined || value === null) return value
    if (shape === 1)
        return value instanceof Uint8Array ? value.toBase64() : value
    if (shape === 2)
        return value instanceof Uint8Array ? Array.from(value) : value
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

/**
 * The bridge library at `path`, whose entry points carry `language`'s prefix, opened with `extra`
 * entry points of its own; why it did not open, where it did not, for the caller to try again.
 */
export function openedBridge(
    path: string,
    language: BridgedLanguage,
    extra: Record<string, FFIFunction> = {},
): Bridge | Error {
    const prefix = `abide_${language.built}`
    let library: ReturnType<typeof dlopen>
    try {
        library = dlopen(path, {
            [`${prefix}_call`]: {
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
            [`${prefix}_free`]: {
                args: [FFIType.ptr],
                returns: FFIType.void,
            },
            [`${prefix}_pull`]: {
                args: [FFIType.i64],
                returns: FFIType.void,
            },
            [`${prefix}_cancel`]: {
                args: [FFIType.i64],
                returns: FFIType.void,
            },
            ...extra,
        })
    } catch (thrown) {
        return new Error(
            `the app's ${language.name} library did not open: ${messageOf(thrown)}`,
        )
    }
    const symbols = library.symbols as Record<
        string,
        (...args: never[]) => unknown
    >
    const free = symbols[`${prefix}_free`] as (pointer: Pointer) => void
    const cancel = symbols[`${prefix}_cancel`] as Bridge['cancel']
    // 38.247 — THREADSAFE: the library answers from a thread of its own, and bun queues the call onto
    // this one, so what it hands back is copied here and freed after.
    const done = new JSCallback(
        (id: number, pointer: Pointer, length: number, kind: number) => {
            const call = waiting.get(Number(id))
            let value: unknown
            let failed = kind === BRIDGE_REPLY.failure
            if (call !== undefined && kind !== BRIDGE_REPLY.end) {
                // An answer that does not read as its type fails its call, rather than leaving it waiting.
                try {
                    const view =
                        length === 0
                            ? new Uint8Array()
                            : new Uint8Array(
                                  toArrayBuffer(pointer, 0, Number(length)),
                              )
                    if (failed) value = new Error(DECODER.decode(view))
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
                } catch (thrown) {
                    value = thrown
                    failed = true
                }
            }
            free(pointer)
            if (call === undefined) return
            if (!call.stream) {
                waiting.delete(Number(id))
                if (failed) call.reject(value as Error)
                else call.resolve(value)
                return
            }
            if (kind === BRIDGE_REPLY.end) {
                waiting.delete(Number(id))
                call.controller.close()
            } else if (failed) {
                waiting.delete(Number(id))
                // An element that failed to read leaves its sequence running on the library's side.
                if (kind === BRIDGE_REPLY.answer) cancel(Number(id))
                call.controller.error(value)
            } else call.controller.enqueue(value)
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
        call: symbols[`${prefix}_call`] as Bridge['call'],
        pull: symbols[`${prefix}_pull`] as Bridge['pull'],
        cancel,
        done,
        symbols,
    }
}

/**
 * Hands `values` to the function `name` under `id`: as JSON, save a `Uint8Array`, whose bytes follow
 * the JSON and whose place in it holds their start and end there, and the bytes each of `shapes`
 * places inside a value, as that shape writes them.
 */
function called(
    opened: Bridge,
    id: number,
    name: string,
    values: unknown[],
    shapes: (Shape | undefined)[] | undefined,
) {
    const bytes: Uint8Array[] = []
    let end = 0
    for (let index = 0; index < values.length; index++) {
        const value = values[index]
        const shape = shapes?.[index]
        // A value with a shape is JSON throughout, its bytes where the shape says.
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
 * Calls the function `name` of the bridge `found` answers with `values`, each with its bytes where
 * `shapes` says, answering what it returns, read as `decoding` says.
 */
export function bridgeCall(
    found: Bridge | Error,
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): Promise<unknown> {
    if (found instanceof Error) return Promise.reject(found)
    return new Promise((resolve, reject) => {
        const id = nextCall++
        waiting.set(id, { stream: false, resolve, reject, decoding })
        called(found, id, name, values, shapes)
    })
}

/**
 * 38.252-38.254, 38.308-38.310 — calls the function `name`, which answers a sequence, and reads it as
 * a `ReadableStream` whose every pull asks the library for one element, and whose cancel cancels
 * what reads the sequence there. `find` is asked for the bridge when the stream starts.
 */
export function bridgeStream(
    find: () => Bridge | Error,
    name: string,
    values: unknown[],
    decoding: Decoding,
    shapes?: (Shape | undefined)[],
): ReadableStream<unknown> {
    const id = nextCall++
    let opened: Bridge | undefined
    return new ReadableStream<unknown>({
        start(controller) {
            const found = find()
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
