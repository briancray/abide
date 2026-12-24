import { SyntaxKind } from 'typescript/ast'

import { PRIVATE_EXPORT } from '#server/PRIVATE_EXPORT.ts'
import { isEventName } from '#shared/isEventName.ts'
import { SERVER_SPECIFIER } from '#shared/SPECIFIERS.ts'

import { isComponentTag, propKeyOf } from './classifyTemplate.ts'
import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'
import { isAbideSpecifier } from './hookCalls.ts'
import { isNamedAlone } from './isNamedAlone.ts'
import type { AbideFile } from './parseAbide.ts'
import {
    type Position,
    type PositionKind,
    PositionTable,
} from './PositionTable.ts'
import {
    attributedImports,
    IMPORT_ATTRIBUTES,
    type ImportBinding,
    type ImportStatement,
    importStatements,
    keptImport,
    newlinesIn,
    SOURCE_SUFFIX,
} from './splitImports.ts'
import type {
    Attribute,
    Body,
    Branch,
    ElementNode,
    InlineComponent,
    Setup,
    TemplateNode,
} from './TemplateNode.ts'
import {
    closerOf,
    endsOperand,
    nesting,
    type Token,
    tokenize,
} from './tokenize.ts'

/** One replacement made in a script's text: `start` to `end` becomes `text`. */
type Splice = { start: number; end: number; text: string }

export type Span = { start: number; end: number }

/**
 * A `.abide` file as one TypeScript program, with where each piece of it came from.
 *
 * Its `<script module>`, its `<script>`, and every expression its template holds, each where the scopes it stands in are. The checker reads this
 * text and answers, per occurrence, which binding a name reaches (31.3) — and the emitters lower
 * the same text, span by span, so an offset means one thing on both sides.
 *
 * 31.10 FALLS OUT OF THE SHAPE. A `{#for}` is a `for … of` binding its item and its index, so the
 * body's slots reach the row's binding and never the page's name of the same spelling. The SUBJECT
 * stands before the loop, because 31.10's shadow does not reach it.
 *
 * EVERY EXPRESSION IS ITS OWN STATEMENT, `;(…)`, so an author's script that ends without a
 * semicolon cannot run into the first slot, and a slot's own right-hand side ends at its `)`.
 */
export type Projection = {
    text: string
    modules: Span
    /** 34.19 — the `<script server>` bodies, module scope like `modules` and the server's alone. */
    servers: Span
    scripts: Span
    /** Every template position, ascending, each with its kind — what the checker's tree is asked. */
    positions: PositionTable
    /**
     * Per holder — an expression node, an attribute, an `{#if}` arm, a `{#for}` block, a setup, an
     * inline component's head — the position of the expression it holds. A `bind:` operand's kind
     * says it holds the `Reactive` rather than reading it (31.3, `Lowering.reference`).
     */
    slots: Map<object, Position>
    /**
     * Per `{#for}` block, the position of its `key` key, which stands inside the loop and sees the row.
     */
    keys: Map<object, Position>
    /** 32.67 — per `{#for}` block, where its row's item binding starts. */
    items: Map<object, number>
    /** 32.111 — where each `{#for}` row's index binding starts, for a block that names one. */
    indexes: Set<number>
    /**
     * 32.34 — per invocation, the position of its tag: a read there is a component chosen by a value.
     */
    tags: Map<object, Position>
    /**
     * 38.3 — every run of the text copied out of the source, ascending, with where it came from.
     * What lies between two is scaffolding the source never held.
     */
    origins: Origin[]
}

/** A run of projected text copied from the source: where it lands, where from, and how long. */
export type Origin = { at: number; source: number; length: number }

/**
 * Each parsed file's projection, made once.
 *
 * ONE PROJECTION PER PARSED FILE. The checker asks of it and both emitters lower it, and a build
 * hands all three the same `AbideFile` — projected per caller it was three walks and three copies
 * of the file's text for one answer.
 */
const PROJECTED = new WeakMap<AbideFile, Projection>()

/** The file's projection, made once per parsed `AbideFile`. */
export function projectShadow(file: AbideFile): Projection {
    let projection = PROJECTED.get(file)
    if (projection === undefined) {
        projection = project(file)
        PROJECTED.set(file, projection)
    }
    return projection
}

/** 34.22 — a binding as two blocks importing the same thing agree on it. */
function bindingKey(
    statement: ImportStatement,
    binding: ImportBinding,
): string {
    return `${statement.specifier}|${statement.attributes}|${binding.imported}|${binding.local}`
}

