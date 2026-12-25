import type { RpcSource } from './rpc.ts'
import { SOURCE_MEMBERS } from './SOURCE_MEMBERS.ts'

/**
 * 16.115, 16.117 — a plain value or a promise of one as `rpc` reads it: its `set` and `patch` the
 * `Rpc`'s own writes on the entry it serves, and nothing to follow or look at.
 *
 * A VALUE IS THE SERVER'S ONE VALUE, every request reading and writing the same entry: a value per
 * request (11.32) would forget a write the moment its request answered. A promise is the value form's
 * own (16.1), which takes no source's options (11.81).
 */
export function valueSource(value: unknown): RpcSource {
    const promised = value instanceof Promise
    return {
        read: promised ? value : () => value,
        ...SOURCE_MEMBERS.value,
        write: () => undefined,
        follow: () => {},
        look: () => {},
        global: promised ? undefined : true,
        args: undefined,
        columns: undefined,
        positions: undefined,
    }
}
