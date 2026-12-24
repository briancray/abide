import { SERVER_SPECIFIER } from '#shared/SPECIFIERS.ts'

import type { CheckerAnswer } from './CheckerAnswer.ts'
import { FRAMEWORK_SOURCES } from './FRAMEWORK_SOURCES.ts'
import { hookCalls } from './hookCalls.ts'
import {
    CHECKED_CONFIG,
    CHECKED_CONFIG_OF,
    CHECKED_VALUES,
    CHECKED_WRITE,
    Lowering,
    type Routed,
    type ValueSource,
} from './Lowering.ts'
import type { AbideFile } from './parseAbide.ts'
import { holdsReactive, type Position } from './PositionTable.ts'
import { NO_PROPS, type Origin, type Span } from './projectShadow.ts'
import { CHECKED_SUFFIX } from './ShadowMap.ts'
import {
    abideImports,
    importStatements,
    SOURCE_SUFFIX,
} from './splitImports.ts'

// 38.3 — A `.abide` FILE AS THE PROGRAM IT RUNS AS, for the checker to report on. The projection
// (`projectShadow`) is the file as WRITTEN, which is what the checker answers 31.3 about — and a
// name read by name is a `Reactive` there, so `count + 1` is an error in it that the author never
// made. This is the same text lowered the way the emitters lower it, so what the checker says
// about it is what it would say about the module that runs.
//
// TWO MAPS BACK TO THE SOURCE. `origins` places a run of this text in the projection, and the
// projection's own places that in the `.abide` (`ShadowMap` reads the two in turn).
//
// A `.abide` IMPORT NAMES ITS CHECKED MODULE, so a component a page imports resolves to something
// the checker can read rather than to a file it cannot parse. What a checked module exports as its
// default is a component taking what its `props` call declares, so a tag is held to it (38.40).

/** A `.abide` lowered as the program it runs as, with its runs mapped back to the projection. */
export type CheckedShadow = {
    text: string
    origins: Origin[]
}

/**
 * What `name` holds when it is read: what its `get` hands back; through a props accessor handing back
 * a cell, what that cell's `get` does; and a props accessor answering the value, what calling it does.
 * 31.1 — a name that may hold no `Reactive` is read `n?.get()`, never through here.
 */
function valueType(name: string, source: ValueSource): string {
    if (source === 'cell')
        return `ReturnType<ReturnType<typeof ${name}>['get']>`
    if (source === 'accessor') return `ReturnType<NonNullable<typeof ${name}>>`
    return `ReturnType<NonNullable<typeof ${name}>['get']>`
}

/**
 * What a checked module's default export is declared as. Scaffolding, so a jump to it is a jump to
 * the component's file (`LoweredFile.inspect`).
 */
export const COMPONENT_STAND_IN = '__component'

/** 34.16 — the arguments a component is called with: none where no prop is required of it. */
const COMPONENT_RECORD = '__record'

/**
 * 38.202 — what a `.ts` file importing a `.abide` calls: the component, with each prop as its value
 * or a `Reactive` of it, the write path a `bind:` hands over (32.6). A tag calls the default, which
 * takes the values alone — its own values reach it already read (`__prop`, `__bound`) — so what a
 * tag is held to, hovered and completed by stays the `props` call as written. A union with the plain
 * value keeps every position a read (31.3).
 */
export const DIRECT_CALL = '__directly'

/**
 * The component a checked module exports as its default: called with the record its tag passes
 * (`projectShadow`'s `invocation`), and answering the `Component` a server module's call of it
 * renders (34.16). What its blocks export by name is beside it, and so is `DIRECT_CALL`.
 *
 * `props` is spelled ONCE, between `head` and `tail`, so the one spelling is the one a tag's keys are
 * contextually typed by, and a caller can copy it from the author's call (38.116).
 */
function componentModule(generics?: string): { head: string; tail: string } {
    // 34.13 — generic over what the file's `<script>` declares, so a caller's props infer it, the
    // signature's own parameters shadowing the opaque stand-ins the body was checked against. 34.16 —
    // a component no prop is required of is called with none, as the runtime's bound face takes it.
    const parameters = generics === undefined ? '' : `<${generics}>`
    return {
        head: `
type ${COMPONENT_RECORD}<Props> = {} extends Props ? [record?: Props] : [record: Props]
declare const ${COMPONENT_STAND_IN}: ${parameters}(...record: ${COMPONENT_RECORD}<`,
        tail: `>) => import('${SERVER_SPECIFIER}').Component
export default ${COMPONENT_STAND_IN}
type __bindable<Props> = { [Key in keyof Props]: [Props[Key]] extends [never] ? never : Props[Key] | import(${JSON.stringify(FRAMEWORK_SOURCES.reactive)}).Reactive<Props[Key], Props[Key], any, any> }
type __directCall<Call> = Call extends (...record: infer Record) => infer Answer ? (...record: { [Index in keyof Record]: __bindable<Record[Index]> }) => Answer : never
export declare const ${DIRECT_CALL}: __directCall<typeof ${COMPONENT_STAND_IN}>
`,
    }
}