function project(file: AbideFile): Projection {
    const origins: Origin[] = []
    // 34.13 — scaffolding ahead of every block, so each one and the template are in their scope.
    let text =
        file.generics === undefined ? '' : genericDeclarations(file.generics)
    // What is written next came from `origin` in the `.abide`, where the parser found one.
    const place = (origin: number | undefined, length: number): void => {
        if (origin !== undefined)
            origins.push({ at: text.length, source: origin, length })
    }
    // `source` copied verbatim from `origin`, and the span it lands at — or, where the parser wrote
    // it, the `slots` of it copied and the rest placed at `origin`.
    const copied = (
        source: string,
        origin: number | undefined,
        slots?: readonly Origin[],
    ): Span => {
        const start = text.length
        place(origin, slots === undefined ? source.length : 0)
        for (const slot of slots ?? [])
            origins.push({
                at: start + slot.at,
                source: slot.source,
                length: slot.length,
            })
        text += source
        return { start, end: text.length }
    }

    // Blocks of one kind, joined as the file wrote them, each run placed where it stood.
    const blocks = (
        bodies: string[],
        starts: number[],
        drops: (statement: ImportStatement, binding: ImportBinding) => boolean,
        served = false,
    ): Span => {
        const start = text.length
        for (let at = 0; at < bodies.length; at += 1) {
            if (at > 0) text += '\n'
            script(bodies[at] as string, starts[at], drops, served)
        }
        return { start, end: text.length }
    }
    // 34.21 — a block copied as written, save that a `.abide` imported as text names the module
    // holding its text, and loses the attribute bun would otherwise read that module as text by.
    //
    // 34.22 — and a binding a `<script server>` and the file's `<script module>` or `<script>` both
    // import is written once: the server's module holds the other blocks' imports too, and written
    // twice it was a duplicate binding. `drops` says which copy goes. A blank line per line it
    // spanned keeps the block line for line with the file.
    const script = (
        body: string,
        origin: number | undefined,
        drops: (statement: ImportStatement, binding: ImportBinding) => boolean,
        served = false,
    ): void => {
        const edits: Splice[] = []
        // 16.70 — a server block's export is read as its component's browser receives it.
        if (served)
            for (const edit of servedExports(body).edits) edits.push(edit)
        for (const one of attributedImports(body, 'text'))
            edits.push({
                start: one.literalStart,
                end: one.end,
                text: `'${one.specifier}${SOURCE_SUFFIX}'`,
            })
        // 23.19 — a mount is the build's to read, and no module of the checker's or bun's.
        for (const one of attributedImports(body, 'routes'))
            edits.push({
                start: one.start,
                end: one.end,
                text: `;${'\n'.repeat(newlinesIn(body, one.start, one.end))}`,
            })
        for (const one of importStatements(body)) {
            const kept = keptImport(one, drops)
            if (kept === undefined) continue
            edits.push({
                start: one.start,
                end: one.end,
                text: `${kept === '' ? ';' : kept}${'\n'.repeat(newlinesIn(body, one.start, one.end))}`,
            })
        }
        edits.sort((one, two) => one.start - two.start)
        let from = 0
        for (const edit of edits) {
            if (edit.start < from) continue
            copied(
                body.slice(from, edit.start),
                origin === undefined ? undefined : origin + from,
            )
            place(origin === undefined ? undefined : origin + edit.start, 0)
            text += edit.text
            from = edit.end
        }
        copied(
            body.slice(from),
            origin === undefined ? undefined : origin + from,
        )
    }
    // 34.22 — per binding the blocks both sides run import, whether one of them imports a value;
    // and the bindings the server block imports as values.
    const shared = new Map<string, boolean>()
    for (const body of [...file.modules, ...file.scripts])
        for (const one of importStatements(body))
            for (const binding of one.bindings) {
                const key = bindingKey(one, binding)
                shared.set(key, shared.get(key) === true || !binding.typeOnly)
            }
    const serverValues = new Set<string>()
    for (const body of file.servers)
        for (const one of importStatements(body))
            for (const binding of one.bindings)
                if (!binding.typeOnly)
                    serverValues.add(bindingKey(one, binding))
    // A TYPE-ONLY IMPORT NEVER STANDS FOR A VALUE ONE: erased, it binds nothing at run time, so where
    // the server block imports the value, it is the other block's type-only copy that goes.
    const typeOnlyOfServerValue = (
        statement: ImportStatement,
        binding: ImportBinding,
    ): boolean =>
        binding.typeOnly && serverValues.has(bindingKey(statement, binding))
    const modules = blocks(
        file.modules,
        file.origins.modules,
        typeOnlyOfServerValue,
    )
    text += '\n;\n'
    const servers = blocks(
        file.servers,
        file.origins.servers,
        (statement, binding) => {
            const value = shared.get(bindingKey(statement, binding))
            if (value === undefined || (value === false && !binding.typeOnly))
                return false
            if (value && !binding.typeOnly) refuseTwoFaces(statement, binding)
            return true
        },
        true,
    )
    text += '\n;\n'
    const scripts = blocks(
        file.scripts,
        file.origins.scripts,
        typeOnlyOfServerValue,
    )
    const scriptsText = text.slice(scripts.start, scripts.end)
    text += '\n'
    const positions: Position[] = []
    const slots = new Map<object, Position>()
    const keys = new Map<object, Position>()
    const items = new Map<object, number>()
    const indexes = new Set<number>()
    const tags = new Map<object, Position>()
    let inlineProps = false
    // Spans are written in ascending order, so the table is sorted as it is pushed.
    const position = (span: Span, kind: PositionKind): Position => {
        const found = { start: span.start, end: span.end, kind }
        positions.push(found)
        return found
    }

    // `open` is what the statement starts with: a bare parenthesis, or a call that hands the value
    // the type its position gives it (`openerOf`).
    const expression = (
        source: string,
        origin: number | undefined,
        kind: PositionKind,
        open = '(',
        written?: readonly Origin[],
    ): Position => {
        text += `;${open}`
        const span = position(copied(source, origin, written), kind)
        text += ')\n'
        return span
    }
    // An attribute's own, which the parser may have written.
    const attributeValue = (
        attribute: Attribute,
        kind: PositionKind,
        open?: string,
    ): Position =>
        expression(
            attribute.value,
            file.origins.holders.get(attribute),
            kind,
            open,
            file.origins.slots.get(attribute),
        )

    let subjects = 0
    let spreadsMade = 0

    // 14.8 — A BRANCH-LOCAL `<script>` IS STATEMENTS AT THE HEAD OF ITS BODY, inside the loop or the
    // braces that scope it, so its names are the body's and the checker reads it as the body does.
    const setup = (owned: Setup | null): void => {
        if (owned === null) return
        slots.set(
            owned,
            position(
                copied(owned.text, file.origins.holders.get(owned)),
                'setup',
            ),
        )
        text += '\n'
        refuseTopLevelAwait(owned.text, 'branch-local <script>')
    }

    // 32.17 — A COMPONENT TAG IS A CALL, AND IT IS PROJECTED AS ONE: the name it invokes, handed the
    // record the build hands it (`invocationProps`), so the checker holds each value to the prop the
    // child declares (33.4), reports a name nobody imported, and answers a hover or a jump on the
    // tag with the import's (38.39). Spreads first and explicit keys after, which is the order 33.12
    // resolves them in.
    const invocation = (node: ElementNode): void => {
        // 32.36 — CALLED OPTIONALLY, so a value that may be absent is checked as one that may
        // render nothing; a tag that is always a component reads the same either way.
        //
        // 32.34 — AND THE STATEMENT IS THE PARENTHESES, NOT THE CALL. A call standing as a statement
        // is one the checker asks whether it ASSERTS, which it answers from the callee's type while
        // it is still walking the flow — so a callee whose type is `ReturnType<typeof Shown>`
        // reached back into `Shown`'s own initializer and reported it circular (TS2502).
        text += ';(('
        tags.set(
            node,
            position(copied(node.tag, file.origins.holders.get(node)), 'tag'),
        )
        text += ')?.({\n'
        // 32.6 — a `bind:` hands over the caller's `Reactive` or a `{ get, set }` pair, held to
        // the prop as the value it holds, and marked for `propsReads` as a name the child hands on.
        const prop = (attribute: (typeof node.attributes)[number]): void => {
            const operand = attribute.lowerName.startsWith('bind:')
            text += operand ? `${BOUND}(` : `${PROP}(`
            slots.set(
                attribute,
                position(
                    copied(
                        attribute.value,
                        file.origins.holders.get(attribute),
                        file.origins.slots.get(attribute),
                    ),
                    operand ? 'componentBind' : 'prop',
                ),
            )
            text += '),\n'
        }
        for (const attribute of node.attributes)
            if (attribute.name === '...' && attribute.expression) {
                text += '...'
                prop(attribute)
            }
        // 32.10 — a name `propKeyOf` keys no prop by, and the build refuses it on a component.
        const refused: typeof node.attributes = []
        for (const attribute of node.attributes) {
            if (attribute.name === '...') continue
            const key = propKeyOf(attribute)
            if (key === undefined) {
                if (attribute.expression) refused.push(attribute)
                continue
            }
            // 38.116 — A KEY A NAME CAN SPELL IS COPIED FROM THE ATTRIBUTE'S NAME, so the prop's
            // references reach the tag that passes it. A finding on the key — a value of the wrong
            // type, a prop the child does not declare — is still placed at the value it keys, or a
            // literal's name: the empty run at the key's start, after the name's own, is the one a
            // finding there maps back by.
            const named = file.origins.names.get(attribute)
            const holder = file.origins.holders.get(attribute)
            if (named !== undefined && isNamedAlone(key)) {
                const keyAt = text.length
                copied(key, named + attribute.name.length - key.length)
                if (holder !== undefined)
                    origins.push({ at: keyAt, source: holder, length: 0 })
            } else {
                place(holder, 0)
                text += JSON.stringify(key)
            }
            text += ': '
            if (attribute.expression) prop(attribute)
            else text += `${JSON.stringify(attribute.value)},\n`
        }
        // 32.50, 32.54 — each component passed between the tags is the prop of its name, held to
        // the type the child declares for it and found at the component's own name.
        for (const passed of node.passed) {
            place(passed.at, 0)
            text += `${JSON.stringify(passed.name)}: `
            copied(passed.name, passed.at)
            text += ',\n'
        }
        text += '}))\n'
        // 38.116 — a close tag of its own is a second read of the name, so it is renamed with it.
        // Ended by its `;`: the braces a passed component is scoped in (32.51) can follow, and
        // `(Name)\n{` parses as an arrow function's head.
        const closed = file.origins.closes.get(node)
        if (closed !== undefined) {
            text += ';('
            copied(node.tag, closed)
            text += ');\n'
        }
        for (const attribute of refused)
            slots.set(
                attribute,
                attributeValue(attribute, 'untyped', `${ANY}(`),
            )
    }

    // 32.40, 32.42 — AN INLINE COMPONENT IS A FUNCTION DECLARED WHERE IT IS WRITTEN, so it sees
    // every name in scope there, as the emitted one does, and a tag invoking it is the call on it
    // that `invocation` already writes. It takes the record its pattern types, and binds its pattern
    // with a `props` call of its own.
    const component = (declared: InlineComponent): void => {
        text += 'function '
        copied(declared.name, declared.at)
        text += `(${RECORD}: `
        if (declared.pattern === '') text += NO_PROPS
        else if (declared.type === '') text += 'Record<string, unknown>'
        else copied(declared.type, declared.typeAt)
        text += '): void {\n'
        if (declared.pattern !== '') {
            inlineProps = true
            const start = text.length
            text += 'const '
            copied(declared.pattern, declared.patternAt)
            text += ` = ${INLINE_PROPS}<typeof ${RECORD}>()`
            slots.set(declared, position({ start, end: text.length }, 'head'))
            text += '\n'
        }
        inBody(declared)
        text += '}\n'
    }
    // 32.43 — a body's components stand at its head, so each is in scope throughout it.
    const declare = (components: readonly InlineComponent[]): void => {
        for (const declared of components) component(declared)
    }
    // A body inside braces of its own: its setup (14.8), its components, then its nodes.
    const inBody = (owned: Body): void => {
        setup(owned.setup)
        declare(owned.components)
        walk(owned.children)
    }
    // What an element holds has no braces of its own, and is given some where it declares a
    // component (32.43).
    const body = (
        nodes: TemplateNode[],
        components: readonly InlineComponent[],
    ): void => {
        if (components.length === 0) {
            walk(nodes)
            return
        }
        text += '{\n'
        declare(components)
        walk(nodes)
        text += '}\n'
    }

    const walk = (nodes: TemplateNode[]): void => {
        for (const node of nodes) {
            if (node.kind === 'text') continue
            if (node.kind === 'expression') {
                slots.set(
                    node,
                    expression(
                        node.source,
                        file.origins.holders.get(node),
                        'slot',
                    ),
                )
                continue
            }
            if (node.kind === 'element') {
                // 32.51 — what an invocation is passed is in scope at the call and nowhere after.
                if (node.passed.length > 0) {
                    text += '{\n'
                    declare(node.passed)
                }
                if (isComponentTag(node.tag) && isNamedAlone(node.tag))
                    invocation(node)
                else {
                    // 32.78 — a spread a `bind:value` reads the write of is named, so the bind asks its
                    // type whether it may write the `type` or the `multiple` (`bindOpenerOf`).
                    const parts = spreadsNamed(
                        node,
                        () => `${PART}${(spreadsMade += 1)}`,
                    )
                    for (const attribute of node.attributes) {
                        if (!attribute.expression) continue
                        const named = parts.get(attribute)
                        const [kind, open] = attribute.lowerName.startsWith(
                            'bind:',
                        )
                            ? ([
                                  'elementBind',
                                  bindOpenerOf(
                                      node,
                                      attribute.lowerName,
                                      parts,
                                  ),
                              ] as const)
                            : named !== undefined
                              ? (['attribute', `var ${named} = (`] as const)
                              : openerOf(node.tag, attribute.lowerName)
                        slots.set(
                            attribute,
                            attributeValue(attribute, kind, open),
                        )
                    }
                }
                if (node.passed.length > 0) text += '}\n'
                body(node.children, node.components)
                continue
            }
            // 32.16 — the catch arm binds the failure, and the checker has to see the name. Read once
            // with `void`, as a `catch` binding is never reported unused. An arm that names none binds
            // nothing.
            if (node.block === 'try') {
                const [tried, caught, pending] = node.branches as [
                    Branch,
                    Branch,
                    Branch | undefined,
                ]
                text += '{\n'
                inBody(tried)
                text +=
                    node.error === ''
                        ? '}\n{\n'
                        : `}\n{ const ${node.error}: any = undefined; void ${node.error}\n`
                inBody(caught)
                text += '}\n'
                if (pending !== undefined) {
                    text += '{\n'
                    inBody(pending)
                    text += '}\n'
                }
                continue
            }
            // AN `{#if}` IS PROJECTED AS THE `if` IT IS, so an arm is checked under what its condition
            // established: `{#if contact}{contact.name}` is a `Contact` there, a discriminant
            // narrows its union, and `{:else}` has the rest. Written as a bare `(subject)` statement
            // beside its arms, every arm was checked as if the condition had never been asked.
            //
            // The braces are also what scope an arm's branch-local `<script>` (14.8).
            if (node.block === 'if') {
                let first = true
                for (const branch of node.branches) {
                    if (branch.subject === '') text += ' else {\n'
                    else {
                        text += first ? ';if (' : ' else if ('
                        slots.set(
                            branch,
                            position(
                                copied(
                                    branch.subject,
                                    file.origins.holders.get(branch),
                                ),
                                'condition',
                            ),
                        )
                        text += ') {\n'
                    }
                    first = false
                    inBody(branch)
                    text += '}'
                }
                text += '\n'
                continue
            }
            // THE ROW'S ITEM IS TYPED FROM THE SUBJECT, so a member of it is a member the checker
            // can answer for (`proveStatic`) — bound `any`, `{row.title}` was unprovable in every
            // row of every list. The subject is held in a `const` of its own rather than written
            // into the loop's head, where the item's own binding is already in scope.
            const subject = `${SUBJECT}${subjects}`
            subjects += 1
            text += `;const ${subject} = (`
            slots.set(
                node,
                position(
                    copied(node.subject, file.origins.holders.get(node)),
                    'subject',
                ),
            )
            text += ')\n'
            // 38.39 — the item and the index copied from where they stand, so a hover on either is
            // the binding's. The index is a `number`: `= 0` alone types it the literal `0`.
            const bound = file.origins.bindings.get(node)
            text += 'for (const '
            items.set(node, copied(node.item, bound?.item).start)
            text += ` of ${ROWS_OF}(${subject})) {\n`
            if (node.index !== '') {
                text += 'const '
                indexes.add(copied(node.index, bound?.index).start)
                text += ': number = 0\n'
            }
            // `inBody` but for the key, which stands after the row's setup and before its nodes.
            setup(node.setup)
            declare(node.components)
            if (node.key !== '')
                keys.set(
                    node,
                    expression(node.key, file.origins.keys.get(node), 'key'),
                )
            walk(node.children)
            text += '}\n'
        }
    }
    declare(file.components)
    walk(file.head)
    // 35.17 — the document's attributes are read as any element's are.
    if (file.document !== undefined)
        walk([file.document.html, file.document.body])
    // 39.21 — a `<window>`'s or a `<document>`'s listener is handed that target's own event.
    for (const target of file.listeners)
        for (const attribute of target.attributes)
            slots.set(
                attribute,
                attribute.name === '...'
                    ? attributeValue(
                          attribute,
                          'attribute',
                          `${ON_TARGET_PARTS}(`,
                      )
                    : attributeValue(
                          attribute,
                          'listener',
                          `${ON_TARGET}(${target.lowerTag === 'window' ? WINDOW_EVENTS : DOCUMENT_EVENTS}, ${JSON.stringify(attribute.lowerName.slice(2))}, `,
                      ),
            )
    walk(file.template)
    if (subjects > 0) text += ROWS_OF_DECLARATION
    if (inlineProps) text += INLINE_PROPS_IMPORT
    text += POSITION_DECLARATIONS
    // 34.3 — BOTH BLOCKS. A `<script>` is a function body on both sides, where an `await` at its top
    // does not parse; a `<script module>` is module scope, where it would, and holds the import of
    // every file that reaches it until it settles — the render waiting on it in all but name.
    const modulesText = file.modules.join('\n')
    const serversText = file.servers.join('\n')
    refuseTopLevelAwait(modulesText, '<script module>')
    refuseTopLevelAwait(serversText, '<script server>')
    refuseTopLevelAwait(scriptsText, '<script>')
    // A kind at a time: a token at the end of one kind's text would decide how the next one's first
    // reads.
    refuseExport(modulesText, '<script module>')
    refuseExport(serversText, '<script server>')
    refuseServerRpc(serversText)
    refuseExport(scriptsText, '<script>')
    // 16.70 — each server block export under its private name, and the `rpc` it is read through
    // (`servedExports`), in the app's own spelling of abide, which is what the checker reads the
    // app's `rpc` by.
    text += privateExports(serversText, SERVER_SPECIFIER)
    return {
        text,
        modules,
        servers,
        scripts,
        positions: new PositionTable(positions),
        slots,
        keys,
        items,
        indexes,
        tags,
        origins,
    }
}

