// THE PROPERTIES OF AN OBJECT LITERAL, found for a migration to move or drop.

import { SyntaxKind } from 'typescript/unstable/ast'

import type { Splice } from './rewriteCode.ts'
import { nesting, type Token } from './tokenize.ts'

/** One top-level property of an options literal: its name, and the tokens its value spans. */
export type Property = {
    name: string
    /** The name's token. */
    start: number
    /** The value's last token — the name's own where it is shorthand. */
    end: number
    /** The comma after it, or -1 where it is the last. */
    comma: number
    shorthand: boolean
}

/** Each property at the top of the object literal whose braces are at `open` and `close`. */
export function propertiesOf(
    tokens: readonly Token[],
    open: number,
    close: number,
): Property[] {
    const properties: Property[] = []
    let start = open + 1
    let depth = 0
    for (let at = open + 1; at <= close; at += 1) {
        const kind = (tokens[at] as Token).kind
        const ends =
            at === close || (depth === 0 && kind === SyntaxKind.CommaToken)
        if (!ends) {
            depth += nesting(kind)
            continue
        }
        if (at > start) {
            const name = tokens[start] as Token
            const colon = tokens[start + 1]?.kind === SyntaxKind.ColonToken
            properties.push({
                name: name.kind === SyntaxKind.Identifier ? name.text : '',
                start,
                end: at - 1,
                comma: at === close ? -1 : at,
                shorthand: !colon,
            })
        }
        start = at + 1
    }
    return properties
}

/** The splice taking `property` out with the comma that joins it to its neighbour. */
export function dropSplice(
    code: string,
    tokens: readonly Token[],
    property: Property,
): Splice {
    const start = (tokens[property.start] as Token).start
    if (property.comma !== -1) {
        const comma = tokens[property.comma] as Token
        // The last one, its comma trailing: the line it stood on goes, and the closer keeps its own.
        if (tokens[property.comma + 1]?.kind === SyntaxKind.CloseBraceToken) {
            let from = start
            while (/\s/.test(code[from - 1] ?? '')) from -= 1
            return { start: from, end: comma.end, text: '' }
        }
        // To the next property or the comment ahead of it, which is that property's.
        let end = comma.end
        while (/\s/.test(code[end] ?? '')) end += 1
        return { start, end, text: '' }
    }
    // The last property: the comma ahead of it goes instead.
    const ahead = tokens[property.start - 1] as Token
    return {
        start: ahead.start,
        end: (tokens[property.end] as Token).end,
        text: '',
    }
}
