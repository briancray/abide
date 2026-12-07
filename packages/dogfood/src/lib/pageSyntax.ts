// A PAGE'S SYNTAX AND ITS OPTION TABLES, worked out from REGISTRY's rows: what `Registry` renders above
// a page's Types, and what `optionDocs.test.ts` holds each member's description to — one working,
// so the test reads the tables the page shows rather than a copy of how they are found.

import { slugify } from './inline.ts'
import type { RegistryRow, RegistrySection } from './registryRows.ts'
import { sectionsOf } from './registryRows.ts'
import {
    inSyntax,
    membersOf,
    parametersTyped,
    returnTyped,
} from './shortSignature.ts'

export const SIGNATURE = 'Signature'

// 40.61 — A RUN IS PARTED INTO METHODS AND PROPERTIES only past this many members: under it, a
// heading over each kind is more to read than the table it heads.
const PARTED_FROM = 5

/** Whether `signature` is a function's: a parameter list, after any type parameters. */
function isMethod(signature: string): boolean {
    let at = 0
    const text = signature.replaceAll('`', '').trim()
    if (text.startsWith('<')) {
        let depth = 0
        for (; at < text.length; at += 1) {
            if (text[at] === '<') depth += 1
            else if (text[at] === '>' && text[at - 1] !== '=') depth -= 1
            if (depth === 0) break
        }
        at += 1
    }
    return text.slice(at).trimStart().startsWith('(')
}

/**
 * 40.61 — A TABLE AS A PAGE SHOWS IT: the export first, then the members named for the export itself
 * (static), then those named for a value it makes (instance, a stand-in like `s.` or `handler.`),
 * each run headed where the table holds both, and a run parted into its methods and its properties
 * where it holds both and enough of them.
 */
function inRuns(
    table: { header: string[]; rows: RegistryRow[] },
    registry: string,
): RegistrySection['tables'] {
    const at = table.header.indexOf(SIGNATURE)
    if (table.header[0] !== 'Name' || at < 0) return [table]
    const exported = registry.replaceAll('`', '')
    const own: RegistryRow[] = []
    const statics: RegistryRow[] = []
    const instances: RegistryRow[] = []
    for (const row of table.rows) {
        const prefix = /^`([\w$]+)\.[\w$]+`$/.exec(row.cells[0] ?? '')?.[1]
        if (prefix === undefined) own.push(row)
        else if (prefix === exported) statics.push(row)
        else instances.push(row)
    }
    const both = statics.length > 0 && instances.length > 0
    const runs: RegistrySection['tables'] = []
    if (own.length > 0) runs.push({ header: table.header, rows: own })
    for (const [members, scope] of [
        [statics, 'Static'],
        [instances, 'Instance'],
    ] as const) {
        if (members.length === 0) continue
        const methods = members.filter((row) => isMethod(row.cells[at] ?? ''))
        const properties = members.filter((row) => !methods.includes(row))
        const parted =
            methods.length > 0 &&
            properties.length > 0 &&
            (both || members.length >= PARTED_FROM)
        if (parted) {
            runs.push({
                header: table.header,
                rows: methods,
                label: both ? `${scope} methods` : 'Methods',
            })
            runs.push({
                header: table.header,
                rows: properties,
                label: both ? `${scope} properties` : 'Properties',
            })
        } else
            runs.push({
                header: table.header,
                rows: members,
                label: both
                    ? `${scope} ${methods.length > 0 ? 'methods' : 'properties'}`
                    : undefined,
            })
    }
    // A run with no heading of its own is no part of its own: it stands in the table before it, so a
    // table is split only where a heading says why.
    const merged: RegistrySection['tables'] = []
    for (const run of runs) {
        const last = merged.at(-1)
        if (
            last !== undefined &&
            last.label === undefined &&
            run.label === undefined
        )
            merged[merged.length - 1] = {
                ...last,
                rows: [...last.rows, ...run.rows],
            }
        else merged.push(run)
    }
    return merged
}

/** An object a row's parameter is typed by, or its call returns, spelled out beneath its table (40.33). */
export type PageOption = {
    id: string
    title: string
    type: string
    members: { name: string; type: string }[]
}

const everyType = new WeakMap<readonly RegistryRow[], Map<string, string>>()

// Every type REGISTRY spells, by name, so an intersection naming a row of another section resolves.
function typesSpelled(rows: readonly RegistryRow[]): Map<string, string> {
    let spelled = everyType.get(rows)
    if (spelled !== undefined) return spelled
    spelled = new Map()
    for (const row of rows) {
        const at = row.header.indexOf(SIGNATURE)
        const name = (row.cells[0] ?? '').replaceAll('`', '')
        if (at >= 0 && /^[A-Z]\w*$/.test(name) && !spelled.has(name))
            spelled.set(name, row.cells[at] ?? '')
    }
    everyType.set(rows, spelled)
    return spelled
}

/**
 * The sections a page's Syntax shows: the rows directly under its `##` that 40.32 has the Syntax
 * show — a Syntax left with no row is not rendered, its rows being the page's Types — and every `###`.
 */
