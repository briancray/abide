import type { Node } from 'typescript/ast'
import {
    isArrayBindingPattern,
    isIdentifier,
    isObjectBindingPattern,
} from 'typescript/ast/is'

/** Each identifier `name` binds: itself, or every name an object or array pattern destructures. */
export function patternNames(
    name: Node | undefined,
    visit: (identifier: Node & { text: string }) => void,
): void {
    if (name === undefined) return
    if (isIdentifier(name)) visit(name)
    else if (isObjectBindingPattern(name) || isArrayBindingPattern(name))
        for (const element of name.elements)
            patternNames((element as { name?: Node | undefined }).name, visit)
}
