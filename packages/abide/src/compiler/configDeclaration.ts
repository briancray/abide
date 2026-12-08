// 27.13 — `Config` AS EVERY CHECKER SEES IT, not only abide's. `abide check` and `abide lsp` type
// `Config` off each `onConfig`'s defaults inside the program they build (`checkedShadow`), which no
// other checker reads: plain `tsc`, and an editor's TypeScript server on a `.ts` file, read every
// field `unknown`. So the fields the defaults declare are printed, as the checker types them, into a
// declaration file of the app's build directory, which the app's tsconfig includes.
//
// A FIELD IS PRINTED ONLY WHERE THE PRINT STANDS ALONE. The printer spells a type another module
// declares by its bare name (`Shelf`), which the written file has no binding for — it has no host to
// resolve an `import("…")` through. So the printed members are checked once more as a module of their
// own (`CONFIG_PROBE`), and a field whose type that module cannot resolve is declared `unknown`: what
// the field read before, rather than a declaration file that does not check.

import {
    NodeBuilderFlags,
    type Project,
    SymbolFlags,
} from 'typescript/unstable/async'

import { SERVER_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { CHECKED_CONFIG } from './Lowering.ts'

/** Where the declaration is written, below the app's build directory. */
export const CONFIG_DECLARATION = 'types/config.d.ts'

/** The module the printed members are checked in, at the app's root, where the checker reads it. */
export const CONFIG_PROBE = 'abide-config-probe.ts'

/** Each `type __configNType = typeof __configN` a shadow declares (`configInterface`). */
const BOUND_TYPE = new RegExp(
    `\\btype (${CHECKED_CONFIG}\\d+Type) = typeof`,
    'g',
)

/** A field of `Config` as printed: its name as written in an interface, and its type. */
type ConfigField = { name: string; type: string }

/**
 * Each field the defaults bound in `shadows` declare, typed as the checker types it. The first to
 * declare a field wins, as `interface … extends` has the checker report a second that disagrees.
 */
export async function configFields(
    project: Project,
    shadows: readonly { path: string; text: string }[],
): Promise<ConfigField[]> {
    const checker = project.checker
    const fields = new Map<string, ConfigField>()
    for (const shadow of shadows)
        for (const match of shadow.text.matchAll(BOUND_TYPE)) {
            const symbol = await checker.getSymbolAtPosition(
                shadow.path,
                (match.index ?? 0) + 'type '.length,
            )
            if (symbol === undefined) continue
            const declared = await checker.getDeclaredTypeOfSymbol(symbol)
            if (declared === undefined) continue
            for (const property of await checker.getPropertiesOfType(
                declared,
            )) {
                if (fields.has(property.name)) continue
                const type = await checker.getTypeOfSymbol(property)
                if (type === undefined) continue
                const optional =
                    property.flags & SymbolFlags.Optional ? '?' : ''
                const printed = await checker.typeToString(
                    type,
                    undefined,
                    NodeBuilderFlags.NoTruncation,
                )
                fields.set(property.name, {
                    name: `${JSON.stringify(property.name)}${optional}`,
                    type: printed,
                })
            }
        }
    return [...fields.values()]
}

/** The probe module: one field per line, from the second line on, in a type of its own. */
export function configProbe(fields: readonly ConfigField[]): string {
    let members = ''
    for (const { name, type } of fields) members += `${name}: ${type}\n`
    return `export type Probe = {\n${members}}\n`
}

/**
 * The declaration for `fields`, each the probe found an error on (`refused`, by index) declared
 * `unknown`. A module declaring nothing where no `onConfig` files a default.
 */
export function configDeclaration(
    fields: readonly ConfigField[],
    refused: ReadonlySet<number>,
): string {
    if (fields.length === 0) return 'export {}\n'
    let members = ''
    for (let at = 0; at < fields.length; at += 1) {
        const { name, type } = fields[at] as ConfigField
        members += `        ${name}: ${refused.has(at) ? 'unknown' : type}\n`
    }
    return `// Written by \`abide check\` (RULEBOOK 27.14): the fields each \`onConfig\`'s defaults declare, for a
// checker that is not abide's. Not edited by hand; the next check writes it again.
export {}

declare module '${SERVER_SPECIFIER}' {
    interface Config {
${members}    }
}
`
}
