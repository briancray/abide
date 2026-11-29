import { SyntaxKind } from 'typescript/unstable/ast'

import { type AbideFile, scriptBodies } from './parseAbide.ts'
import { importStatements } from './splitImports.ts'
import type { Body, InlineComponent, TemplateNode } from './TemplateNode.ts'
import { isBlank, isIndented, NEWLINE_RUN, tokenize } from './tokenize.ts'

// 38.127 — WHAT `abide format` MAY CHANGE, and nothing else: the whitespace a browser collapses, a
// run's indentation where 33.17 and 33.18 read only its kind, and the code `bun fmt` printed, read as
// its tokens — save a script block's import statements, read as the modules and bindings they name,
// since `sortImports` moves them and merges two from one module into one. Everything else — a tag,
// an attribute's text, a block's shape, a line inside a template literal — is compared as the
// parser read it.

/** Whether `before` and `after` are one template, under what `abide format` may change. 38.127. */
export function sameTemplate(before: AbideFile, after: AbideFile): boolean {
    return shapeOf(before) === shapeOf(after)
}

function shapeOf(file: AbideFile): string {
    const parts: string[] = []
    for (const code of scriptBodies(file)) parts.push(blockShape(code))
    for (const style of file.styles) parts.push(styleShape(style))
    parts.push(file.generics ?? '')
    nodesShape(file.head, parts)
    if (file.document !== undefined) {
        nodesShape([file.document.html], parts)
        nodesShape([file.document.body], parts)
    }
    nodesShape(file.listeners, parts)
    nodesShape(file.template, parts)
    for (const component of file.components) componentShape(component, parts)
    return parts.join('\u0000')
}

function nodesShape(nodes: TemplateNode[], parts: string[]): void {
    for (const node of nodes) {
        if (node.kind === 'text') {
            parts.push(`text ${textShape(node.text)}`)
            continue
        }
        if (node.kind === 'expression') {
            parts.push(`slot ${codeShape(node.source)}`)
            continue
        }
        if (node.kind === 'element') {
            parts.push(`<${node.tag}`)
            for (const attribute of node.attributes)
                parts.push(
                    attribute.expression
                        ? `${attribute.name}={${codeShape(attribute.value)}}`
                        : `${attribute.name}=${attribute.value}`,
                )
            nodesShape(node.children, parts)
            for (const component of node.components)
                componentShape(component, parts)
            for (const component of node.passed)
                componentShape(component, parts)
            parts.push(`</${node.tag}>`)
            continue
        }
        if (node.block === 'for') {
            parts.push(
                `{#for ${codeShape(node.item)},${codeShape(node.index)} of ${codeShape(node.subject)} key ${codeShape(node.key)}`,
            )
            bodyShape(node, parts)
        } else {
            parts.push(
                node.block === 'try'
                    ? `{#try ${node.error}`
                    : `{#${node.block}`,
            )
            for (const branch of node.branches) {
                parts.push(`{:${codeShape(branch.subject)}`)
                bodyShape(branch, parts)
            }
        }
        parts.push('{/}')
    }
}

function bodyShape(body: Body, parts: string[]): void {
    parts.push(
        body.setup === null ? '' : blockShape(body.setup.text),
        body.style === null ? '' : styleShape(body.style),
    )
    nodesShape(body.children, parts)
    for (const component of body.components) componentShape(component, parts)
}

function componentShape(component: InlineComponent, parts: string[]): void {
    parts.push(
        `{#component ${component.name}(${component.pattern}: ${component.type})`,
    )
    bodyShape(component, parts)
    parts.push('{/component}')
}

/**
 * A text node as the browser renders it: within text, every whitespace run holding a newline is one
 * space however it is indented. A node that is whitespace alone keeps its KIND — a newline alone, or
 * one carrying indentation — since 33.17 and 33.18 drop the two apart.
 */
function textShape(text: string): string {
    if (isBlank(text)) return isIndented(text) ? '\n ' : '\n'
    return text.replace(NEWLINE_RUN, '\n')
}

/** Code as its tokens, in order. */
function codeShape(code: string): string {
    return tokensOf(code).join(' ')
}

/**
 * A script block's code: its import statements as the SET of modules they load and bindings they
 * make, and the rest as its tokens, in order. `bun fmt`'s `sortImports` reorders the statements and
 * merges two from one module, which changes neither set. A statement whose clause names no binding
 * it reads is kept among the tokens, so one this cannot read is still compared as written.
 */
function blockShape(code: string): string {
    const imported = new Set<string>()
    let rest = ''
    let at = 0
    for (const statement of importStatements(code)) {
        const clause = code.slice(statement.start, statement.end)
        if (statement.bindings.length === 0 && !/^import\s*['"]/.test(clause))
            continue
        const module = `${statement.specifier} ${codeShape(statement.attributes)}`
        imported.add(module)
        for (const binding of statement.bindings)
            imported.add(
                `${module} ${binding.typeOnly ? 'type ' : ''}${binding.imported} as ${binding.local}`,
            )
        rest += `${code.slice(at, statement.start)};`
        at = statement.end
    }
    return `${[...imported].sort().join('\n')}\n${codeShape(rest + code.slice(at))}`
}

/**
 * Code's tokens, with what a printer adds or drops at will taken out: the separators `;` and `,`,
 * the parentheses, a union's or an intersection's LEADING `|` or `&` (one standing where an operand
 * is due, which `bun fmt` writes when it breaks the type over lines), and how a string or a number
 * is spelled. A template literal's text is a token, so a line moved inside one is a different token.
 */
function tokensOf(code: string): string[] {
    const tokens: string[] = []
    let previous: SyntaxKind | undefined
    for (const token of tokenize(code)) {
        const before = previous
        previous = token.kind
        switch (token.kind) {
            case SyntaxKind.SemicolonToken:
            case SyntaxKind.CommaToken:
            case SyntaxKind.OpenParenToken:
            case SyntaxKind.CloseParenToken:
                continue
            case SyntaxKind.BarToken:
            case SyntaxKind.AmpersandToken:
                if (before === undefined || LEAD_A_TYPE.has(before)) continue
                tokens.push(token.text)
                continue
            case SyntaxKind.StringLiteral:
                tokens.push(
                    JSON.stringify(
                        token.text.slice(1, -1).replace(/\\(['"])/g, '$1'),
                    ),
                )
                continue
            case SyntaxKind.NumericLiteral:
                tokens.push(String(Number(token.text.replaceAll('_', ''))))
                continue
            default:
                tokens.push(token.text)
        }
    }
    return tokens
}

/** What a type follows, so a `|` or `&` after one leads the type rather than joining two. */
const LEAD_A_TYPE = new Set<SyntaxKind>([
    SyntaxKind.ColonToken,
    SyntaxKind.EqualsToken,
    SyntaxKind.LessThanToken,
    SyntaxKind.CommaToken,
    SyntaxKind.OpenParenToken,
    SyntaxKind.OpenBracketToken,
    SyntaxKind.OpenBraceToken,
    SyntaxKind.BarToken,
    SyntaxKind.AmpersandToken,
    SyntaxKind.QuestionToken,
    SyntaxKind.EqualsGreaterThanToken,
    SyntaxKind.ExtendsKeyword,
    SyntaxKind.AsKeyword,
    SyntaxKind.SatisfiesKeyword,
])

/** A style with its whitespace and its `;`s taken out, which CSS reads none of outside a string. */
function styleShape(style: string): string {
    return style.replace(/[\s;]+/g, '')
}
