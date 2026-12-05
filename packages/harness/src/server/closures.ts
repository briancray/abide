// A CLOSURE IS A PAIR, and this exists so nobody re-derives which pair. JSC reports
// one as a `Function` and a `JSLexicalEnvironment` together; confirmed under bun
// 1.4.2, five closures move the pair by exactly +5/+5 after a `fullGC`, and `Scope`
// never appears as a key at all.

import { retained } from './retained.ts'

/** The `Function` / `JSLexicalEnvironment` pair a body left reachable, from `retained()`. */
export function closures(body: () => unknown): {
    /** The functions the body left reachable. */
    Function: number
    /** The scopes those functions keep alive. */
    JSLexicalEnvironment: number
} {
    const diff = retained(body)
    return {
        Function: diff.Function ?? 0,
        JSLexicalEnvironment: diff.JSLexicalEnvironment ?? 0,
    }
}