/**
 * What an attribute's value is opened with, which types it by the position it stands in.
 *
 * A listener on an element is handed that
 * element's event, so a handler's parameter has the type the browser gives it rather than an
 * implicit `any`; an attribute on a component whose tag is no name a call can spell (`invocation`
 * has the rest) is typed by nothing the shadow can see, and says so with `any` rather than with an
 * error the author did not make. A `bind:` operand is not asked about here: the caller opens it
 * with `bindOpenerOf`.
 */
function openerOf(
    tag: string,
    lowerName: string,
): readonly [PositionKind, string] {
    if (isComponentTag(tag)) return ['untyped', `${ANY}(`]
    if (isEventName(lowerName))
        return ['listener', `${ON}(${JSON.stringify(lowerName.slice(2))}, `]
    return ['attribute', '(']
}

/**
 * What a `bind:` operand on an element is opened with: the bind's `set` held to what the element
 * writes back (32.78), or `BIND` where the element's write is no type the shadow knows.
 *
 * A `type` or a `multiple` written as an expression, or one a spread may write, is read as each it
 * could be, so the `set` is held to the union of their writes.
 */
function bindOpenerOf(
    node: ElementNode,
    lowerName: string,
    parts: ReadonlyMap<Attribute, string>,
): string {
    const kind = writesOf(node, lowerName)
    if (kind === undefined) return `${BIND}(`
    // A `type` or a `multiple` only a spread could write is read off the spread's type: a part that
    // declares none — `hotkeys`' — or declares one of the text types — `combobox`'s `'text'` — leaves
    // the bind a text field's write; one that may be numeric, or any string, every input's.
    if ((kind === 'input' || kind === 'select') && parts.size > 0) {
        // Asked of the spreads' TYPES, which a bind written before them may name: their values are
        // assigned only where they stand.
        let types = ''
        for (const name of parts.values())
            types += `${types === '' ? '' : ' & '}typeof ${name}`
        const named = kind === 'input' ? 'type' : 'multiple'
        return `${BIND_WRITES}(${SPREAD_WRITES}<${types}, ${JSON.stringify(named)}>())(`
    }
    return `${BIND_WRITES}(${JSON.stringify(kind)})(`
}

