import type { Node } from 'typescript/unstable/ast'
import type { Checker } from 'typescript/unstable/async'

import type { Finding } from './Diagnostics.ts'
import type { PositionKind, PositionTable } from './PositionTable.ts'
import { type Abide, isReactiveType, unionMembers } from './reactiveTypes.ts'

// 38.217 — A PROMISE WHERE A TEMPLATE WRITES A VALUE. A template expression is never awaited (32.57),
// so a promise there is written as the object it is — a slot reads `[object Promise]` and a
// condition takes its first arm, whatever the promise settles to. A `Reactive` is thenable too
// (1.4) and is read rather than written, so it is no promise here.

const WRITTEN: ReadonlySet<PositionKind> = new Set([
    'slot',
    'attribute',
    'condition',
    'subject',
    'key',
])

/** 38.217 — each template position in `positions` whose type may be a promise that is no `Reactive`. */
export async function promisedPositionsIn(
    checker: Checker,
    sourceFile: Node,
    abide: Abide,
    positions: PositionTable | undefined,
): Promise<Finding[]> {
    if (positions === undefined) return []
    const found: Finding[] = []
    const nodes = positions.nodesIn(sourceFile, WRITTEN).map(({ node }) => node)
    if (nodes.length === 0) return found
    const types = await checker.getTypeAtLocation(nodes)
    for (let at = 0; at < nodes.length; at += 1) {
        const node = nodes[at] as Node
        const type = types[at]
        if (type === undefined) continue
        for (const member of await unionMembers(type)) {
            if ((await checker.getPropertyOfType(member, 'then')) === undefined)
                continue
            if (await isReactiveType(checker, abide, member, false)) continue
            found.push({
                at: node.getStart(),
                message: `abide: \`${node.getText()}\` may be a promise, and a template expression is never awaited, so it is written as the promise rather than what it settles to. Hold it in a \`reactive(() => …)\` and write that. RULEBOOK 38.217.`,
            })
            break
        }
    }
    return found
}
