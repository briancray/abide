// 38.237 — THE MIGRATION ONTO `rpc`'S VERB MEMBERS: one verb is named by the member, never by
// `methods` (16.122). In each call of abide's `rpc` whose options are an object written in place,
// `methods` written as an array of one verb moves onto the callee — `rpc(f, { methods: ['POST'] })`
// is `rpc.POST(f)` — and the options go where nothing is left of them. `methods` written as anything
// the scan cannot read as verbs is a note (38.226): over a function it names one verb, which only the
// app knows.
//
// A SCAN, NOT A PARSE, as `toFetchOptions` is.

import { SyntaxKind } from 'typescript/unstable/ast'

import { abideBindings } from './hookCalls.ts'
import type { Note } from './Migration.ts'
import {
    lineAround,
    rewriteCode,
    type Splice,
    spliced,
    splicedOffset,
} from './rewriteCode.ts'
import {
    afterTypeArguments,
    argumentCommas,
    closerOf,
    type Token,
    tokenize,
} from './tokenize.ts'
import { propertiesAt } from './toSourceOptions.ts'

const VERBS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

const UNREAD =
    "`methods` here is no list of verbs the upgrade can read: over a function it names one verb, which is the member's now — `rpc.POST(…)` for `methods: ['POST']` — and `methods` stays for two or more. RULEBOOK 16.112, 16.122."

/** 38.237 — `text`, a file at `path`, with each `rpc` call naming one verb in `methods` called by that verb's member. */
export function toVerbed(
    text: string,
    path: string,
    note: Note = () => {},
): string {
    return rewriteCode(text, path, {
        word: 'rpc',
        module: (code) => verbed(code, note),
    })
}

function verbed(code: string, note: Note): string {
    const names = new Set<string>()
    for (const [local, imported] of abideBindings([code]))
        if (imported === 'rpc') names.add(local)
    if (names.size === 0) return code
    const edits: Splice[] = []
    const noted: number[] = []
    const tokens = tokenize(code)
    for (let at = 0; at < tokens.length; at += 1) {
        const token = tokens[at] as Token
        if (token.kind !== SyntaxKind.Identifier || !names.has(token.text))
            continue
        const before = tokens[at - 1]?.kind
        if (
            before === SyntaxKind.DotToken ||
            before === SyntaxKind.QuestionDotToken
        )
            continue
        const open = afterTypeArguments(tokens, at + 1)
        if (tokens[open]?.kind !== SyntaxKind.OpenParenToken) continue
        const comma = argumentCommas(tokens, open)[0]
        if (comma === undefined) continue
        const brace = comma + 1
        const properties = propertiesAt(tokens, brace)
        if (properties === undefined) continue
        const methods = properties.find(({ key }) => key.text === 'methods')
        if (methods === undefined) continue
        const verbs = verbsIn(tokens, methods.from, methods.to)
        if (verbs === undefined) {
            noted.push(token.start)
            continue
        }
        if (verbs.length !== 1) continue
        edits.push({ start: token.end, end: token.end, text: `.${verbs[0]}` })
        const close = closerOf(tokens, brace)
        const key = methods.from - 2
        // Read off the tokens rather than `properties`, which leaves a spread out.
        const alone =
            key === brace + 1 &&
            (methods.to === close || methods.to + 1 === close)
        if (alone)
            // `methods` alone: the options go with the comma ahead of them.
            edits.push({
                start: (tokens[comma] as Token).start,
                end: (tokens[close] as Token).end,
                text: '',
            })
        else {
            const last = methods.to === close
            edits.push(
                last
                    ? // The last property: the comma ahead of it goes instead.
                      {
                          start: (tokens[key - 1] as Token).start,
                          end: (tokens[methods.to - 1] as Token).end,
                          text: '',
                      }
                    : {
                          start: (tokens[key] as Token).start,
                          end: (tokens[methods.to + 1] as Token).start,
                          text: '',
                      },
            )
        }
    }
    const out = spliced(code, edits)
    for (const at of noted)
        note(lineAround(out, splicedOffset(at, edits)), UNREAD)
    return out
}

/**
 * The verbs an array literal between `from` and `to` names, each a string written in place, or
 * `undefined` where it is anything else.
 */
function verbsIn(
    tokens: readonly Token[],
    from: number,
    to: number,
): string[] | undefined {
    if (tokens[from]?.kind !== SyntaxKind.OpenBracketToken) return undefined
    const close = closerOf(tokens, from)
    if (close !== to - 1) return undefined
    const verbs: string[] = []
    for (let at = from + 1; at < close; at += 1) {
        const token = tokens[at] as Token
        if (token.kind === SyntaxKind.CommaToken) continue
        const verb = token.text.replace(/^['"]|['"]$/g, '')
        if (token.kind !== SyntaxKind.StringLiteral || !VERBS.has(verb))
            return undefined
        verbs.push(verb)
    }
    return verbs
}
