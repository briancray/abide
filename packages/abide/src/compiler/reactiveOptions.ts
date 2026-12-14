import type {
    CallExpression,
    Node,
    ObjectLiteralExpression,
} from 'typescript/unstable/ast'
import {
    isArrowFunction,
    isCallExpression,
    isFunctionExpression,
    isIdentifier,
    isObjectLiteralExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
} from 'typescript/unstable/ast/is'

import { METHODS } from '#shared/METHODS.ts'

/**
 * The options object literal a value is built with — `reactive(x, { … })`, or `rpc(f, { … })` over
 * a function written in place (16.6) — or `undefined`.
 *
 * The WRITTEN object is what the build can read without running it (38.62). `undefined` where
 * `call` is neither, or where its options are built elsewhere.
 */
export function reactiveOptions(
    call: Node | undefined,
): ObjectLiteralExpression | undefined {
    if (
        call === undefined ||
        !isCallExpression(call) ||
        !(isReactiveCall(call) || isDeclaredOverBody(call))
    )
        return undefined
    return inlineOptions(call)
}

/** A call's options — its second argument — where it is an object written inline, else `undefined`. */
export function inlineOptions(
    call: Node & { arguments?: readonly Node[] | undefined },
): ObjectLiteralExpression | undefined {
    const options = call.arguments?.[1]
    return options !== undefined && isObjectLiteralExpression(options)
        ? options
        : undefined
}

/** Whether a call is `reactive(…)` or `memo(…)`, by the callee's spelling. */
export function isReactiveCall(call: Node & { expression: Node }): boolean {
    const callee = call.expression
    return (
        isIdentifier(callee) &&
        (callee.text === 'reactive' || callee.text === 'memo')
    )
}

/**
 * Whether a call is `rpc` handed a function written in place, which it builds a value of — `rpc`
 * read by the spelling `isReactiveCall` reads `reactive` by (16.111).
 */
function isDeclaredOverBody(call: CallExpression): boolean {
    // 16.122 — `rpc.POST(…)` as well as `rpc(…)`.
    const callee =
        isPropertyAccessExpression(call.expression) &&
        (METHODS as readonly string[]).includes(call.expression.name.text)
            ? call.expression.expression
            : call.expression
    return (
        isIdentifier(callee) &&
        callee.text === 'rpc' &&
        isWrittenInPlace(call.arguments[0])
    )
}

/** Whether a body is a function written in place, rather than one named. */
export function isWrittenInPlace(body: Node | undefined): boolean {
    return (
        body !== undefined &&
        (isArrowFunction(body) || isFunctionExpression(body))
    )
}

/** The initializer `options` writes for `name`, or `undefined` where it writes none. */
export function optionNamed(
    options: ObjectLiteralExpression,
    name: string,
): Node | undefined {
    for (const property of options.properties)
        if (
            isPropertyAssignment(property) &&
            isIdentifier(property.name) &&
            property.name.text === name
        )
            return property.initializer
    return undefined
}
