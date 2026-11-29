import {
    type CallExpression,
    type Node,
    SyntaxKind,
} from 'typescript/unstable/ast'
import {
    isArrowFunction,
    isBinaryExpression,
    isCallExpression,
    isConditionalExpression,
    isFunctionExpression,
    isReturnStatement,
} from 'typescript/unstable/ast/is'
import type { Checker } from 'typescript/unstable/async'

import { FUNCTIONS, TRANSPARENT } from './classifyRead.ts'
import type { Finding } from './Diagnostics.ts'
import type { PositionTable } from './PositionTable.ts'
import { type Abide, unionMembers } from './reactiveTypes.ts'
import {
    awaitsIn,
    calledAsCreated,
    TRACKED,
    trackedKind,
} from './trackingWarnings.ts'

// 38.239 — A MUTATION CALLED WHERE SOMETHING TRACKS IT. An `Rpc`'s call subscribes what tracks it
// (16.108) to a value released whether or not anything reads it (16.7, 6.5), so it runs again and
// sends the mutation again; a member of its face sends one each run. Where it tracks is 14.2's,
// 14.14's and 14.16's: a template expression (an `{#if}` arm's and a `{#for}` row's among them), a
// `reactive` body or a bare `watch` effect, or a function either calls as it runs, ahead of the
// body's first `await` — save a call whose answer a `reactive` body hands back whole, whose read is
// let go (16.107). The verb is the type's: the `method` an `Rpc` and each member of its face carry
// (16.111, 16.117), and a type that cannot say which verb is warned on by nothing.

type Tracker = 'derived' | 'watch' | 'template'

const TRACKERS: Record<Tracker, string> = {
    derived: 'a `reactive` body',
    watch: 'a `watch` effect',
    template: 'a template expression',
}

/**
 * 38.239 — each call in `sourceFile` its type says is sent with a verb other than `GET`, of an `Rpc`
 * or of a member of its face, where something tracks it — a template position only where
 * `positions` is the projection's.
 */
export async function trackedMutationsIn(
    checker: Checker,
    sourceFile: Node,
    abide: Abide,
    positions: PositionTable | undefined,
): Promise<Finding[]> {
    if (abide.methods === undefined) return []
    const tracked: { call: CallExpression; tracker: Tracker }[] = []
    const visit = (node: Node): void => {
        if (isCallExpression(node)) {
            const tracker = trackerOf(node, positions)
            if (tracker !== undefined) tracked.push({ call: node, tracker })
        }
        node.forEachChild((child) => {
            visit(child)
            return undefined
        })
    }
    visit(sourceFile)
    const found: Finding[] = []
    for (const { call, tracker } of tracked) {
        const sent = await sentWith(checker, abide.methods, call.expression)
        if (sent === undefined) continue
        const name = call.expression.getText()
        const verbs = sent.verbs.map((verb) => `\`${verb}\``).join(' or ')
        found.push({
            at: call.getStart(),
            message: sent.own
                ? `abide: \`${name}\` is sent with ${verbs}, and this call is tracked by ${TRACKERS[tracker]}, so each run sends it again — and its value, released once it lands, runs it again. Call it from an event handler, or declare it a \`GET\`. RULEBOOK 38.239.`
                : `abide: \`${name}\` is sent with ${verbs}, and this call is tracked by ${TRACKERS[tracker]}, so each run sends it again. Call it from an event handler. RULEBOOK 38.239.`,
        })
    }
    return found
}

/**
 * The verbs `callee`'s type says it is sent with where every one is other than `GET`, and whether
 * it is an `Rpc` rather than a member of its face — or `undefined` where its type carries no
 * `method` of abide's `rpc` file, or one that may be `GET` or names no verb it can read.
 */
async function sentWith(
    checker: Checker,
    methods: string,
    callee: Node,
): Promise<{ verbs: string[]; own: boolean } | undefined> {
    const type = await checker.getTypeAtLocation(callee)
    if (type === undefined) return undefined
    const method = await checker.getPropertyOfType(type, 'method')
    if (method === undefined || method.valueDeclaration?.path !== methods)
        return undefined
    const sent = await checker.getTypeOfSymbol(method)
    if (sent === undefined) return undefined
    const verbs: string[] = []
    for (const member of await unionMembers(sent)) {
        if (!member.isStringLiteralType() || member.value === 'GET')
            return undefined
        verbs.push(member.value)
    }
    const own = (await checker.getPropertyOfType(type, 'methods')) !== undefined
    return { verbs, own }
}

/**
 * What tracks `call` — a template position, a `reactive` body or a bare `watch` effect — or
 * `undefined` where nothing does.
 */
function trackerOf(
    call: Node,
    positions: PositionTable | undefined,
): Tracker | undefined {
    let child = call
    for (let node = call.parent; node !== undefined; node = node.parent) {
        // 14.2 — the template position the call stands in, wherever the projection put it: an
        // `{#if}` arm and a `{#for}` row are projected inside the `if` and the `for` they are.
        const position = positions?.of(child)
        if (position !== undefined)
            return TRACKED.has(position.kind) && !suspendsAhead(child, call)
                ? 'template'
                : undefined
        if (FUNCTIONS.has(node.kind)) {
            const kind = trackedKind(node)
            if (kind === 'derived' || kind === 'watch') {
                if (suspendsAhead(node, call)) return undefined
                return kind === 'derived' && handedBackWhole(call, node)
                    ? undefined
                    : kind
            }
            // 14.16 — a function the body keeps for later runs where nothing tracks.
            if (!calledAsCreated(node)) return undefined
        }
        child = node
    }
    return undefined
}

/** 14.14 — whether `body` suspends ahead of `call`, past which it has returned to what tracked it. */
function suspendsAhead(body: Node, call: Node): boolean {
    for (const suspends of awaitsIn(body))
        if (suspends <= call.getStart()) return true
    return false
}

/**
 * 16.107 — whether a body that is no `async` function hands back `call`'s answer whole: what its
 * arrow or a `return` of its own answers, through a conditional's branch or a logical operator's
 * right side.
 */
function handedBackWhole(call: Node, body: Node): boolean {
    if (
        (isArrowFunction(body) || isFunctionExpression(body)) &&
        body.modifiers?.some(
            (modifier) => modifier.kind === SyntaxKind.AsyncKeyword,
        )
    )
        return false
    let child = call
    for (let node = call.parent; node !== undefined; node = node.parent) {
        if (node === body) return isArrowFunction(body) && body.body === child
        if (isReturnStatement(node)) {
            let within = node.parent
            while (within !== undefined && !FUNCTIONS.has(within.kind))
                within = within.parent
            return within === body
        }
        if (
            !TRANSPARENT.has(node.kind) &&
            !(isConditionalExpression(node) && node.condition !== child) &&
            !(
                isBinaryExpression(node) &&
                node.right === child &&
                LOGICAL.has(node.operatorToken.kind)
            )
        )
            return false
        child = node
    }
    return false
}

const LOGICAL: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.AmpersandAmpersandToken,
    SyntaxKind.BarBarToken,
    SyntaxKind.QuestionQuestionToken,
])