/**
 * The spreads of an `<input>` or a `<select>` whose `bind:value`'s write turns on a `type` or a
 * `multiple` it does not write itself, each to the name the shadow holds it under; none elsewhere.
 */
function spreadsNamed(
    node: ElementNode,
    nameOne: () => string,
): ReadonlyMap<Attribute, string> {
    const named = new Map<Attribute, string>()
    if (node.lowerTag !== 'input' && node.lowerTag !== 'select') return named
    const written = node.lowerTag === 'input' ? 'type' : 'multiple'
    let binds = false
    for (const attribute of node.attributes) {
        if (attribute.lowerName === written) return named
        if (attribute.lowerName === 'bind:value') binds = true
    }
    if (!binds) return named
    for (const attribute of node.attributes)
        if (attribute.name === '...' && attribute.expression)
            named.set(attribute, nameOne())
    return named
}

/** Which write a `bind:` on an element stands for, as `BIND_WRITES` names its kinds. */
function writesOf(node: ElementNode, lowerName: string): string | undefined {
    if (lowerName === 'bind:checked' || lowerName === 'bind:open')
        return 'boolean'
    if (lowerName === 'bind:files') return 'files'
    if (lowerName !== 'bind:value') return undefined
    if (node.lowerTag === 'textarea') return 'text'
    if (node.lowerTag !== 'input' && node.lowerTag !== 'select')
        return undefined
    const named = node.lowerTag === 'input' ? 'type' : 'multiple'
    let written: Attribute | undefined
    let spread = false
    for (const attribute of node.attributes) {
        if (attribute.lowerName === named) written = attribute
        else if (attribute.name === '...') spread = true
    }
    if (written?.expression || (written === undefined && spread))
        return node.lowerTag === 'input' ? 'input' : 'select'
    if (node.lowerTag === 'select')
        return written === undefined ? 'option' : 'options'
    const type = written?.value.trim().toLowerCase()
    return type === 'number' || type === 'range' ? 'number' : 'text'
}

const PROP = '__prop'
// What an inline component's function names the record it is called with, and abide's `props` as
// its head calls it (32.40) — bound here, since the author imports `props` only where they call it.
const RECORD = '__record'
export const INLINE_PROPS = '__inlineProps'
const INLINE_PROPS_IMPORT = `
import { props as ${INLINE_PROPS} } from ${JSON.stringify(FRAMEWORK_SOURCES.props)}
`
/**
 * The props type of a component with no `props` call.
 *
 * 33.2 — a component with no `props` call takes no prop of its own; 33.16 — `children` is the one
 * key every component takes, and the tag's body passes it rather than an attribute.
 */
export const NO_PROPS = '{ [key: string]: never }'
const ON = '__on'
const ON_TARGET = '__onTarget'
const ON_TARGET_PARTS = '__onTargetParts'
const WINDOW_EVENTS = '__windowEvents'
const DOCUMENT_EVENTS = '__documentEvents'
const ANY = '__any'
/** 31.3 — what a `bind:` operand is wrapped in on an element and on a component. */
const BIND = '__bind'
/** 32.78 — what an element's `bind:` is opened with where the shadow knows what the element writes. */
const BIND_WRITES = '__bindWrites'
/** What a spread on an `<input>` or a `<select>` is held under, and what reads its `type` or `multiple`. */
const PART = '__part'
const SPREAD_WRITES = '__spreadWrites'
const BOUND = '__bound'

/** 33.6 — the type a written prop's cell is checked as, which is the framework's own. */
const REACTIVE = `import(${JSON.stringify(FRAMEWORK_SOURCES.reactive)}).Reactive`

/** 23.9 — the params a page's own route promises, which the framework spells. */
const ROUTE_PARAMS = `import(${JSON.stringify(FRAMEWORK_SOURCES.url)}).RouteParams`

