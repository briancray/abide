// 52.130 — A FENCE: a name, what draws it, and what an agent is told of it, declared once so the
// prompt, the check and the drawing cannot say different things.
//
// WHAT ITS INPUT IS COMES FROM ITS TYPE, which the build reads and hands the call as `FenceFacts`
// (`modulesWithFences`): a schema written beside the type would be a second copy of it. The facts carry the
// validator too, so a page whose fences are all text ships none (19.13).

import type { JsonValue } from '../JsonValue.ts'
import type { Reactive } from '../reactive/index.ts'
import type { validateJson } from '../validateJson.ts'

/** What the build reads off the type of a fence's `draw`. */
export type FenceFacts = {
    /** Whether `draw` is a component, which a section hands back rather than calls. */
    component: boolean
    /** The input: the fence's text, a record holding it as `source`, or its JSON. */
    input: 'text' | 'source' | 'json'
    /** What the JSON is held to, and what holds it: where `input` is `json`. */
    schema?: JsonValue | undefined
    validate?: typeof validateJson | undefined
}

type WrittenAs<Input> = Input extends string
    ? string
    : [keyof Input] extends ['source']
      ? string
      : {
            [Name in keyof Input]: Exclude<
                Input[Name],
                Reactive<any, any, any, any>
            >
        }

/**
 * 52.131 — what a fence of `Input` is written from: a string where it is drawn from its text, and a
 * record of plain values where it is drawn from JSON — a component's prop may be handed a `Reactive`,
 * and a fence never holds one.
 */
export type FenceInput<Input> = WrittenAs<NonNullable<Input>>

const FENCE = Symbol.for('abide.fence')

type FenceRecord = {
    name: string
    draw: (input: never, info: string) => unknown
    description: string | undefined
    example: unknown
    check: ((input: never) => string | undefined) | undefined
    facts: FenceFacts
}

/** A fence `markdown.fence` made: called with its input, it answers the fence as markdown. */
export type Fence<Input = never> = ((input: Input) => string) & {
    readonly [FENCE]: FenceRecord
}

/** One entry of a `fences` option: a fence, or the name of one the app draws itself. */
export type FenceEntry = Fence | string

/** What `draw` answers: markdown, markup `raw` branded, or — a component — what it renders. */
type Drawn = string | object

/** 52.135 — a description comes with an example, which is what an agent copies. */
type Told<Written> =
    | {
          /** What an agent is told of it, in `markdown.prompt`: when to write one, and where its values come from. */
          description: string
          /** An input it is written from, shown to an agent as the fence it makes. */
          example: Written
      }
    | { description?: undefined; example?: Written | undefined }

const TEXT_FACTS: FenceFacts = { component: false, input: 'text' }

/** 52.130 — the fence `name`, drawn by `draw`. */
export function fence<Input>(
    /** The first word of the fence's info. */
    name: string,
    options: {
        /**
         * A component, or a function answering markdown — another fence's among it — or markup as `raw`.
         * Its input's type is how the fence is read: text for a `string`, checked JSON for a record.
         * A function is handed the rest of the fence's info too.
         */
        draw: (input: Input, info: string) => Drawn
        /** What is wrong with an input its type allows, in words, or `undefined`. */
        check?: ((input: FenceInput<Input>) => string | undefined) | undefined
    } & Told<FenceInput<Input>>,
): Fence<FenceInput<Input>>
export function fence(
    name: string,
    options: Partial<FenceRecord> & Pick<FenceRecord, 'draw'>,
    // Written by the build at the end of the call, and never by an author.
    facts?: FenceFacts,
): Fence {
    // 52.134 — the build refuses such a fence in a file it compiles; a test or a script declaring one is
    // told here, where it would otherwise draw from the JSON's text.
    if (
        facts === undefined &&
        options.example !== undefined &&
        typeof options.example !== 'string'
    )
        throw new Error(
            `abide: the \`${name}\` fence takes a record, whose fields abide reads off its type as it builds a module. Declare it in a .ts file under a lib directory. RULEBOOK 52.134.`,
        )
    const record: FenceRecord = {
        name,
        draw: options.draw,
        description: options.description,
        example: options.example,
        check: options.check,
        facts: facts ?? TEXT_FACTS,
    }
    return Object.assign((input: unknown) => written(name, input), {
        [FENCE]: record,
    }) as Fence
}

