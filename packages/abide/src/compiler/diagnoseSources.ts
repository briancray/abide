import { buildDirectory } from '#server/buildDirectory.ts'
import { platformOf } from '#server/placement.ts'
import { isBuild } from '#shared/BUILDS.ts'

import type { AppLayout, PlacedSource } from './appLayout.ts'
import { checkedShadow, moduleConfigShadow } from './checkedShadow.ts'
import {
    CONFIG_DECLARATION,
    CONFIG_PROBE,
    configDeclaration,
    configFields,
    configProbe,
} from './configDeclaration.ts'
import { byPlace, type Diagnosis, diagnosisAt } from './Diagnostics.ts'
import { lineOf } from './lineOf.ts'
import { LoweredFile } from './LoweredFile.ts'
import { CHECKED_RECORD } from './Lowering.ts'
import { projectShadow } from './projectShadow.ts'
import type { ReadSource } from './readSources.ts'
import { routesDeclaration } from './routesDeclaration.ts'
import type { ShadowEdit, ShadowHost } from './ShadowHost.ts'
import { ShadowMap } from './ShadowMap.ts'

/** One source a diagnosis lowers: read, placed where it is a page or a layout, and maybe quiet. */
export type DiagnosedSource = Omit<ReadSource, 'quiet'> &
    Partial<Pick<PlacedSource, 'kind' | 'route'>> & {
        quiet?: boolean | undefined
    }

/**
 * The checker's diagnostics for each `.abide` source and the app's `.ts` roots, and each source's
 * lowering.
 *
 * 38.3 — WHAT THE CHECKER SAYS ABOUT EACH FILE AS IT RUNS, placed on the `.abide` line. Each
 * source is checked as its lowered program (`checkedShadow`), which is registered for the life
 * of the host beside its shadow for the reason a shadow is; and every `.ts` root of the
 * project in the app's package is checked as it stands (38.203), where `scripts` asks for them — an editor
 * asking about one page does not want the whole app. `sources` carry their text, which is what
 * a position is a line of. A `quiet` source is lowered and not reported on: a component an
 * editor's page imports, which is there for the props the page is held to (33.4).
 *
 * `app` is the app the sources are checked in (`appLayout`): its route table, which `url`'s
 * literal is held to (30.26), its rpc files, which type `Config` (27.13), and its build, whose
 * platform directory's `.ts` are checked and no other build's (23.34). A source placed
 * as a page or a layout carries its `kind` and `route`, which its `route.params` is typed by (23.9).
 *
 * `lowered` is each
 * source's lowering, which the host keeps for an editor's questions about it (`LoweredFile`) —
 * none where the checker opened no project.
 */