/**
 * Ambient declarations of the helpers the shadow and the checked program call.
 *
 * Names the shadow and `checkedShadow` spell and no author does, declared after everything so no offset above moves, and ambient so nothing is emitted. `export {}` makes
 * every shadow a module: a shadow read as a script puts its names in the global scope, where every
 * other file in the project would find them.
 */
const POSITION_DECLARATIONS = `
type __Listener<Event> = ((event: Event) => unknown) | { handleEvent(event: Event): unknown; capture?: boolean; once?: boolean; passive?: boolean; signal?: AbortSignal } | null | undefined | false
declare function ${ON}<Name extends string>(name: Name, handler: __Listener<Name extends keyof HTMLElementEventMap ? HTMLElementEventMap[Name] : Event>): void
declare function ${ON_TARGET}<Events, Name extends string>(events: Events, name: Name, handler: __Listener<Name extends keyof Events ? Events[Name] : Event>): void
declare function ${ON_TARGET_PARTS}(part: object | null | undefined | false): void
declare const ${WINDOW_EVENTS}: WindowEventMap
declare const ${DOCUMENT_EVENTS}: DocumentEventMap
declare function ${ANY}(value: any): void
declare function ${PROP}<Value>(value: Value): Value
declare function ${BIND}<Value>(value: { get(): Value; set(value: Value): unknown }): void
declare function ${BIND}(value: any): void
type ${BIND_WRITES}Number<Value> = [Extract<Value, number>] extends [never] ? never : number | undefined
type ${BIND_WRITES}Text<Value> = [Extract<Value, number>] extends [never] ? string : [Exclude<Value, number>] extends [never] ? number | undefined : string | number | undefined
type ${BIND_WRITES}Option<Value> = [Extract<Value, string>] extends [never] ? ${BIND_WRITES}Text<Value> : Extract<Value, string> | ${BIND_WRITES}Number<Value>
type ${BIND_WRITES}Options<Value> = Value extends readonly (infer Item)[] ? [Extract<Item, string>] extends [never] ? string[] : Extract<Item, string>[] : string[]
type ${BIND_WRITES}Of<Kind, Value> = Kind extends 'boolean' ? boolean : Kind extends 'files' ? File[] : Kind extends 'number' ? number | undefined : Kind extends 'input' ? string | number | undefined : Kind extends 'option' ? ${BIND_WRITES}Option<Value> : Kind extends 'options' ? ${BIND_WRITES}Options<Value> : Kind extends 'select' ? ${BIND_WRITES}Option<Value> | ${BIND_WRITES}Options<Value> : ${BIND_WRITES}Text<Value>
type ${SPREAD_WRITES}Type<Type> = string extends Type ? 'input' : [Extract<Type, 'number' | 'range'>] extends [never] ? 'text' : [Exclude<Type, 'number' | 'range' | undefined>] extends [never] ? 'number' : 'input'
type ${SPREAD_WRITES}Multiple<Multiple> = [Multiple] extends [false | undefined] ? 'option' : [Multiple] extends [true] ? 'options' : 'select'
declare function ${SPREAD_WRITES}<Part, Named extends 'type' | 'multiple'>(): Named extends keyof Part ? (Named extends 'type' ? ${SPREAD_WRITES}Type<Part[Named]> : ${SPREAD_WRITES}Multiple<Part[Named]>) : (Named extends 'type' ? 'text' : 'option')
declare function ${BIND_WRITES}<Kind extends string>(kind: Kind): <Value>(value: { get(): Value; set: (value: ${BIND_WRITES}Of<Kind, Value>) => unknown }) => void
declare function ${BOUND}<Value>(value: ${REACTIVE}<Value, any, any, any>): Value
declare function ${BOUND}<Value>(value: { get(): Value; set(value: Value): unknown }): Value
declare function __restValues<Accessors>(record: Accessors): { [Key in keyof Accessors]: NonNullable<Accessors[Key]> extends () => infer Value ? Value : never }
declare function __propCell<Value>(read: () => Value): () => ${REACTIVE}<Value>
declare function __heldProp<Value>(read: () => Value): ${REACTIVE}<Value>
declare function __raw(value: unknown): unknown
declare function __writePath<Root>(root: Root, path: readonly PropertyKey[], value: unknown): Root
declare type __RouteParams<Pattern extends string, Kind extends string> = Kind extends 'layout' ? ${ROUTE_PARAMS}<Pattern> & { [name: string]: string | string[] | undefined } : ${ROUTE_PARAMS}<Pattern>
declare function __accessors<Record, Written extends keyof Record = never, Defaulted extends keyof Record = never>(record: Record, written?: readonly Written[], defaulted?: readonly Defaulted[]): { [Key in keyof Record as Key extends Defaulted ? never : Key]-?: Key extends Written ? () => ${REACTIVE}<Record[Key]> : () => Record[Key] } & { [Key in Defaulted]?: Key extends Written ? () => ${REACTIVE}<Exclude<Record[Key], undefined>> : () => Exclude<Record[Key], undefined> }
export {}
`

const AWAIT = 'await'
const EXPORT = 'export'

/** The prefix of the `const` a `{#for}`'s subject is held in, numbered per block. */
const SUBJECT = '__subject'
const ROWS_OF = '__rowsOf'
/**
 * Ambient declaration of the helper that types a row's item from its subject.
 *
 * The item is read off the subject as `listOf` iterates it: what a `Reactive` read by
 * name hands back (31.1 lowers `rows` to `rows.get()`), or the subject itself. THE READ IS THE FIRST
 * OVERLOAD because a `Reactive` is ALSO an `AsyncIterable` of what it produced (2.5, 2.6), and inferred
 * over one union the item came out as the row OR the whole list. Declared AFTER everything, so no
 * offset above it moves, and ambient, so there is nothing to emit. Where inference fails the item
 * is `unknown`, and a member of that is unprovable — the safe side.
 */
const ROWS_OF_DECLARATION = `
declare function ${ROWS_OF}<T>(subject: { get(): Iterable<T> | null | undefined }): T[]
declare function ${ROWS_OF}<T>(subject: Iterable<T> | AsyncIterable<T> | null | undefined): T[]
`

/**
 * Throws where `source` awaits at its top level.
 *
 * 34.3 — A SCRIPT BLOCK MAY NOT AWAIT AT ITS TOP LEVEL. Component setup is a function body on both
 * sides, so nothing in the render is held and every value a page reads is a hole the document is
 * written around (41.4, 32.23). Refused rather than emitted: the module bun then fails to build
 * names neither the page nor the line.
 *
 * DEPTH IS WHAT "TOP LEVEL" MEANS, and it is the whole of what this rule costs. An `await` inside a
 * handler, a `memo` body or any other function in the block is that function's own and is
 * untouched — which is where 31.3's `await` operand still does its work.
 */
function refuseTopLevelAwait(source: string, block: string): void {
    if (!source.includes(AWAIT)) return
    // Brackets alone, not `nesting`: a template's substitution is still the top level here.
    let depth = 0
    for (const token of tokenize(source)) {
        const text = token.text
        if (text === '{' || text === '(' || text === '[') depth += 1
        else if (text === '}' || text === ')' || text === ']') depth -= 1
        else if (depth === 0 && text === AWAIT)
            throw new Error(
                `abide: a ${block} cannot await at its top level — setup is a function body, and nothing holds the render. Await inside a handler or a reactive body, or read the value and let the position fill. RULEBOOK 34.3.`,
            )
    }
}

