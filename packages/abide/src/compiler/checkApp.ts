import { relative } from 'node:path' // bun exposes no path helpers of its own

import { buildsOf } from '#server/buildsOf.ts'
import { placement, platformOf } from '#server/placement.ts'
import { isBuild } from '#shared/BUILDS.ts'

import { type PlacedSource, placedSource } from './appLayout.ts'
import {
    type AppChecker,
    compiled,
    compiledSources,
    openChecker,
} from './compileApp.ts'
import { abideImportsOf } from './componentGraph.ts'
import { type Diagnosis, Diagnostics } from './Diagnostics.ts'
import { hooksIn } from './hookCalls.ts'
import { parseAbide, scriptBodies } from './parseAbide.ts'
import { type ParsedSource, parseSources, readSources } from './readSources.ts'

/**
 * Every finding `abide check` reports for the app at `appRoot`.
 *
 * 38.3 — `abide check`: every `.abide` under the app checked as the program it runs as, and every
 * `.ts` beside them as it stands, each diagnosis on the line the author wrote — with the
 * compiler's own warnings, and what the build would refuse.
 *
 * A REFUSAL IS A FINDING, NOT THE END OF THE RUN. The build stops at the first thing it refuses,
 * which is right for a build and wrong for a check: a file the parser or the read classifier
 * refuses is reported at its first line, and the rest of the app is checked around it. A refusal
 * only the whole app can see — two handlers at one address — comes from emitting it over the reads
 * of every file that got that far (`compiled`).
 */
export async function checkApp(
    appRoot: string,
    kept?: AppChecker,
): Promise<Diagnosis[]> {
    // 38.267 — every build the app has, as `abide build` makes it: a file both builds hold is typed
    // twice — the defaults each build's `onConfig` files differ — and what both say of it is said once.
    // ONE CHECKER FOR EVERY BUILD: opening one spawns the checker and loads the project, and its
    // layouts are kept per build, so the second build pays only for its own typing.
    const checker = kept ?? (await openChecker(appRoot))
    const findings: Diagnosis[] = []
    const seen = new Set<string>()
    try {
        for (const build of buildsOf(checker.root))
            for (const finding of (
                await compiled(appRoot, checker, true, build)
            ).findings) {
                const key = `${finding.path}:${finding.line}:${finding.column}:${finding.code}:${finding.message}`
                if (seen.has(key)) continue
                seen.add(key)
                findings.push(finding)
            }
    } finally {
        if (kept === undefined) await checker.close()
    }
    return findings
}

/**
 * The findings for one file as an editor holds it, saved or not.
 *
 * 38.11 — ONE FILE AS AN EDITOR HOLDS IT, saved or not: the same findings `checkApp` has for it, for
 * `abide lsp` to publish. The rest of the app is read from disk, as it stands — save a file `held`
 * has, which is one the editor holds too — and so is what the tree refuses of this one (38.34).
 *
 * 33.4 — THE COMPONENTS IT IMPORTS ARE LOWERED BESIDE IT, quietly, so a tag is held to the props its
 * component declares rather than to a stand-in that takes anything. One level: what a component
 * takes is its own declaration, and what its own imports take is its business.
 */