const STAND_IN = componentModule()

/**
 * 38.346 — the same component for a checker that is not abide's, which takes one default where
 * abide's own reads two: each prop as its value or a `Reactive` of it, for a tag and a direct call
 * alike. Exported under `name`, which is what an editor shows on the name that imports it.
 */
function mappedComponentModule(
    name: string,
    generics: string | undefined,
): { head: string; tail: string } {
    const parameters = generics === undefined ? '' : `<${generics}>`
    return {
        head: `
type __bindable<Props> = { [Key in keyof Props]: [Props[Key]] extends [never] ? never : Props[Key] | import(${JSON.stringify(FRAMEWORK_SOURCES.reactive)}).Reactive<Props[Key], Props[Key], any, any> }
type ${COMPONENT_RECORD}<Props> = {} extends Props ? [record?: __bindable<Props>] : [record: __bindable<Props>]
declare const ${name}: ${parameters}(...record: ${COMPONENT_RECORD}<`,
        tail: `>) => import('${SERVER_SPECIFIER}').Component
export default ${name}
`,
    }
}

/** A component nothing has lowered takes anything, which is no finding rather than a wrong one. */
export const COMPONENT_MODULE = `${STAND_IN.head}any${STAND_IN.tail}`

/** The file lowered the way the emitters lower it, for the checker to report on. */
export function checkedShadow(
    file: AbideFile,
    answer: CheckerAnswer,
    /** 23.9 — a page's or a layout's route, which its `route.params` is typed by. */
    routed?: Routed,
    /**
     * 38.346 — for TypeScript's own checker, which reads the module through abide's content mapper:
     * the name its component is exported under. `undefined` for abide's.
     */
    mappedAs?: string,
): CheckedShadow {
    const lowering = new Lowering(file, answer, true, undefined, routed)
    const projection = lowering.projection
    // Every span the emitters lower, ascending: the blocks, then the positions as they were written.
    const units: readonly (Span | Position)[] = [
        projection.modules,
        projection.servers,
        projection.scripts,
        ...projection.positions.all,
    ]

    const source = projection.text
    const origins: Origin[] = []
    let text = ''
    let at = 0
    // Where the script blocks end in THIS text, which lowering has moved from where they end in
    // the projection.
    let scriptsEnd = 0
    // Where each unit starts in THIS text, for the record of a setup that starts there.
    const unitsAt: { at: number; start: number }[] = []
    for (const span of units) {
        if (span.start < at) continue
        origins.push({ at: text.length, source: at, length: span.start - at })
        text += source.slice(at, span.start)
        unitsAt.push({ at: text.length, start: span.start })
        // Whether it holds the `Reactive` rather than reading it. 32.34 — a tag choosing by a value is
        // checked as the call on what it reads.
        const holds = 'kind' in span && holdsReactive(span)
        text += lowering.lower(span, holds, origins, text.length)
        at = span.end
        if (span === projection.scripts) scriptsEnd = text.length
    }
    origins.push({ at: text.length, source: at, length: source.length - at })
    text += source.slice(at)
    ;({ text, scriptsEnd } = declareLocalRecords(
        lowering,
        text,
        origins,
        unitsAt,
        scriptsEnd,
    ))
    // 33.4 — WHAT THE CHILD DECLARES IS WHAT A CALLER IS HELD TO: the type `props<X>()` hands back,
    // read off the call as the author wrote it. 33.3 — `props()` with no argument hands back the
    // untyped record, and takes anything. 38.116 — AND THE COPY IS PLACED where it was copied from,
    // so a rename of a prop asked at a tag's key reaches the declaration it is a copy of.
    const module =
        mappedAs === undefined
            ? componentModule(file.generics)
            : mappedComponentModule(mappedAs, file.generics)
    // What follows is the lowering's own, and one run so that nothing in it is placed in the author's.
    const declaredFrom = text.length
    text += module.head
    const read = lowering.ownPropsRead()
    if (read === undefined) text += NO_PROPS
    else {
        text += 'ReturnType<typeof '
        const called = source.slice(read.from, read.to).replace(/\(\s*\)$/, '')
        origins.push({
            at: text.length,
            source: read.from,
            length: called.length,
        })
        text += `${called}>`
    }
    text += module.tail
    // What each name read by name holds when it is read: what calling it hands back, and through a
    // props accessor, what calling what that hands back does.
    let values = ''
    for (const [name, source] of lowering.values)
        values += `    ${name}: ${valueType(name, source)}\n`
    text += `declare const ${CHECKED_VALUES}: {\n${values}}\n`
    text += `declare function ${CHECKED_WRITE}<Cell extends { get(): unknown; set(value: never): unknown }, Value>(cell: Cell, value: Value): Value extends ReturnType<Cell['get']> ? Value : ReturnType<Cell['get']>\n`
    text += configDeclarations(lowering, mappedAs !== undefined)
    if (mappedAs === undefined)
        return inserted(text, origins, checkedImports(text, scriptsEnd))
    // A finding in the copy of the props type is the one its original already has.
    const written = origins.filter((origin) => origin.at < declaredFrom)
    return inserted(text, written, mappedImports(text, scriptsEnd))
}