/**
 * Throws where a script block exports what its block may not.
 *
 * 34.17 — ONLY THE MODULE SCOPE EXPORTS. A `<script>` runs once per instance, so no one instance is
 * there for an importer to read, and a `<script server>` is a module the browser's never carries.
 * 34.33 — a `<script module>`'s named export is the file's, beside the component; 34.34 — the
 * default is the component, so the block cannot claim it; 34.35 — and a re-export names a module
 * whose face (`facedSpecifier`) would be the importer's lane's rather than this file's. Refused
 * rather than emitted, as 34.3's `await` is: the bundler's own error names neither the file nor the
 * fix.
 */
function refuseExport(
    source: string,
    block: '<script>' | '<script module>' | '<script server>',
): void {
    if (!source.includes(EXPORT)) return
    const tokens = tokenize(source)
    let depth = 0
    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index] as Token
        const moved = nesting(token.kind)
        if (moved !== 0) {
            depth += moved
            continue
        }
        if (
            depth !== 0 ||
            token.text !== EXPORT ||
            tokens[index - 1]?.text === '.'
        )
            continue
        // 16.70 — a server block exports a value its component calls over the wire, by name.
        if (block === '<script server>') {
            const refused = refusedServerExport(tokens, index + 1)
            if (refused !== undefined) throw new Error(refused)
            continue
        }
        if (block !== '<script module>')
            throw new Error(
                `abide: a ${block} cannot export — ${block === '<script>' ? 'it runs once per instance, so there is no one instance an importer could read' : 'it is the server’s alone, and the browser’s module never carries it'}. Export from the file’s <script module>; what another file calls over the wire is an rpc file’s \`rpc\` (a <name>.rpc.ts beside the page). RULEBOOK 34.17.`,
            )
        const refused = refusedModuleExport(tokens, index + 1)
        if (refused !== undefined) throw new Error(refused)
    }
}

/**
 * 16.119 — A `<script server>` EXPORTS BARE VALUES (16.70): each one is its component's, at the verbs its value
 * derives, and options — an address, verbs, middleware, a listing — are a server file's `rpc`. So a
 * server block importing abide's `rpc` is refused where it imports it, naming what to do instead.
 */
function refuseServerRpc(source: string): void {
    if (!source.includes('rpc')) return
    for (const statement of importStatements(source)) {
        if (!isAbideSpecifier(statement.specifier)) continue
        for (const binding of statement.bindings)
            if (binding.imported === 'rpc')
                throw new Error(
                    "abide: a <script server> exports bare values — `export const name = value` — and each answers its component at the verbs its value derives. `rpc`, with its options, is an rpc file's: move it to the default export of a <name>.rpc.ts beside the page. RULEBOOK 16.119.",
                )
    }
}

/**
 * 16.70, 34.17 — why the `<script server>` export whose tokens begin at `from` is refused, or
 * `undefined`: a server block exports one declared name at a time — `const`, `let`, `var`,
 * `function` or `async function` — which its component reaches over the wire.
 */
function refusedServerExport(
    tokens: readonly Token[],
    from: number,
): string | undefined {
    let at = from
    if (tokens[at]?.text === 'async') at += 1
    const keyword = tokens[at]?.text
    const declared =
        keyword === 'const' ||
        keyword === 'let' ||
        keyword === 'var' ||
        keyword === 'function'
    const named =
        isBindingName(tokens[at + 1]) ||
        (keyword === 'function' && tokens[at + 1]?.text === '*')
    return declared && named ? undefined : ONE_NAME
}

/** Why the `<script module>` export whose tokens begin at `from` is refused, or `undefined`. */
function refusedModuleExport(
    tokens: readonly Token[],
    from: number,
): string | undefined {
    let at = from
    // `export type { … } from` and `export type * from` are re-exports too.
    if (
        tokens[at]?.text === 'type' &&
        (tokens[at + 1]?.text === '{' || tokens[at + 1]?.text === '*')
    )
        at += 1
    const head = tokens[at]?.text
    if (head === 'default' || head === '=')
        return 'abide: a <script module> cannot export a default — the component is the file’s default export. Export it by name. RULEBOOK 34.34.'
    if (head === '*') return REEXPORT_REFUSAL
    if (head !== '{') return undefined
    const close = closerOf(tokens, at)
    return close !== -1 && tokens[close + 1]?.text === 'from'
        ? REEXPORT_REFUSAL
        : undefined
}

const ONE_NAME =
    'abide: a <script server> exports one declared name at a time — `export const name = …` or `export function name(…)` — which its component calls over the wire. RULEBOOK 34.17, 16.70.'

const REEXPORT_REFUSAL =
    'abide: a <script module> cannot re-export — import the name, then export it. RULEBOOK 34.35.'

/**
 * 16.70 — A SERVER BLOCK'S EXPORT IS ITS COMPONENT'S `rpc`: what the browser binds is `rpc` over the
 * value, so the checker reads the name through one — `export const x = v` as `rpc(v)`, and
 * `export function x(…) {…}` as a `const` holding `rpc(function x(…) {…})`. An annotated `const`
 * keeps its declaration, renamed, and is wrapped below it; an overloaded function's declarations stand in a
 * scope of their own under their own name. No text the author
 * wrote but `export` and a name is rewritten, so every position maps to where the file wrote it. The names it wrapped are the names the
 * build mounts (`privateExports`), so the two cannot disagree on a spelling.
 */
function servedExports(body: string): {
    edits: Splice[]
    names: string[]
} {
    const edits: Splice[] = []
    const names: string[] = []
    if (!body.includes(EXPORT)) return { edits, names }
    const tokens = tokenize(body)
    let depth = 0
    // The signatures of the overloaded function whose implementation is still to come.
    let overloaded: { name: string; exports: Token[] } | undefined
    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index] as Token
        const moved = nesting(token.kind)
        if (moved !== 0) {
            depth += moved
            continue
        }
        if (depth !== 0 || token.text !== EXPORT) continue
        const head = tokens[index + 1]
        if (head === undefined) continue
        if (
            head.text === 'const' ||
            head.text === 'let' ||
            head.text === 'var'
        ) {
            const name = tokens[index + 2]
            const equals = annotationEnd(body, tokens, index + 3)
            if (
                !isBindingName(name) ||
                tokens[equals]?.kind !== SyntaxKind.EqualsToken
            )
                continue
            const first = equals + 1
            const last = statementEnd(body, tokens, first)
            if (last < first) continue
            if (declaratorEnd(tokens, first, last) !== last)
                throw new Error(ONE_NAME)
            names.push(name.text)
            const end = (tokens[last] as Token).end
            // AN ANNOTATION IS THE VALUE'S, so it stays on a binding of the value's own, as it was written,
            // and the name holds the `rpc` over that.
            if (equals > index + 3) {
                edits.push(...unexported(token, name))
                edits.push({ start: end, end, text: wrapping(name.text) })
                continue
            }
            const start = (tokens[first] as Token).start
            edits.push({ start, end: start, text: `${PRIVATE_RPC}(` })
            edits.push({ start: end, end, text: ')' })
            continue
        }
        const keyword = head.text === 'async' ? tokens[index + 2] : head
        if (keyword?.text !== 'function') continue
        let at = tokens.indexOf(keyword) + 1
        if (tokens[at]?.text === '*') at += 1
        const name = tokens[at]
        if (name === undefined || !isBindingName(name)) continue
        const open = bodyOpener(body, tokens, at + 1)
        // An overload's signature: the body is a later declaration's, which answers for each of them.
        // Nothing is written for it until the implementation is found: one still being typed has none.
        if (open === -1) {
            if (overloaded?.name !== name.text)
                overloaded = { name: name.text, exports: [] }
            overloaded.exports.push(token)
            continue
        }
        const close = closerOf(tokens, open)
        if (close === -1) continue
        names.push(name.text)
        if (overloaded?.name === name.text) {
            // IN A SCOPE OF THEIR OWN, under their own name: its body calling itself calls the function, as
            // one with no overload does.
            const [first, ...later] = overloaded.exports as Token[]
            edits.push({
                start: (first as Token).start,
                end: (first as Token).end,
                text: `${EXPORT} const ${name.text} = ${PRIVATE_RPC}((() => {`,
            })
            for (const each of [...later, token])
                edits.push({ start: each.start, end: each.end, text: '' })
            const end = (tokens[close] as Token).end
            edits.push({ start: end, end, text: `; return ${name.text} })())` })
            overloaded = undefined
            continue
        }
        edits.push({
            start: head.start,
            end: head.start,
            text: `const ${name.text} = ${PRIVATE_RPC}(`,
        })
        const end = (tokens[close] as Token).end
        edits.push({ start: end, end, text: ')' })
    }
    return { edits, names }
}

