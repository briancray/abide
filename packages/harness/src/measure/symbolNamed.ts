/**
 * The symbol `holder` keeps under `description`, a private one of happy-dom's the preload reaches
 * for — thrown for by `clause` where happy-dom no longer keeps it, rather than read as `undefined`
 * and degrading the bridge it was found for in silence.
 */
export function symbolNamed(
    holder: object,
    description: string,
    clause: string,
): symbol {
    const found = Object.getOwnPropertySymbols(holder).find(
        (symbol) => symbol.description === description,
    )
    if (found === undefined)
        throw new Error(
            `@abide/harness: happy-dom no longer keeps '${description}' where the preload reads it. RULEBOOK ${clause}.`,
        )
    return found
}