export async function diagnoseSources(
    host: ShadowHost,
    sources: readonly DiagnosedSource[],
    app: Pick<
        AppLayout,
        'root' | 'build' | 'addresses' | 'rpcFiles' | 'routes'
    >,
    scripts: boolean,
): Promise<{
    diagnoses: Diagnosis[]
    lowered: LoweredFile[]
    /** 27.13 — the declaration for a checker that is not abide's, where `scripts` asked for it. */
    config: { path: string; text: string } | undefined
}> {
    const within = app.root
    // 27.13 — every shadow binding an `onConfig`, the fields the declaration is printed from.
    const configShadows: { path: string; text: string }[] = []
    const edit: ShadowEdit = { created: [], changed: [] }
    const checked: {
        source: DiagnosedSource
        map: ShadowMap
    }[] = []
    for (const source of sources) {
        const shadow = checkedShadow(
            source.file,
            source.answer,
            (source.kind === 'page' || source.kind === 'layout') &&
                source.route !== undefined
                ? { route: source.route, kind: source.kind }
                : undefined,
        )
        const map = new ShadowMap(
            host.canonical(source.path),
            projectShadow(source.file).origins,
            shadow.origins,
        )
        host.write(map.checkedPath, shadow.text, edit)
        configShadows.push({ path: map.checkedPath, text: shadow.text })
        // 23.19 — a package's page an editor opens is reported on, so its checked module is a
        // root of the project as its shadow is (`reactiveReads`).
        if (!source.quiet) host.openOutside(source.path, map.checkedPath, edit)
        checked.push({ source, map })
    }
    // 34.6 — WHAT THE BUNDLER RESOLVES AND THE CHECKER CANNOT: a stylesheet imported for its
    // effect, and (34.21) markdown imported as text into a `.ts`, which bun's own types leave
    // out where they declare `.txt`. Declared in a file of its own at the app's root, which is
    // a script, because a pattern module can only be declared outside a module.
    host.write(
        `${host.canonical(within)}/${AMBIENT}`,
        AMBIENT_DECLARATIONS,
        edit,
    )
    // 27.13 — what an rpc file defaults, beside it.
    for (const file of app.rpcFiles) {
        const at = `${host.canonical(file.path)}${CONFIG_SUFFIX}`
        const shadow = file.hooks.includes('onConfig')
            ? moduleConfigShadow(file.text)
            : undefined
        // One that stops filing keeps its place and declares nothing, so the next snapshot is
        // told it moved.
        if (shadow !== undefined || host.holds(at))
            host.write(at, shadow ?? 'export {}\n', edit)
        if (shadow !== undefined) configShadows.push({ path: at, text: shadow })
    }

    // 27.13 — where the declaration for a checker that is not abide's is written (`ShadowHost.open`).
    const configPath = `${buildDirectory(within)}/${CONFIG_DECLARATION}`
    // 30.26 — THE APP'S ROUTE TABLE, which `url`'s literal is held to: every page the build
    // routes, declared into abide's own `Routes`. A module rather than a script, since only a
    // module augments one.
    host.write(
        `${host.canonical(within)}/${ROUTES_DECLARATION}`,
        routesDeclaration(app.addresses, app.routes),
        edit,
    )
    const answered = await host.ask(
        async (project) => {
            const program = project.program
            // `path` is the file the author wrote, which for a checked module is not the file asked.
            const report = async (
                asked: string,
                path: string,
                place: (position: number) => { line: number; column: number },
            ): Promise<Diagnosis[]> => {
                const [syntactic, semantic] = await Promise.all([
                    program.getSyntacticDiagnostics(asked),
                    program.getSemanticDiagnostics(asked),
                ])
                const said: Diagnosis[] = []
                for (const diagnostic of [...syntactic, ...semantic])
                    said.push({
                        path,
                        ...place(diagnostic.pos),
                        code: diagnostic.code,
                        category: CATEGORIES[diagnostic.category] ?? 'error',
                        // A checked module's own names are the lowering's, and read as the author's.
                        message: flatten(diagnostic).replaceAll(
                            CHECKED_RECORD,
                            '',
                        ),
                    })
                return said
            }
            const reports: Promise<Diagnosis[]>[] = []
            const lowered: LoweredFile[] = []
            for (const { source, map } of checked) {
                const lowering = new LoweredFile(host, source.text, map)
                host.keep(lowering)
                lowered.push(lowering)
                if (source.quiet) continue
                reports.push(
                    report(map.checkedPath, source.path, (position) =>
                        lineOf(
                            source.text,
                            map.toSource(map.checkedPath, position),
                        ),
                    ),
                )
            }
            const standing = scripts ? host.packageRoots(project, within) : []
            // 38.328 — A `.ts` UNDER ANOTHER BUILD'S DIRECTORY IS THAT BUILD'S, checked when it is: here
            // it would be held to this build's routes and import none of that build's components.
            const below = `${host.canonical(within)}/`
            for (const path of standing) {
                const platform = path.startsWith(below)
                    ? platformOf(path.slice(below.length))
                    : undefined
                if (isBuild(platform) && platform !== app.build) continue
                if (!host.holds(path))
                    reports.push(
                        Bun.file(path)
                            .text()
                            .then((text) =>
                                report(path, path, (position) =>
                                    lineOf(text, position),
                                ),
                            ),
                    )
            }
            // 38.206 — over its declaration files too, which is where an augmentation is written.
            if (scripts)
                for (const path of host.packageRoots(project, within, true))
                    if (!host.holds(path))
                        reports.push(
                            Bun.file(path)
                                .text()
                                .then((text) => replacedModules(path, text)),
                        )
            const reported = (await Promise.all(reports)).flat()
            reported.sort(byPlace)
            // A component's props type is checked twice — in its `props` call and in what a tag is
            // held to (`checkedShadow`) — and both copies place a finding in it at the one place
            // written.
            const diagnoses: Diagnosis[] = []
            const placed = new Set<string>()
            for (const diagnosis of reported) {
                const key = `${diagnosis.path}:${diagnosis.line}:${diagnosis.column}:${diagnosis.code}:${diagnosis.message}`
                if (placed.has(key)) continue
                placed.add(key)
                diagnoses.push(diagnosis)
            }
            const fields = scripts
                ? await configFields(project, configShadows)
                : []
            return { diagnoses, lowered, fields }
        },
        { edit },
    )
    return {
        diagnoses: answered?.diagnoses ?? [],
        lowered: answered?.lowered ?? [],
        config:
            answered === undefined || !scripts
                ? undefined
                : {
                      path: configPath,
                      text: configDeclaration(
                          answered.fields,
                          await refusedFields(host, within, answered.fields),
                      ),
                  },
    }
}