/** Whether a declaration can bind the name `token` is: a word, a contextual keyword (`type`, `of`) among them. */
function isBindingName(token: Token | undefined): token is Token {
    return (
        token !== undefined &&
        (token.kind === SyntaxKind.Identifier ||
            (token.kind > SyntaxKind.LastReservedWord &&
                token.kind <= SyntaxKind.LastKeyword))
    )
}

/** A declaration taken off the exports and named for the value alone: what its `rpc` is made over. */
function unexported(token: Token, name: Token): Splice[] {
    return [
        { start: token.start, end: token.end, text: '' },
        { start: name.start, end: name.end, text: PRIVATE_VALUE + name.text },
    ]
}

function wrapping(name: string): string {
    return `;${EXPORT} const ${name} = ${PRIVATE_RPC}(${PRIVATE_VALUE}${name})`
}

/** Whether the token at `at` opens a line where a type ends above it. */
function endsType(body: string, tokens: readonly Token[], at: number): boolean {
    const previous = tokens[at - 1] as Token
    const { kind, start } = tokens[at] as Token
    return (
        !typeFollows(previous.kind) &&
        !typeFollows(kind) &&
        // A closer is the end of what it closes, not of what that stands in.
        nesting(kind) !== -1 &&
        kind !== SyntaxKind.EqualsToken &&
        kind !== SyntaxKind.DotToken &&
        kind !== SyntaxKind.OpenBraceToken &&
        kind !== SyntaxKind.OpenBracketToken &&
        kind !== SyntaxKind.GreaterThanToken &&
        body.slice(previous.end, start).includes('\n')
    )
}

/**
 * The index of the `=` after a declarator's annotation: `at` itself where it has none, and -1 where the
 * declaration gives it no value.
 */
function annotationEnd(
    body: string,
    tokens: readonly Token[],
    at: number,
): number {
    if (tokens[at]?.kind !== SyntaxKind.ColonToken) return at
    let depth = 0
    for (let index = at; index < tokens.length; index += 1) {
        const { kind } = tokens[index] as Token
        depth += nesting(kind) + angle(kind)
        if (depth < 0) return -1
        if (depth !== 0) continue
        if (kind === SyntaxKind.SemicolonToken) return -1
        if (kind === SyntaxKind.EqualsToken) return index
        if (index > at && endsType(body, tokens, index)) return -1
    }
    return -1
}

/** What a token adds to the depth of the angle brackets a type is written in. */
function angle(kind: SyntaxKind): number {
    if (kind === SyntaxKind.LessThanToken) return 1
    return kind === SyntaxKind.GreaterThanToken ? -1 : 0
}

/** Whether the token at `at` names a function or a class, whose type parameters follow. */
function names(tokens: readonly Token[], at: number): boolean {
    let before = tokens[at - 1]?.text
    if (before === '*') before = tokens[at - 2]?.text
    return before === 'function' || before === 'class'
}

/**
 * The last token of a declarator's value standing from `first` to `last`: up to a `,` at its depth a
 * declarator follows. A comma between type arguments has no `=` or `:` after its name, and one between
 * type PARAMETERS may — a list that opens where an operand is due.
 */
function declaratorEnd(
    tokens: readonly Token[],
    first: number,
    last: number,
): number {
    let depth = 0
    let angles = 0
    for (let at = first; at <= last; at += 1) {
        const { kind } = tokens[at] as Token
        if (angles > 0) {
            angles += angle(kind)
            continue
        }
        const previous = tokens[at - 1] as Token
        if (
            kind === SyntaxKind.LessThanToken &&
            (at === first ||
                previous.text === 'async' ||
                names(tokens, at - 1) ||
                !endsExpression(previous.kind))
        ) {
            angles = 1
            continue
        }
        depth += nesting(kind)
        if (depth !== 0 || kind !== SyntaxKind.CommaToken) continue
        const after = tokens[at + 2]?.kind
        if (
            isBindingName(tokens[at + 1]) &&
            (after === SyntaxKind.EqualsToken ||
                after === SyntaxKind.ColonToken)
        )
            return at - 1
    }
    return last
}

/**
 * The index of the `{` opening a function's body, or -1: past its type parameters, its parameters, and a
 * return type — where a `{` after a token a type still follows is an object type, and any other the body.
 */
function bodyOpener(
    body: string,
    tokens: readonly Token[],
    from: number,
): number {
    let at = from
    let angles = 0
    for (; at < tokens.length; at += 1) {
        const { kind } = tokens[at] as Token
        if (kind === SyntaxKind.LessThanToken) angles += 1
        else if (kind === SyntaxKind.GreaterThanToken) angles -= 1
        else if (kind === SyntaxKind.OpenParenToken && angles === 0) break
        else if (nesting(kind) === 1) {
            at = closerOf(tokens, at)
            if (at === -1) return -1
        }
    }
    at = closerOf(tokens, at)
    if (at === -1) return -1
    for (at += 1; at < tokens.length; at += 1) {
        const { kind } = tokens[at] as Token
        // A signature with no body: an overload's.
        if (kind === SyntaxKind.SemicolonToken || endsType(body, tokens, at))
            return -1
        if (
            kind === SyntaxKind.OpenBraceToken &&
            !typeFollows((tokens[at - 1] as Token).kind)
        )
            return at
        if (nesting(kind) === 1) {
            at = closerOf(tokens, at)
            if (at === -1) return -1
        }
    }
    return -1
}

/** Whether a type is still to come after a token of `kind` inside a return type. */
function typeFollows(kind: SyntaxKind): boolean {
    switch (kind) {
        case SyntaxKind.ColonToken:
        case SyntaxKind.BarToken:
        case SyntaxKind.AmpersandToken:
        case SyntaxKind.EqualsGreaterThanToken:
        case SyntaxKind.LessThanToken:
        case SyntaxKind.CommaToken:
        case SyntaxKind.QuestionToken:
        case SyntaxKind.IsKeyword:
        case SyntaxKind.ExtendsKeyword:
        case SyntaxKind.KeyOfKeyword:
        case SyntaxKind.ReadonlyKeyword:
        case SyntaxKind.TypeOfKeyword:
        case SyntaxKind.NewKeyword:
        case SyntaxKind.AbstractKeyword:
        case SyntaxKind.AssertsKeyword:
        case SyntaxKind.UniqueKeyword:
        case SyntaxKind.InferKeyword:
            return true
        default:
            return false
    }
}