/**
 * 38.138 — EACH SETUP'S RECORD, AHEAD OF THE SETUP, so a statement of it reads its own names
 * through the record — spliced in once every unit is lowered, because a read through it may stand in
 * any unit after it, and only the names something read through it are declared. A record declared
 * for a body whose names are only handed on as their `Reactive` is a local nothing reads, which a
 * project with `noUnusedLocals` reports. `origins` are moved past each insertion in place.
 */
function declareLocalRecords(
    lowering: Lowering,
    text: string,
    origins: Origin[],
    unitsAt: readonly { at: number; start: number }[],
    scriptsEnd: number,
): { text: string; scriptsEnd: number } {
    const inserted: { at: number; length: number }[] = []
    let out = ''
    let from = 0
    for (const { at, start } of unitsAt) {
        const local = lowering.localValues.get(start)
        if (local === undefined) continue
        let record = `const ${CHECKED_VALUES}${start}: {\n`
        for (const [name, source] of local)
            record += `    ${name}: ${valueType(name, source)}\n`
        record += '} = null!\n'
        out += text.slice(from, at) + record
        from = at
        inserted.push({ at, length: record.length })
    }
    if (inserted.length === 0) return { text, scriptsEnd }
    out += text.slice(from)
    // A run starting where a record goes is the unit it stands ahead of, and moves with it.
    const shift = (position: number, atEnd: boolean): number => {
        let by = 0
        for (const { at, length } of inserted)
            if (atEnd ? at < position : at <= position) by += length
        return position + by
    }
    for (const origin of origins) origin.at = shift(origin.at, false)
    return { text: out, scriptsEnd: shift(scriptsEnd, true) }
}

/**
 * 27.13 — WHAT EACH `onConfig` DEFAULTS IS DECLARED INTO `Config`, so `config.get().RETRIES` is the
 * `number` its defaults return rather than the index's `unknown`. Each call is bound by the lowering
 * (`CHECKED_CONFIG`) and typed by `CHECKED_CONFIG_OF` as what its defaults return; an interface can
 * only extend a name, so each is aliased, and a union is narrowed to the keys every member has.
 * Nothing where the file files none.
 */
function configDeclarations(lowering: Lowering, mapped: boolean): string {
    const bound: string[] = []
    for (const read of lowering.answer.reads)
        if (read.shape === 'config')
            bound.push(`${CHECKED_CONFIG}${read.start}`)
    // 27.14 — `Config` is declared to every other checker by what `abide check` wrote, and declared
    // twice a field whose type has moved is a conflict nobody wrote.
    if (mapped)
        return bound.length === 0
            ? ''
            : `${CONFIG_OF}export { ${bound.join(', ')} }\n`
    return configInterface(bound)
}

const CONFIG_OF = `declare function ${CHECKED_CONFIG_OF}<Options>(on: (defaults: never, options?: Options) => () => void): <Defaults>(defaults: ((env: import('${SERVER_SPECIFIER}').Env) => Defaults) | null, options?: Options) => [Defaults] extends [object] ? Pick<Defaults, keyof Defaults> : {}
`

/** `Config` extended by what each of `bound` holds — the binding of one `onConfig` call each. */
function configInterface(bound: readonly string[]): string {
    if (bound.length === 0) return ''
    let aliases = ''
    let names = ''
    for (const name of bound) {
        aliases += `type ${name}Type = typeof ${name}\n`
        names += names === '' ? `${name}Type` : `, ${name}Type`
    }
    return `${CONFIG_OF}${aliases}declare module '${SERVER_SPECIFIER}' {
    interface Config extends ${names} {}
}
`
}

