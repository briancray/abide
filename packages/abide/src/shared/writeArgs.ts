import type { CallOptions } from './rpc.ts'

/** What a member that sends a write is handed beside it: a call's options, and an `append`'s key (16.144). */
export type WriteOptions = CallOptions & { key?: string | undefined }

/** 16.117 — what a source's write is sent as: `given`, what its member was handed, and 58.4's `key` beside it. */
export function writeArgs(
    written: unknown,
    options: WriteOptions | undefined,
): Record<string, unknown> {
    const given = written === undefined ? [] : [written]
    return options?.key === undefined ? { given } : { given, key: options.key }
}