export function syntaxSections(
    rows: readonly RegistryRow[],
    registry: string,
): RegistrySection[] {
    const shown: RegistrySection[] = []
    for (const section of sectionsOf(rows, registry)) {
        if (section.heading !== registry) {
            const tables: RegistrySection['tables'] = []
            for (const table of section.tables)
                tables.push(...inRuns(table, registry))
            shown.push({ heading: section.heading, tables })
            continue
        }
        const tables: RegistrySection['tables'] = []
        for (const table of section.tables) {
            const at = table.header.indexOf(SIGNATURE)
            const kept =
                at < 0
                    ? table.rows
                    : table.rows.filter((row) =>
                          inSyntax(
                              row.cells[0] ?? '',
                              row.cells[at] ?? '',
                              registry,
                          ),
                      )
            if (kept.length > 0)
                tables.push(
                    ...inRuns({ header: table.header, rows: kept }, registry),
                )
        }
        if (tables.length > 0) shown.push({ heading: section.heading, tables })
    }
    return shown
}

/**
 * Each shown table's option tables: a parameter typed by an object the section spells, a row per
 * member (40.33), once per parameter and type however many rows declare it.
 */
export function optionsOf(
    rows: readonly RegistryRow[],
    registry: string,
    shown: readonly RegistrySection[],
): Map<object, PageOption[]> {
    const spelled = new Map<string, string>()
    for (const row of rows)
        if (row.section === registry) {
            const at = row.header.indexOf(SIGNATURE)
            if (at >= 0)
                spelled.set(
                    (row.cells[0] ?? '').replaceAll('`', ''),
                    row.cells[at] ?? '',
                )
        }
    const every = typesSpelled(rows)
    const listed = new Set<string>()
    const optioned = new Map<object, PageOption[]>()
    // Each table's entries with the row they hang off, titled once every table is read.
    const found: { option: PageOption; name: string; row: string }[] = []
    // A type named by a row of the section, or an object spelled in place; what its members are.
    const membersFor = (type: string) =>
        type.startsWith('{')
            ? membersOf(`\`${type}\``, (name) => every.get(name))
            : membersOf(spelled.get(type) ?? '', (name) => every.get(name))
    for (const section of shown)
        for (const table of section.tables) {
            const options: PageOption[] = []
            const at = table.header.indexOf(SIGNATURE)
            if (at >= 0)
                for (const row of table.rows) {
                    const cell = row.cells[at] ?? ''
                    const entries: { name: string; type: string }[] = []
                    // The signature above says whether it is optional; the heading is its name.
                    for (const { parameter, type } of parametersTyped(cell))
                        entries.push({
                            name: parameter.replace(/\?$/, ''),
                            type,
                        })
                    // What the call hands back: a behavior's parts, a memo's face.
                    const returned = returnTyped(cell)
                    if (returned !== undefined)
                        entries.push({ name: '', type: returned })
                    for (const entry of entries) {
                        const { name } = entry
                        // A list returned is its item's table, under a heading that says so.
                        const many = name === '' && entry.type.endsWith('[]')
                        const type = many ? entry.type.slice(0, -2) : entry.type
                        // What a call hands back is read from any section, as a reader gets it.
                        const members =
                            name === '' && !type.startsWith('{')
                                ? membersOf(
                                      spelled.get(type) ??
                                          every.get(type) ??
                                          '',
                                      (named) => every.get(named),
                                  )
                                : membersFor(type)
                        if (members === undefined || members.length === 0)
                            continue
                        // An object spelled in place is looked up by its members' names (memberDocsOf).
                        const docsKey = type.startsWith('{')
                            ? `{${members.map((member) => member.name.replace(/\?$/, '')).join(',')}}`
                            : type
                        // A named type is one object however many calls take it; one spelled in
                        // place is its own call's.
                        const key = type.startsWith('{')
                            ? `${row.cells[0]} ${name}: ${docsKey}`
                            : `${name}: ${docsKey}`
                        if (listed.has(key)) continue
                        listed.add(key)
                        const option: PageOption = {
                            id: '',
                            title: '',
                            type: docsKey,
                            members,
                        }
                        options.push(option)
                        found.push({
                            option,
                            name: many ? '[]' : name,
                            row: row.cells[0] ?? '',
                        })
                    }
                }
            optioned.set(table, options)
        }
    // A heading is the parameter's name, Properties for an object a call hands back, or Each item's
    // properties for a list of them; where a page has
    // two of one, each names its call.
    const counted = new Map<string, number>()
    for (const { name } of found)
        counted.set(name, (counted.get(name) ?? 0) + 1)
    for (const { option, name, row } of found) {
        const alone = (counted.get(name) ?? 0) === 1
        const own =
            name === ''
                ? 'Properties'
                : name === '[]'
                  ? "Each item's properties"
                  : `\`${name}\``
        option.title = alone
            ? own
            : name === ''
              ? `${row}'s properties`
              : name === '[]'
                ? `Each item's properties of ${row}`
                : `${row}'s ${own}`
        option.id = slugify(option.title.replaceAll('`', ''))
    }
    return optioned
}

/**
 * A member's type as its table shows it: a part's members without the `readonly` each is declared
 * with, which the page's Types keeps. `readonly Item[]`, a list that cannot be written, stays.
 */
export function shownMemberType(type: string): string {
    return type.replace(/\breadonly\s+(?=['"]?[\w-]+['"]?\??:)/g, '')
}
