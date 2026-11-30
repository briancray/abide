// 38.243, 38.244 — THE MIGRATION ONTO `signal` AS AN OPTION: a `job` is handed its work ahead of its
// options and hands that work `{ signal, progress }`, and a `pipe` hands each step `{ signal }` and is
// called with the same.
//
// A SCAN, NOT A PARSE, as `toFetchOptions` is. A run or a step written in place is rewritten, and a
// step bound in its own file; one built anywhere else is a value only the checker can follow.

import { SyntaxKind } from 'typescript/unstable/ast'

import { abideBindings } from './hookCalls.ts'
import type { Note } from './Migration.ts'
import { dropSplice, propertiesOf } from './objectProperties.ts'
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

const TO_JOB =
    'job takes its work first and its options second, and hands that work { signal, progress } as its second argument: job(work, { every }). RULEBOOK 54.19, 54.42.'
const TO_PIPE =
    'a pipe hands each step { signal } as its second argument, and is called with the same: pipe([(input, { signal }) => …]). RULEBOOK 57.13.'

/** 38.243 — `text`, a file at `path`, with each `job`'s `run` moved ahead of its options. */
export function toJobWork(
    text: string,
    path: string,
    note: Note = () => {},
): string {
    return rewriteCode(text, path, {
        word: 'job',
        module: (code) => workMoved(code, note),
    })
}

/** 38.244 — `text`, a file at `path`, with each `pipe`'s signal handed in its options. */
export function toPipeSignal(
    text: string,
    path: string,
    note: Note = () => {},
): string {
    return rewriteCode(text, path, {
        word: 'pipe',
        module: (code) => signalMoved(code, note),
    })
}

/** The local names `code` imports abide's `imported` as. */
function localsOf(code: string, imported: string): Set<string> {
    const names = new Set<string>()
    for (const [local, name] of abideBindings([code]))
        if (name === imported) names.add(local)
    return names
}

/** Whether the token at `at` is one of `names`, read as itself rather than as a member. */
function namesOne(
    tokens: readonly Token[],
    at: number,
    names: { has(name: string): boolean },
): boolean {
    const before = tokens[at - 1]?.kind
    return (
        tokens[at]?.kind === SyntaxKind.Identifier &&
        names.has((tokens[at] as Token).text) &&
        before !== SyntaxKind.DotToken &&
        before !== SyntaxKind.QuestionDotToken
    )
}

/** The `(` of the parameters of the function whose first token is at `at`, or -1 where it is no function with a list. */
function parametersOf(tokens: readonly Token[], at: number): number {
    let open = at
    if (tokens[open]?.text === 'async') open += 1
    if (tokens[open]?.text === 'function') {
        open += 1
        if (tokens[open]?.kind === SyntaxKind.AsteriskToken) open += 1
        if (tokens[open]?.kind === SyntaxKind.Identifier) open += 1
        open = afterTypeArguments(tokens, open)
        return tokens[open]?.kind === SyntaxKind.OpenParenToken ? open : -1
    }
    if (tokens[open]?.kind !== SyntaxKind.OpenParenToken) return -1
    // An arrow: told from a parenthesized expression by the `=>` or the return type after it.
    const after = tokens[closerOf(tokens, open) + 1]?.kind
    return after === SyntaxKind.EqualsGreaterThanToken ||
        after === SyntaxKind.ColonToken
        ? open
        : -1
}

/**
 * The splice reading the second parameter of the list at `open` out of an options object as `member`;
 * `undefined` where there is none or it reads one already, and `null` where it is written some other way.
 */
function secondDestructured(
    code: string,
    tokens: readonly Token[],
    open: number,
    member: string,
    typed: string,
): Splice | undefined | null {
    const commas = argumentCommas(tokens, open)
    const first = commas[0]
    if (first === undefined) return undefined
    const close = closerOf(tokens, open)
    const last = (commas[1] ?? close) - 1
    const name = tokens[first + 1] as Token
    // A trailing comma, or a parameter already read out of an object.
    if (last <= first || name.kind === SyntaxKind.OpenBraceToken)
        return undefined
    if (name.kind !== SyntaxKind.Identifier) return null
    const type =
        last === first + 1
            ? undefined
            : tokens[first + 2]?.kind === SyntaxKind.ColonToken
              ? code.slice(
                    (tokens[first + 3] as Token).start,
                    (tokens[last] as Token).end,
                )
              : null
    if (type === null || (typed !== '' && type !== undefined && type !== typed))
        return null
    const read =
        name.text === member ? `{ ${member} }` : `{ ${member}: ${name.text} }`
    return {
        start: name.start,
        end: (tokens[last] as Token).end,
        text: type === undefined ? read : `${read}: { ${member}: ${type} }`,
    }
}