/**
 * 27.13 FOR AN RPC FILE, the one module that is no `.abide` and may call a hook (37.13): its
 * text with each `onConfig(…)` standing as a statement at its top level bound as the lowering binds
 * a server block's, and `Config` extended by each, or `undefined` where it files none.
 *
 * A MODULE OF ITS OWN BESIDE THE FILE, which the checker reads and nothing reports on: the file's own
 * text is the one its diagnostics are placed in, and binding a call shifts every column after it.
 */
export function moduleConfigShadow(text: string): string | undefined {
    const bound: string[] = []
    let out = ''
    let from = 0
    for (const call of hookCalls(text)) {
        if (call.hook !== 'onConfig' || !call.topLevel) continue
        const name = `${CHECKED_CONFIG}${bound.length}`
        bound.push(name)
        out += `${text.slice(from, call.at)}const ${name} = ${CHECKED_CONFIG_OF}(${text.slice(call.at, call.end)})`
        from = call.end
    }
    if (bound.length === 0) return undefined
    return `${out}${text.slice(from)}\n${configInterface(bound)}`
}

/** A specifier resolved through a package's `exports`: neither relative, absolute, nor `#`. */
function isPackageSpecifier(specifier: string): boolean {
    return !/^[./#]/.test(specifier)
}

/** What is written into a lowered module at `at`, ahead of what stands there. */
type Insertion = { at: number; text: string }

/**
 * Each `.abide` import in the script blocks pointed at its checked module.
 *
 * `from '…/Card.abide'` becomes `from '…/Card.abide.check.ts'` in the script blocks, which are all
 * that can import — and so does an `import('…/Card.abide')`, the same edge to the build (34.15),
 * read off the same scan (`abideImports`).
 */
function checkedImports(text: string, scriptsEnd: number): Insertion[] {
    const insertions: Insertion[] = []
    for (const found of abideImports(text.slice(0, scriptsEnd)))
        // 34.25 — A PACKAGE'S `.abide` IS LEFT TO ITS `exports`: the checker follows the map to the
        // file and asks for its declaration (`ShadowHost`'s `.d.abide.ts`), where a suffixed
        // specifier names an entry no map that lists its files one by one carries.
        if (!isPackageSpecifier(found.specifier))
            insertions.push({ at: found.closingQuote, text: CHECKED_SUFFIX })
    return insertions
}

/**
 * 38.346 — each import TypeScript resolves only beside `ShadowHost`'s stand-ins, written as what it
 * is and commented out: 34.21's text import and a `.md` imported whole as the string each is, and a
 * stylesheet imported for its effect as nothing. A `.abide` import stands, since TypeScript maps it.
 */
function mappedImports(text: string, scriptsEnd: number): Insertion[] {
    const insertions: Insertion[] = []
    for (const found of importStatements(text.slice(0, scriptsEnd))) {
        const binding = found.bindings[0]
        const isText =
            binding !== undefined &&
            (found.specifier.endsWith(SOURCE_SUFFIX) ||
                found.specifier.endsWith('.md'))
        if (
            !isText &&
            !(binding === undefined && found.specifier.endsWith('.css'))
        )
            continue
        insertions.push(
            {
                at: found.start,
                text: isText
                    ? `declare const ${binding.local}: string;/*`
                    : ';/*',
            },
            { at: found.end, text: '*/' },
        )
    }
    return insertions
}

/**
 * `text` with each of `insertions`, ascending, written into it, and `origins` moved to match: each
 * insertion moves every run after it, and splits the run it lands in.
 */
function inserted(
    text: string,
    origins: Origin[],
    insertions: readonly Insertion[],
): CheckedShadow {
    if (insertions.length === 0) return { text, origins }

    let out = ''
    let from = 0
    for (const insertion of insertions) {
        out += text.slice(from, insertion.at) + insertion.text
        from = insertion.at
    }
    out += text.slice(from)

    const moved: Origin[] = []
    let passed = 0
    let shift = 0
    for (const origin of origins) {
        let { at, source, length } = origin
        // Every insertion strictly inside this run cuts it; the part before goes out at the shift
        // so far, and the rest carries on past the insertion.
        for (; passed < insertions.length; passed += 1) {
            const insertion = insertions[passed] as Insertion
            if (insertion.at >= at + length && insertion.at > at) break
            const cut = insertion.at - at
            if (cut > 0) {
                moved.push({ at: at + shift, source, length: cut })
                at += cut
                source += cut
                length -= cut
            }
            shift += insertion.text.length
        }
        moved.push({ at: at + shift, source, length })
    }
    return { text: out, origins: moved }
}
