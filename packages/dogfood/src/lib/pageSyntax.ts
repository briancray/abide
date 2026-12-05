// A PAGE'S SYNTAX AND ITS OPTION TABLES, worked out from REGISTRY's rows: what `Registry` renders above
// a page's Types, and what `optionDocs.test.ts` holds each member's description to — one working,
// so the test reads the tables the page shows rather than a copy of how they are found.

import { slugify } from './inline.ts'
import type { RegistryRow, RegistrySection } from './registryRows.ts'
import { sectionsOf } from './registryRows.ts'
import {
    inSyntax,
    membersOf,
    parametersNamed,
    returnNamed,
} from './shortSignature.ts'

export const SIGNATURE = 'Signature'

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
            shown.push(section)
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
                tables.push({ header: table.header, rows: kept })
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
    for (const section of shown)
        for (const table of section.tables) {
            const options: PageOption[] = []
            const at = table.header.indexOf(SIGNATURE)
            if (at >= 0)
                for (const row of table.rows)
                    for (const { parameter, type } of parametersNamed(
                        row.cells[at] ?? '',
                    )) {
                        const members = membersOf(
                            spelled.get(type) ?? '',
                            (name) => every.get(name),
                        )
                        const key = `${parameter}: ${type}`
                        if (
                            members === undefined ||
                            members.length === 0 ||
                            listed.has(key)
                        )
                            continue
                        listed.add(key)
                        // The signature above says whether it is optional; the heading is its name.
                        const name = parameter.replace(/\?$/, '')
                        options.push({
                            id: slugify(name),
                            title: `\`${name}\``,
                            type,
                            members,
                        })
                    }
            // What the call hands back, where its section spells it: a behavior's parts, a memo's face.
            if (at >= 0)
                for (const row of table.rows) {
                    const type = returnNamed(row.cells[at] ?? '')
                    if (type === undefined) continue
                    const members = membersOf(spelled.get(type) ?? '', (name) =>
                        every.get(name),
                    )
                    const key = `=> ${type}`
                    if (
                        members === undefined ||
                        members.length === 0 ||
                        listed.has(key)
                    )
                        continue
                    listed.add(key)
                    options.push({
                        id: 'returns',
                        title: 'Returns',
                        type,
                        members,
                    })
                }
            optioned.set(table, options)
        }
    return optioned
}