/** 52.131 — `input` as the fence `name`: its text, or its JSON, inside marks longer than any it holds. */
function written(name: string, input: unknown): string {
    const text = typeof input === 'string' ? input : JSON.stringify(input)
    let marks = '```'
    for (const [run] of text.matchAll(/`+/g))
        if (run.length >= marks.length) marks = '`'.repeat(run.length + 1)
    return `${marks}${name}\n${text}\n${marks}`
}

/** The fence `entry` is, or `undefined` for a name. */
export function fenceRecord(entry: FenceEntry): FenceRecord | undefined {
    return typeof entry === 'string' ? undefined : entry[FENCE]
}

/** The name an entry of `fences` answers to. */
export function fenceName(entry: FenceEntry): string {
    return typeof entry === 'string' ? entry : entry[FENCE].name
}

/** The first of `entries` answering to `name`. */
export function fenceNamed(
    entries: readonly FenceEntry[],
    name: string,
): FenceEntry | undefined {
    for (const entry of entries) if (fenceName(entry) === name) return entry
    return undefined
}

/** 52.132, 52.133 — what a fence holding `source` is drawn from, or what is wrong with it. */
export function readFence(
    { facts, check }: FenceRecord,
    source: string,
): { input: unknown } | { problem: string } {
    let input: unknown = source
    if (facts.input === 'json') {
        try {
            input = JSON.parse(source)
        } catch (thrown) {
            return { problem: `not JSON: ${(thrown as Error).message}` }
        }
        const problem = schemaProblem(facts, input)
        if (problem !== undefined) return { problem }
        input = declaredOf(facts.schema, input)
    }
    const problem = check?.(input as never)
    if (problem !== undefined) return { problem }
    return { input: facts.input === 'source' ? { source } : input }
}

function schemaProblem(
    { schema, validate }: FenceFacts,
    input: unknown,
): string | undefined {
    const issues = validate?.(schema as JsonValue, input) ?? null
    if (issues === null) return undefined
    if (Array.isArray(issues)) return issues.join('; ')
    const said: string[] = []
    for (const [path, problems] of Object.entries(
        issues as Record<string, string | string[]>,
    ))
        said.push(`"${path}" ${[problems].flat().join(', ')}`)
    return said.join('; ')
}

// 52.132 — a member the type does not declare is left out rather than refused, so a component never
// gets one: a model adds a field now and then, and a saved document outlives the field it names.
function declaredOf(schema: JsonValue | undefined, input: unknown): unknown {
    const properties = (
        schema as { properties?: object | undefined } | undefined
    )?.properties
    if (properties === undefined) return input
    const declared: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(input as object))
        if (Object.hasOwn(properties, name)) declared[name] = value
    return declared
}

const HOW =
    'A fenced code block whose language is one of the names below is drawn for the reader in its place. Start its fence on a line of its own, unindented. One with fields listed holds a single JSON object of them and nothing else; any other holds text, as its example does. The reader never sees the block itself, so do not mention it.'

/** 52.135 — what an agent is told of each of `fences` that carries a `description`. */
export function promptOf(fences: readonly FenceEntry[]): string {
    const told: string[] = []
    for (const entry of fences) {
        const record = fenceRecord(entry)
        if (record?.description === undefined) continue
        const { name, description, example, facts } = record
        const fields =
            facts.input === 'json'
                ? `\nFields: ${fieldsText(facts.schema)}`
                : ''
        told.push(`${name}: ${description}${fields}\n${written(name, example)}`)
    }
    return told.length === 0 ? '' : [HOW, ...told].join('\n\n')
}

type Schema = { [keyword: string]: JsonValue }

/** Each member of a record's schema as `name (type)`, or the type of any other. */
function fieldsText(schema: JsonValue | undefined): string {
    const { properties, required = [] } = (schema ?? {}) as {
        properties?: Record<string, Schema> | undefined
        required?: string[] | undefined
    }
    if (properties === undefined) return typeText(schema as Schema)
    const fields: string[] = []
    for (const [name, member] of Object.entries(properties))
        fields.push(
            `${name} (${typeText(member)}${required.includes(name) ? '' : ', optional'})`,
        )
    return fields.join(', ')
}

/** A schema as the TypeScript it came from reads: `"line" | "bar"`, `[string]`, `{label: string}`. */
function typeText(schema: Schema): string {
    if ('const' in schema) return JSON.stringify(schema.const)
    if (Array.isArray(schema.enum)) {
        const values: string[] = []
        for (const value of schema.enum) values.push(JSON.stringify(value))
        return values.join(' | ')
    }
    if (Array.isArray(schema.anyOf)) {
        const members: string[] = []
        for (const member of schema.anyOf)
            members.push(typeText(member as Schema))
        return members.join(' | ')
    }
    if (schema.type === 'array')
        return `[${schema.items === undefined ? 'any' : typeText(schema.items as Schema)}]`
    if (schema.type === 'object') {
        const { properties = {}, required = [] } = schema as {
            properties?: Record<string, Schema> | undefined
            required?: string[] | undefined
        }
        const members: string[] = []
        for (const [name, member] of Object.entries(properties))
            members.push(
                `${name}${required.includes(name) ? '' : '?'}: ${typeText(member)}`,
            )
        return `{${members.join(', ')}}`
    }
    return schema.type === undefined ? 'any' : [schema.type].flat().join(' | ')
}