function workMoved(code: string, note: Note): string {
    const names = localsOf(code, 'job')
    if (names.size === 0) return code
    const edits: Splice[] = []
    const noted: number[] = []
    const tokens = tokenize(code)
    for (let at = 0; at < tokens.length; at += 1) {
        if (!namesOne(tokens, at, names)) continue
        const open = afterTypeArguments(tokens, at + 1)
        if (tokens[open]?.kind !== SyntaxKind.OpenParenToken) continue
        const start = (tokens[at] as Token).start
        const brace = open + 1
        const close = closerOf(tokens, brace)
        if (tokens[brace]?.kind !== SyntaxKind.OpenBraceToken || close === -1) {
            // One argument built elsewhere: its `run` is not here to move.
            const commas = argumentCommas(tokens, open)
            if (
                tokens[brace]?.kind === SyntaxKind.Identifier &&
                (commas.length === 0 ||
                    commas[0] === closerOf(tokens, open) - 1)
            )
                noted.push(start)
            continue
        }
        // An object with an argument after it is no job's options.
        const after = tokens[close + 1]?.kind
        if (
            after !== SyntaxKind.CloseParenToken &&
            tokens[close + 2]?.kind !== SyntaxKind.CloseParenToken
        )
            continue
        const run = propertiesOf(tokens, brace, close).find(
            (property) =>
                property.name === 'run' &&
                (!property.shorthand || property.start === property.end),
        )
        if (run === undefined) {
            noted.push(start)
            continue
        }
        const from = run.shorthand ? run.start : run.start + 2
        let work = code.slice(
            (tokens[from] as Token).start,
            (tokens[run.end] as Token).end,
        )
        const parameters = run.shorthand ? -1 : parametersOf(tokens, from)
        // An expression that is no function literal may read a second argument where it is written.
        if (parameters !== -1) {
            const second = secondDestructured(
                code,
                tokens,
                parameters,
                'progress',
                '',
            )
            if (second === null) noted.push(start)
            else if (second !== undefined) {
                const shift = (tokens[from] as Token).start
                work =
                    work.slice(0, second.start - shift) +
                    second.text +
                    work.slice(second.end - shift)
            }
        }
        edits.push({
            start: (tokens[brace] as Token).start,
            end: (tokens[brace] as Token).start,
            text: `${work}, `,
        })
        edits.push(dropSplice(code, tokens, run))
    }
    return noting(code, edits, noted, TO_JOB, note)
}

function signalMoved(code: string, note: Note): string {
    const names = localsOf(code, 'pipe')
    if (names.size === 0) return code
    const edits: Splice[] = []
    const noted: number[] = []
    const tokens = tokenize(code)
    const pipes = new Set<string>()
    const steps = new Set<string>()
    const destructured = (open: number): void => {
        const second = secondDestructured(
            code,
            tokens,
            open,
            'signal',
            'AbortSignal',
        )
        if (second === null) noted.push((tokens[open] as Token).start)
        else if (second !== undefined) edits.push(second)
    }
    // The steps of the list opened at `open`, a list among them read as one.
    const stepsIn = (open: number): void => {
        const close = closerOf(tokens, open)
        if (close === -1) return
        let from = open + 1
        for (const end of [...argumentCommas(tokens, open), close]) {
            if (end > from) {
                if (tokens[from]?.kind === SyntaxKind.OpenBracketToken)
                    stepsIn(from)
                else if (
                    end === from + 1 &&
                    tokens[from]?.kind === SyntaxKind.Identifier
                )
                    steps.add((tokens[from] as Token).text)
                else {
                    const parameters = parametersOf(tokens, from)
                    if (parameters !== -1) destructured(parameters)
                }
            }
            from = end + 1
        }
    }
    for (let at = 0; at < tokens.length; at += 1) {
        if (!namesOne(tokens, at, names)) continue
        const open = afterTypeArguments(tokens, at + 1)
        if (
            tokens[open]?.kind !== SyntaxKind.OpenParenToken ||
            tokens[open + 1]?.kind !== SyntaxKind.OpenBracketToken
        )
            continue
        stepsIn(open + 1)
        if (
            tokens[at - 1]?.kind === SyntaxKind.EqualsToken &&
            tokens[at - 2]?.kind === SyntaxKind.Identifier
        )
            pipes.add((tokens[at - 2] as Token).text)
    }
    for (let at = 0; at < tokens.length; at += 1) {
        // A step bound in this file: `const step = (…) =>` or `function step(…)`.
        if (namesOne(tokens, at, steps)) {
            const declares =
                tokens[at + 1]?.kind === SyntaxKind.EqualsToken
                    ? parametersOf(tokens, at + 2)
                    : tokens[at - 1]?.text === 'function' ||
                        (tokens[at - 1]?.kind === SyntaxKind.AsteriskToken &&
                            tokens[at - 2]?.text === 'function')
                      ? afterTypeArguments(tokens, at + 1)
                      : -1
            if (
                declares !== -1 &&
                tokens[declares]?.kind === SyntaxKind.OpenParenToken
            ) {
                destructured(declares)
                continue
            }
        }
        // A call of a step, or of a pipe bound here, handed a signal.
        const called = namesOne(tokens, at, pipes)
        if (!called && !namesOne(tokens, at, steps)) continue
        const open = at + 1
        if (
            tokens[open]?.kind !== SyntaxKind.OpenParenToken ||
            tokens[at - 1]?.text === 'function'
        )
            continue
        const commas = argumentCommas(tokens, open)
        const first = commas[0]
        if (first === undefined) continue
        const last = (commas[1] ?? closerOf(tokens, open)) - 1
        const second = tokens[first + 1] as Token
        if (last <= first || second.kind === SyntaxKind.OpenBraceToken) continue
        if (!called) {
            noted.push((tokens[at] as Token).start)
            continue
        }
        const value = code.slice(second.start, (tokens[last] as Token).end)
        edits.push({
            start: second.start,
            end: (tokens[last] as Token).end,
            text: value === 'signal' ? '{ signal }' : `{ signal: ${value} }`,
        })
    }
    return noting(code, edits, noted, TO_PIPE, note)
}

/** `code` with `edits` made, each line `noted` is an offset in left with `message` (38.226). */
function noting(
    code: string,
    edits: Splice[],
    noted: number[],
    message: string,
    note: Note,
): string {
    edits.sort((before, after) => before.start - after.start)
    const out = spliced(code, edits)
    for (const at of new Set(noted))
        note(lineAround(out, splicedOffset(at, edits)), message)
    return out
}
