import { type Node, SyntaxKind } from 'typescript/unstable/ast'
import {
    isArrowFunction,
    isBinaryExpression,
    isCallExpression,
    isConditionalExpression,
    isFunctionExpression,
    isIdentifier,
    isPropertyAccessExpression,
    isReturnStatement,
} from 'typescript/unstable/ast/is'
import type { Checker } from 'typescript/unstable/async'

import { aliasedSymbol, calleeNameOf } from './aliasedSymbol.ts'
import { FUNCTIONS, TRANSPARENT } from './classifyRead.ts'
import { sentVerbOf } from './declaredExports.ts'
import type { Finding } from './Diagnostics.ts'
import type { Abide } from './reactiveTypes.ts'
import { awaitsIn, calledAsCreated, trackedKind } from './trackingWarnings.ts'

// 38.238 — A MUTATION CALLED WHERE A BODY TRACKS IT. The call subscribes the body (16.108) to a value
// released whether or not anything reads it (16.7, 6.5), so the body runs again and sends the
// mutation again. Where it tracks is 14.14's and 14.16's: in a `reactive` body or a bare `watch`
// effect, or a function either calls as it runs, ahead of the body's first `await` — save a call
// whose answer a `reactive` body hands back whole, whose read is let go (16.107). The verb is the
// declaring `rpc` call's, read as the build mounts it (16.73): an `Rpc`'s type says `Method` alone.

/** 38.238 — each call in `sourceFile` of an `Rpc` sent with a verb other than `GET` where a body tracks it. */
export async function trackedMutationsIn(
    checker: Checker,
    sourceFile: Node,
    abide: Abide,
): Promise<Finding[]> {
    const tracked: { call: Node; name: Node; body: 'derived' | 'watch' }[] = []
    const visit = (node: Node): void => {
        if (
            isCallExpression(node) &&
            (isIdentifier(node.expression) ||
                isPropertyAccessExpression(node.expression))
        ) {
            const body = trackingBodyOf(node)
            if (body !== undefined)
                tracked.push({ call: node, name: calleeNameOf(node), body })
        }
        node.forEachChild((child) => {
            visit(child)
            return undefined
        })
    }
    visit(sourceFile)
    const found: Finding[] = []
    for (const { call, name, body } of tracked) {
        const symbol = await checker.getSymbolAtLocation(name)
        if (symbol === undefined) continue
        const verb = await sentVerbOf(
            checker,
            await aliasedSymbol(checker, symbol),
            abide,
        )
        if (verb === undefined || verb === 'GET') continue
        const where =
            body === 'derived' ? 'a `reactive` body' : 'a `watch` effect'
        found.push({
            at: call.getStart(),
            message: `abide: \`${name.getText()}\` is sent with \`${verb}\`, and this call is tracked by ${where}, so each run sends it again — and its value, released once it lands, runs the body again. Call it from an event handler, or declare it a \`GET\`. RULEBOOK 38.238.`,
        })
    }
    return found
}

/** The kind of body tracking `call` — a `reactive` body or a bare `watch` effect — or `undefined`. */
function trackingBodyOf(call: Node): 'derived' | 'watch' | undefined {
    for (let node = call.parent; node !== undefined; node = node.parent) {
        if (!FUNCTIONS.has(node.kind)) continue
        const kind = trackedKind(node)
        if (kind === 'derived' || kind === 'watch') {
            // 14.14 — past its first `await`, the body has returned to whatever tracked it.
            for (const suspends of awaitsIn(node))
                if (suspends <= call.getStart()) return undefined
            return kind === 'derived' && handedBackWhole(call, node)
                ? undefined
                : kind
        }
        // 14.16 — a function the body keeps for later runs where nothing tracks.
        if (!calledAsCreated(node)) return undefined
    }
    return undefined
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