export async function checkSource(
    checker: AppChecker,
    path: string,
    text: string,
    held: (path: string) => string | undefined = () => undefined,
): Promise<Diagnosis[]> {
    const { session, root } = checker
    // 23.34 — the build a file in a build's directory is in; a shared file is in every build, and
    // one under a directory no build serves is read as the default build reads it (23.41).
    const platform = platformOf(relative(root, path))
    const layout = await checker.layout(
        isBuild(platform) ? platform : undefined,
    )
    const diagnostics = new Diagnostics(root, true)
    // 38.33 — WHAT THE TREE REFUSES OF IT, off the layout the checker keeps until a move is heard.
    // What the parser refuses is the held text's, below, never the disk's (`layout.unparsed`).
    diagnostics.adopt(layout.refused)
    const [page] = parseSources([{ path, text }], diagnostics)
    // 23.19 — WHERE THE APP PLACES IT, so a mounted page's `route.params` is typed by the route its
    // mount gives it, as `checkApp` types it; a file the layout has not seen is placed at its path.
    const own: PlacedSource[] = []
    // A FILE THE EDITOR DOES NOT HOLD CHANGED IS THE LAYOUT'S, parsed already — the layout is
    // dropped on every move a watcher hears (`saw`), as `lowerApp` relies on. Only an edited one,
    // or one the layout never laid, is read and parsed here.
    const beside: ParsedSource[] = []
    const unparsed: { path: string; text: string; quiet: true }[] = []
    if (page !== undefined) {
        const laidAt = new Map<string, PlacedSource>()
        for (const source of layout.sources) laidAt.set(source.path, source)
        const laid = laidAt.get(path)
        own.push(
            laid === undefined
                ? placedSource(page, placement(relative(root, path)), false)
                : { ...laid, ...page },
        )
        const lowered = new Set<string>()
        for (const imported of abideImportsOf(
            path,
            page.file,
            layout.resolve,
        ).values()) {
            lowered.add(imported)
            const editing = held(imported)
            const source = laidAt.get(imported)
            if (
                source !== undefined &&
                (editing === undefined || editing === source.text)
            ) {
                beside.push({ ...source, quiet: true })
                continue
            }
            try {
                unparsed.push({
                    path: imported,
                    text: editing ?? (await Bun.file(imported).text()),
                    quiet: true,
                })
            } catch {
                // A component that cannot be read takes anything here.
            }
        }
        // 27.13 — AND EVERY FILE FILING `onConfig`, quietly, so a page that only reads `config.get()`
        // is typed by defaults it never imported — as `checkApp`'s whole-app program types it. The
        // calls only name candidates; the checker decides which file.
        for (const other of layout.sources) {
            if (other.path === path || lowered.has(other.path)) continue
            const editing = held(other.path)
            if (editing === undefined || editing === other.text) {
                if (other.hooks.includes('onConfig'))
                    beside.push({ ...other, quiet: true })
            } else if (filesConfig(editing))
                unparsed.push({ path: other.path, text: editing, quiet: true })
        }
    }
    // A component that does not parse, or that the checker refuses, is its own file's finding and
    // takes anything here: a quiet source's refusal is reported by nobody.
    if (own.length > 0)
        await compiledSources(
            layout,
            session,
            own,
            [...beside, ...parseSources(unparsed, diagnostics)],
            diagnostics,
            true,
            false,
        )
    const found: Diagnosis[] = []
    for (const finding of diagnostics.findings)
        if (finding.path === path) found.push(finding)
    return found
}

/**
 * Lowers every `.abide` of the app into the checker, quietly, as an editor holds it.
 *
 * 38.116 — A NAME'S REFERENCES ARE THE WHOLE APP'S, and `checkSource` lowers one page and what it
 * imports: a page this one never imports, reading the same export, is in no program until it is
 * lowered. A file the parser refuses is left out, as `checkApp` leaves it.
 */
export async function lowerApp(
    checker: AppChecker,
    held: (path: string) => string | undefined,
): Promise<void> {
    const layout = await checker.layout()
    const diagnostics = new Diagnostics(checker.root, true)
    const sources: (PlacedSource & { quiet: true })[] = []
    for (const source of layout.sources) {
        const editing = held(source.path)
        if (editing === undefined || editing === source.text) {
            sources.push({ ...source, quiet: true })
            continue
        }
        const [parsed] = parseSources(
            [{ path: source.path, text: editing, quiet: true }],
            diagnostics,
        )
        if (parsed !== undefined)
            sources.push({ ...source, ...parsed, quiet: true })
    }
    const read = await readSources(checker.session, sources, diagnostics)
    await checker.session.diagnose(read, layout, false)
}

/** Whether a `.abide` an editor holds calls `onConfig`, where its text parses. */
function filesConfig(text: string): boolean {
    try {
        return hooksIn(scriptBodies(parseAbide(text))).includes('onConfig')
    } catch {
        return false
    }
}
