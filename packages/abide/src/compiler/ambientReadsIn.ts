import {
    type CallExpression,
    type Node,
    SyntaxKind,
} from 'typescript/unstable/ast'
import {
    isCallExpression,
    isIdentifier,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isShorthandPropertyAssignment,
} from 'typescript/unstable/ast/is'
import type { Checker, Project } from 'typescript/unstable/async'

import { aliasedSymbol } from './aliasedSymbol.ts'
import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'
import {
    isWrittenInPlace,
    optionNamed,
    reactiveOptions,
} from './reactiveOptions.ts'

// 11.37 — A `global` VALUE'S BODY READING WHAT ONLY A REQUEST HAS. A `global` value is one for the
// whole process (11.34), so a body reading the request it happened to be built in answers every
// later request with the first one's `principal`, `cookies` or `route` — the one failure a page
// served to one person at a time never shows.
//
// WHAT THE BODY READS ITSELF, by the checker's own symbols: an app's `route` is not abide's, and
// abide's imported under another name is. A read reached through a function the body calls is not
// seen, and is the same limit 14.16 has.

// Where abide declares each ambient, and whether only its `.nonce` belongs to the request.
const AMBIENTS: { path: string; name: string; nonce: boolean }[] = [
    {
        path: FRAMEWORK_SOURCES.requestScope,
        name: 'request',
        nonce: false,
    },
    {
        path: FRAMEWORK_SOURCES.response,
        name: 'response',
        nonce: false,
    },
    {
        path: FRAMEWORK_SOURCES.principal,
        name: 'principal',
        nonce: false,
    },
    { path: FRAMEWORK_SOURCES.cookies, name: 'cookies', nonce: false },
    { path: FRAMEWORK_SOURCES.csp, name: 'csp', nonce: true },
    { path: FRAMEWORK_SOURCES.route, name: 'route', nonce: false },
]

/** The modules that declare abide's per-request ambients, each once. */
const AMBIENT_SOURCES: string[] = [
    ...new Set(AMBIENTS.map((ambient) => ambient.path)),
]

/**
 * Each module declaring an ambient, to the path `project`'s checker names it by — `Abide` in
 * `reactiveTypes.ts` has the reason: the checker folds case on a case-insensitive disk. Empty where
 * the project reaches none of them.
 */
export async function ambientPathsIn(
    project: Project,
): Promise<Map<string, string>> {
    const paths = new Map<string, string>()
    const declared = await Promise.all(
        AMBIENT_SOURCES.map((source) => project.program.getSourceFile(source)),
    )
    for (let at = 0; at < AMBIENT_SOURCES.length; at += 1) {
        const found = declared[at]?.path
        if (found !== undefined) paths.set(AMBIENT_SOURCES[at] as string, found)
    }
    return paths
}

/**
 * Where a `global` memo's body reads a per-request ambient, in source order.
 *
 * `paths` is `ambientPathsIn`'s answer.
 */
export async function ambientReadsIn(
    checker: Checker,
    sourceFile: Node,
    paths: Map<string, string>,
): Promise<{ at: number; ambient: string }[]> {
    // EVERY NAME A `global` BODY USES, whatever it is spelled: which ones are abide's ambients is
    // the symbol's answer.
    const candidates: Node[] = []
    const collect = (node: Node): void => {
        if (isIdentifier(node) && isUse(node)) candidates.push(node)
        node.forEachChild(collect)
    }
    const visit = (node: Node): void => {
        if (isCallExpression(node) && isGlobalReactive(node)) {
            const body = node.arguments[0]
            if (body !== undefined) collect(body)
        }
        node.forEachChild(visit)
    }
    visit(sourceFile)
    if (candidates.length === 0) return []
    const symbols = await checker.getSymbolAtLocation(candidates)
    const found: { at: number; ambient: string }[] = []
    await Promise.all(
        candidates.map(async (node, at) => {
            // `{ principal }` names the property; the value read is another symbol's.
            const symbol = isShorthandPropertyAssignment(node.parent)
                ? await checker.getShorthandAssignmentValueSymbol(node.parent)
                : symbols[at]
            if (symbol === undefined) return
            const target = await aliasedSymbol(checker, symbol)
            const declared = target.valueDeclaration?.path
            if (declared === undefined) return
            for (const ambient of AMBIENTS)
                if (
                    ambient.name === target.name &&
                    declared === paths.get(ambient.path) &&
                    (!ambient.nonce || readsNonce(node))
                )
                    found.push({
                        at: node.getStart(),
                        ambient: ambient.nonce
                            ? `${ambient.name}.nonce`
                            : ambient.name,
                    })
        }),
    )
    found.sort((one, two) => one.at - two.at)
    return found
}

/**
 * Whether a call builds a `global` value over a body written in place: `memo(() => …, { global:
 * true })` or `GET(() => …, { global: true })`, the option a literal `true`.
 */
function isGlobalReactive(call: CallExpression): boolean {
    if (!isWrittenInPlace(call.arguments[0])) return false
    const options = reactiveOptions(call)
    return (
        options !== undefined &&
        optionNamed(options, 'global')?.kind === SyntaxKind.TrueKeyword
    )
}

/** Whether a name stands for a value, rather than a property or a key that spells one. */
function isUse(node: Node): boolean {
    const parent = node.parent
    if (isPropertyAccessExpression(parent) && parent.name === node) return false
    return !(isPropertyAssignment(parent) && parent.name === node)
}

/**
 * Whether the name is read as `name.nonce`.
 *
 * `csp` is one per request only in its `nonce`.
 */
function readsNonce(node: Node): boolean {
    const parent = node.parent
    return (
        isPropertyAccessExpression(parent) &&
        parent.expression === node &&
        isIdentifier(parent.name) &&
        parent.name.text === 'nonce'
    )
}
