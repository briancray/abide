import { dlopen, type FFIFunction } from 'bun:ffi'

/** `dlopen`'s symbols, with a pointer they return read as the `Pointer` `bun:ffi` hands back. */
type PointerSymbols<Symbols extends Record<string, FFIFunction>> = {
    [Name in keyof ReturnType<typeof dlopen<Symbols>>['symbols']]: ReturnType<
        typeof dlopen<Symbols>
    >['symbols'][Name] extends (...args: infer Args) => infer Returned
        ? (...args: Args) => Exclude<Returned, bigint>
        : never
}

/**
 * Opens `file` as `dlopen` does, or throws what `missing` says of it. `bun:ffi` types a returned
 * pointer as possibly a `bigint`, which it is only for a `u64` — so the native windows read one as
 * the `Pointer` it is.
 */
export function pointerLibrary<Symbols extends Record<string, FFIFunction>>(
    file: string,
    symbols: Symbols,
    missing: (file: string, reason: string) => Error,
): { symbols: PointerSymbols<Symbols> } {
    try {
        return dlopen(file, symbols) as unknown as {
            symbols: PointerSymbols<Symbols>
        }
    } catch (thrown) {
        throw missing(file, (thrown as Error).message)
    }
}
