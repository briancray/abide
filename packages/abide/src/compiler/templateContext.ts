import { isComponentTag } from './classifyTemplate.ts'
import { IDENTIFIER_PART } from './isNamedAlone.ts'
import { closeTagAt } from './parseAbide.ts'
import { importedNames } from './splitImports.ts'
import { TEMPLATE_BLOCKS } from './TEMPLATE_BLOCKS.ts'
import { slotEnd } from './tokenize.ts'

/**
 * What the markup at a cursor is waiting for: a block keyword after `{#`, `{:` or `{/`, a component
 * tag after `<`, or an attribute inside a component's tag — `typed` being what is written of it so
 * far. `undefined` in a script, a style, an expression, or text, which is the checker's to answer.
 */
export type TemplateContext =
    | { kind: 'block'; typed: string; offered: string[] }
    | { kind: 'tag'; typed: string; offered: string[] }
    | { kind: 'attribute'; tag: string; typed: string; written: string[] }

/**
 * 38.117 — the template completion a cursor at `offset` in a `.abide`'s `text` stands in.
 *
 * READ OFF THE TEXT, NOT A PARSE: a tag or a block being typed is exactly the text the parser
 * refuses, so the markup is scanned from the last script or style before the cursor.
 */
export function templateContext(
    text: string,
    offset: number,
): TemplateContext | undefined {
    const markup = markupStart(text, offset)
    if (markup === -1) return undefined
    let braceAt = -1
    let tagAt = -1
    // A slot ends where the parser ends it (`slotEnd`); one closing at or past the cursor holds it.
    for (let at = markup; at < offset; at += 1) {
        const char = text[at]
        if (char === '{') {
            const end = slotEnd(text, at)
            if (end >= offset) {
                braceAt = at
                break
            }
            at = end
        } else if (tagAt !== -1) {
            if (char === '>') tagAt = -1
            else if (char === '"' || char === "'") {
                // An attribute's value has no escapes: it ends at the next quote.
                const close = text.indexOf(char, at + 1)
                at = close === -1 ? text.length : close
            }
        } else if (char === '<' && /[A-Za-z/]/.test(text[at + 1] ?? '')) {
            tagAt = at
        } else if (char === '<' && at + 1 === offset) tagAt = at
    }
    if (braceAt !== -1) {
        const block = /^\{([#:/])([a-z ]*)$/.exec(text.slice(braceAt, offset))
        if (block === null) return undefined
        return {
            kind: 'block',
            typed: block[2] as string,
            offered: blocksAfter(block[1] as string, text, braceAt),
        }
    }
    if (tagAt === -1) return undefined
    const tag = text.slice(tagAt, offset)
    const name = /^<([A-Za-z][\w$.]*)?$/.exec(tag)
    if (name !== null)
        return {
            kind: 'tag',
            typed: name[1] ?? '',
            offered: componentsIn(text),
        }
    const component = /^<([A-Z][\w$]*)\s/.exec(tag)
    const typing = /\s([\w$-]*)$/.exec(tag)
    if (component === null || typing === null) return undefined
    const written: string[] = []
    // The values written so far, taken out, leave the names.
    const names = tag
        .slice(component[0].length, tag.length - (typing[1] as string).length)
        .replace(/"[^"]*"|'[^']*'|\{[^{}]*\}/g, ' ')
    for (const found of names.matchAll(/[A-Za-z_$][\w$:-]*/g))
        written.push(found[0])
    return {
        kind: 'attribute',
        tag: component[1] as string,
        typed: typing[1] as string,
        written,
    }
}

/** Where the markup holding `offset` starts, or -1 where `offset` is inside a script or a style. */
function markupStart(text: string, offset: number): number {
    let start = 0
    const opened = /<(script|style)\b[^>]*>/gi
    for (;;) {
        const open = opened.exec(text)
        if (open === null || open.index >= offset) return start
        const body = open.index + open[0].length
        const close = closeTagAt(text, open[1] as string, body)
        if (close === null || (offset >= body && offset <= close.start))
            return -1
        start = close.end
        opened.lastIndex = start
    }
}

/**
 * The keywords that may follow `sigil`: every block after `{#`, and after `{:` and `{/` the arms and
 * the close of the innermost block still open before `at` — every one where none is.
 */
function blocksAfter(sigil: string, text: string, at: number): string[] {
    const blocks = Object.keys(TEMPLATE_BLOCKS)
    if (sigil === '#') return blocks
    const open: string[] = []
    const marks = new RegExp(
        `\\{([#/])(${blocks.join('|')})(?!${IDENTIFIER_PART.source})`,
        'gu',
    )
    for (const mark of text.slice(0, at).matchAll(marks)) {
        if (mark[1] === '#') open.push(mark[2] as string)
        else if (open[open.length - 1] === mark[2]) open.pop()
    }
    const innermost = open[open.length - 1]
    if (sigil === '/') return innermost === undefined ? blocks : [innermost]
    if (innermost !== undefined) return [...(TEMPLATE_BLOCKS[innermost] ?? [])]
    const arms: string[] = []
    for (const block of blocks) arms.push(...(TEMPLATE_BLOCKS[block] ?? []))
    return arms
}

/**
 * The components a tag in `text` may name: each TitleCase name its scripts import, and each
 * `{#component}` it declares (32.41).
 */
function componentsIn(text: string): string[] {
    const names = new Set<string>()
    for (const open of text.matchAll(/<script\b[^>]*>/gi)) {
        const body = open.index + open[0].length
        const end = closeTagAt(text, 'script', body)?.start ?? text.length
        for (const { name } of importedNames(text.slice(body, end)))
            if (isComponentTag(name)) names.add(name)
    }
    for (const found of text.matchAll(/\{#component\s+([A-Z][\w$]*)/g))
        names.add(found[1] as string)
    return [...names]
}