/**
 * The index of the last token of the expression starting at `first`: up to a `;` at its depth, or a
 * line break where automatic semicolon insertion ends it — the token before the break completes an
 * operand and the one after cannot continue one, so `f\n(x)` is a call and `f\nconsole.log(f)` two
 * statements, as JavaScript reads them.
 */
function statementEnd(
    body: string,
    tokens: readonly Token[],
    first: number,
): number {
    let depth = 0
    for (let at = first; at < tokens.length; at += 1) {
        const token = tokens[at] as Token
        const moved = nesting(token.kind)
        if (depth === 0 && at > first) {
            const previous = tokens[at - 1] as Token
            if (
                endsExpression(previous.kind) &&
                !continuesExpression(token.kind) &&
                body.slice(previous.end, token.start).includes('\n')
            )
                return at - 1
        }
        if (moved !== 0) {
            depth += moved
            if (depth < 0) return at - 1
            continue
        }
        if (depth !== 0) continue
        if (token.kind === SyntaxKind.SemicolonToken) return at - 1
    }
    return tokens.length - 1
}

/** Whether an expression can end at a token of `kind` — a closer, a postfix, or an operand. */
function endsExpression(kind: SyntaxKind): boolean {
    switch (kind) {
        case SyntaxKind.CloseParenToken:
        case SyntaxKind.CloseBracketToken:
        case SyntaxKind.CloseBraceToken:
        case SyntaxKind.TemplateTail:
        case SyntaxKind.PlusPlusToken:
        case SyntaxKind.MinusMinusToken:
            return true
        // Contextual keywords a type or a value still follows.
        case SyntaxKind.AsKeyword:
        case SyntaxKind.SatisfiesKeyword:
        case SyntaxKind.KeyOfKeyword:
            return false
        default:
            return endsOperand(kind)
    }
}

/**
 * Whether a token of `kind` opening a line continues the expression above it: a binary operator, a
 * member access, a call, an index or a tagged template. `!`, `++` and `--` there are prefixes, and
 * `as` / `satisfies` take no line break before them, so none of those does.
 */
function continuesExpression(kind: SyntaxKind): boolean {
    switch (kind) {
        case SyntaxKind.OpenParenToken:
        case SyntaxKind.OpenBracketToken:
        case SyntaxKind.DotToken:
        case SyntaxKind.QuestionDotToken:
        case SyntaxKind.CommaToken:
        case SyntaxKind.TemplateHead:
        case SyntaxKind.NoSubstitutionTemplateLiteral:
        case SyntaxKind.InKeyword:
        case SyntaxKind.InstanceOfKeyword:
            return true
        case SyntaxKind.ExclamationToken:
        case SyntaxKind.PlusPlusToken:
        case SyntaxKind.MinusMinusToken:
        case SyntaxKind.AtToken:
        case SyntaxKind.HashToken:
        case SyntaxKind.BacktickToken:
            return false
        default:
            return (
                kind >= SyntaxKind.FirstBinaryOperator &&
                kind <= SyntaxKind.LastBinaryOperator
            )
    }
}

/**
 * 16.70 — each name a server block EXPORTS, given an address under a name no author writes: its
 * binding, which `servedExports` made the `rpc` over its value where it was declared — one spelling
 * for the checker's view and the emitted module — and which the build's handler table reads a
 * private value out of by this name. The import is the `rpc` those declarations call.
 */
export function privateExports(servers: string, specifier: string): string {
    const { names } = servedExports(servers)
    if (names.length === 0) return ''
    // Each binding holds its `rpc` already, wrapped where it was declared (`servedExports`).
    let out = `import { rpc as ${PRIVATE_RPC} } from ${JSON.stringify(specifier)}\n`
    for (const name of names)
        out += `export { ${name} as ${PRIVATE_EXPORT}${name} }\n`
    return out
}

/** What a private value's `rpc` is imported as in a file's server module: a name no author writes. */
const PRIVATE_RPC = '__abide_rpc'
/** What a private value with a declaration of its own is bound as, ahead of its export's name. */
const PRIVATE_VALUE = '__abide_value_'

/**
 * 34.22 — throws where the binding both blocks import is a `.abide`'s default or namespace: the
 * server block's is the function binding its props (34.16) and the other block's is the module it
 * compiles to (32.17), and one name in one module scope cannot hold both.
 */
function refuseTwoFaces(
    statement: ImportStatement,
    binding: ImportBinding,
): void {
    if (
        statement.specifier.endsWith('.abide') &&
        !IMPORT_ATTRIBUTES.text.test(statement.attributes) &&
        (binding.imported === 'default' || binding.imported === '*')
    )
        throw new Error(
            `abide: <script server> imports ${binding.local} from '${statement.specifier}' as another script block of its file does — a server block's .abide is the function binding its props (RULEBOOK 34.16), the other block's is its module (RULEBOOK 32.17), and one name cannot be both. Import it under another name in the <script server>. RULEBOOK 34.22.`,
        )
}

/**
 * 34.13 — each type parameter a component declares, as a type its body cannot see inside.
 *
 * THE BODY IS CHECKED AS A GENERIC FUNCTION'S BODY WOULD BE: for every `T` at once, so a parameter
 * is an OPAQUE type — its constraint, and a brand nothing else carries. The blocks stand at the
 * module's top level rather than in a function a type parameter could be declared on, because
 * an `import` cannot stand inside one.
 */
function genericDeclarations(generics: string): string {
    let declarations = ''
    for (const { name, constraint } of typeParametersOf(generics))
        declarations += `declare const __generic_${name}: unique symbol\ntype ${name} = (${constraint}) & { readonly [__generic_${name}]: true }\n`
    return declarations
}

/** The names and constraints a type parameter list spells, `unknown` where one has none. */
function typeParametersOf(
    generics: string,
): { name: string; constraint: string }[] {
    const found: { name: string; constraint: string }[] = []
    let depth = 0
    let name: string | undefined
    let constraintFrom = -1
    let constraintTo = -1
    const close = (end: number): void => {
        if (name !== undefined)
            found.push({
                name,
                constraint:
                    constraintFrom === -1
                        ? 'unknown'
                        : generics.slice(
                              constraintFrom,
                              constraintTo === -1 ? end : constraintTo,
                          ),
            })
        name = undefined
        constraintFrom = -1
        constraintTo = -1
    }
    for (const token of tokenize(generics)) {
        const kind = token.kind
        if (
            kind === SyntaxKind.LessThanToken ||
            kind === SyntaxKind.OpenParenToken ||
            kind === SyntaxKind.OpenBracketToken ||
            kind === SyntaxKind.OpenBraceToken
        )
            depth += 1
        else if (
            kind === SyntaxKind.GreaterThanToken ||
            kind === SyntaxKind.CloseParenToken ||
            kind === SyntaxKind.CloseBracketToken ||
            kind === SyntaxKind.CloseBraceToken
        )
            depth -= 1
        if (depth !== 0) continue
        if (kind === SyntaxKind.CommaToken) close(token.start)
        else if (name === undefined && kind === SyntaxKind.Identifier)
            name = token.text
        else if (kind === SyntaxKind.ExtendsKeyword && constraintFrom === -1)
            constraintFrom = token.end
        else if (kind === SyntaxKind.EqualsToken && constraintTo === -1)
            constraintTo = token.start
    }
    close(generics.length)
    return found
}