/**
 * 27.13 — which of `fields` a module of their own cannot type: the line of each the checker reports
 * on in the probe, the first field standing on its second line.
 */
async function refusedFields(
    host: ShadowHost,
    within: string,
    fields: Parameters<typeof configProbe>[0],
): Promise<Set<number>> {
    const refused = new Set<number>()
    if (fields.length === 0) return refused
    const path = `${host.canonical(within)}/${CONFIG_PROBE}`
    const text = configProbe(fields)
    const edit: ShadowEdit = { created: [], changed: [] }
    host.write(path, text, edit)
    const found = await host.ask(
        async (project) => [
            ...(await project.program.getSyntacticDiagnostics(path)),
            ...(await project.program.getSemanticDiagnostics(path)),
        ],
        { edit },
    )
    for (const diagnostic of found ?? [])
        refused.add(lineOf(text, diagnostic.pos).line - 2)
    return refused
}

const AMBIENT = 'abide-check.d.ts'
const ROUTES_DECLARATION = 'abide-routes.d.ts'
const AMBIENT_DECLARATIONS = `declare module '*.css' {}
declare module '*.md' {
    const text: string
    export default text
}
`

/** What a module that is no `.abide` is checked beside as, for the `Config` it files (27.13). */
const CONFIG_SUFFIX = '.config-shadow.ts'

/** Indexed by the API's `DiagnosticCategory`. */
const CATEGORIES = ['warning', 'error', 'suggestion', 'message'] as const

function flatten(diagnostic: {
    text: string
    messageChain?:
        readonly { text: string; messageChain?: unknown }[] | undefined
}): string {
    let message = diagnostic.text
    const chain = diagnostic.messageChain ?? []
    for (const link of chain)
        message += `\n  ${flatten(link as Parameters<typeof flatten>[0]).replaceAll('\n', '\n  ')}`
    return message
}

const DECLARED_MODULE = /^declare module ['"](@abide\/[^'"]+)['"]/gm
const MODULE_SYNTAX = /^(import|export)\b/m

/**
 * 38.206 — A `declare module` OF ABIDE'S IN A FILE THAT IMPORTS AND EXPORTS NOTHING declares the
 * module rather than adding to it: the file is a script, so the declaration is an ambient module of
 * that name, which the whole program then reads in place of the package — every name the app
 * imports from it reads as missing, at every import, and none of them points here.
 */
function replacedModules(path: string, text: string): Diagnosis[] {
    if (MODULE_SYNTAX.test(text)) return []
    const found: Diagnosis[] = []
    for (const match of text.matchAll(DECLARED_MODULE)) {
        found.push(
            diagnosisAt(
                path,
                text,
                match.index,
                'error',
                `abide: this file imports and exports nothing, so \`declare module '${match[1]}'\` declares the module in place of the package rather than adding to it, and every name the app imports from it reads as missing. Add \`import '${match[1]}'\` above it. RULEBOOK 38.206.`,
            ),
        )
    }
    return found
}
