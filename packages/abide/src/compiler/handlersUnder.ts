// 16.2 AND 16.70 — EVERY `rpc` AN APP DECLARES, AND WHERE IT IS ANSWERED. A server file answers at its
// own path, wherever it stands (16.73): its default or the `rpc` named for it there, each other named
// `rpc` below it by its name, or wherever its `address` says — the app's public surface. A server file exporting none is a module. A value a
// `<script server>` exports is its file's alone, answered below `/__abide/handlers/` at the file's
// path and its name, and listed nowhere (16.71). One row per verb each answers (16.111).
//
// READ, NOT RUN. The build finds handlers by what their files SAY rather than by importing them,
// so a build never runs server code: a server file may open a database at import, and nothing
// about building a browser bundle is a reason to. The checker the build already holds lists what
// each module exports and which call declares each (16.73).

import type { Mount } from '#server/mountHandlers.ts'
import { PRIVATE_EXPORT } from '#server/PRIVATE_EXPORT.ts'
import { rpcFileMount } from '#server/rpcFileMount.ts'
import { PRIVATE_HANDLERS_ADDRESS } from '#shared/ADDRESSES.ts'
import { parseRoutePattern } from '#shared/routePattern.ts'
import type { Method } from '#shared/rpc.ts'
import { surfaceName } from '#shared/surfaceName.ts'

import {
    type PlacedRpcFile,
    type PlacedSource,
    strayHook,
} from './appLayout.ts'
import { type DeclaredExport, declaredExports } from './declaredExports.ts'
import type { Diagnostics } from './Diagnostics.ts'
import type { TypeSession } from './TypeSession.ts'

/** An rpc file, by its path and its path below the app's root. */
export type RpcFile = {
    path: string
    relative: string
    /** 23.19 — the path it answers by: its own, or the one its mount gives it. */
    position: string
}

/** A `.abide` the build read, placed. */
type Source = Pick<
    PlacedSource,
    'path' | 'relative' | 'position' | 'place' | 'scope' | 'file'
>

/**
 * The app's handler mounts, the warnings the build raised reading them kept in `diagnostics`.
 *
 * Off one read of the checker. 18.15 — with what the build could not read of a copy's options.
 * 19.1's one owner per route and method is `compileApp`'s, which holds the pages as well.
 */
export async function handlersUnder(
    session: TypeSession,
    sources: readonly Source[],
    files: readonly Pick<
        PlacedRpcFile,
        'path' | 'relative' | 'route' | 'scope' | 'matchers' | 'hooks'
    >[],
    diagnostics: Diagnostics,
): Promise<Mount[]> {
    const serving: Source[] = []
    for (const source of sources)
        if (source.file.servers.length > 0) serving.push(source)
    const host = session.host
    const modules: { path: string; file: string; onDisk: boolean }[] = []
    for (const file of files)
        modules.push({ path: file.path, file: file.relative, onDisk: true })
    for (const source of serving)
        modules.push({
            path: host.projectionOf(source.path),
            file: source.path,
            onDisk: false,
        })
    // A module whose read was refused is `undefined`, refused at its file already.
    const declared = await declaredExports(host, modules, diagnostics)
    const mounts: Mount[] = []
    const names = new Map<string, string>()
    for (const { path, relative, route, scope, matchers, hooks } of files) {
        const exported = declared.get(path)
        if (exported === undefined) continue
        // 37.13 — a server file exporting no `rpc` is no rpc file, and has no route to file a hook at.
        const hook = hooks[0]
        if (
            hook !== undefined &&
            !exported.some((each) => each.method !== undefined)
        )
            diagnostics.at(relative, strayHook(relative, hook))
        try {
            for (const each of exported) {
                // 16.124 — an `Rpc` a function of the app's returned: its verb, its address and its
                // options are the call's, which the build reads at the export and finds none of. A
                // member of one's face answers at the `rpc`'s address, never at one of its own.
                if (each.undeclaredRpc === 'member')
                    throw new Error(
                        `abide: ${relative} — \`${each.name}\` is a member of an \`Rpc\`'s face, which answers at that \`rpc\`'s address by its verb and at none of its own, so it would answer nowhere. Export the \`rpc\` over the source, and reach \`${each.name}\` through it. RULEBOOK 16.117, 16.124.`,
                    )
                if (each.undeclaredRpc === 'rpc')
                    throw new Error(
                        `abide: ${relative} — \`${each.name}\` is an \`Rpc\` no call of abide's \`rpc\` declares, so the build cannot read its verb, its address or its options, and it would answer nowhere. Declare it at the export — \`export default rpc(…)\` or \`rpc.POST(…)\` — with a factory returning the handler and its options rather than the \`Rpc\`. RULEBOOK 16.124.`,
                    )
                // 16.2 — an rpc file is one address: its default `rpc`, and nothing else.
                if (each.name !== 'default')
                    throw new Error(
                        `abide: ${relative} exports \`${each.name}\`, and an rpc file exports its default \`rpc\` alone. Move \`${each.name}\` into a lib directory, or into a <name>.rpc.ts of its own. RULEBOOK 16.2.`,
                    )
                if (each.method === undefined)
                    throw new Error(
                        `abide: ${relative}'s default export is no \`rpc\`. Write \`export default rpc(…)\`. RULEBOOK 16.2.`,
                    )
                // 16.113 — at the file's route, or wherever its `address` says.
                const address = each.address ?? route
                refuseUndeclaredParameters(address, each.args, relative)
                for (const method of each.methods) {
                    // 20.12 — one name per handler on every generated surface.
                    const surface = surfaceName(method, address)
                    const named = names.get(surface)
                    if (named !== undefined)
                        throw new Error(
                            `abide: ${named} and ${relative} are both named ${surface} on the generated surfaces. RULEBOOK 20.12.`,
                        )
                    names.set(surface, relative)
                    mounts.push(
                        rpcFileMount(
                            { address, source: relative, scope, matchers },
                            {
                                ...each,
                                method,
                                ...ownVerb(each, method),
                            },
                        ),
                    )
                }
                diagnostics.warn(each.unread)
            }
            if (!exported.some((each) => each.name === 'default'))
                throw new Error(
                    `abide: ${relative} exports no default \`rpc\`, so it answers nowhere. Write \`export default rpc(…)\`. RULEBOOK 16.2.`,
                )
        } catch (thrown) {
            diagnostics.at(relative, thrown)
        }
    }
    for (const { path, relative, position, place, scope } of serving) {
        // 34.24 — a dependency's file answers where a mount places it, and its handlers below the
        // path it has there.
        const below = place === 'dependency' ? relative : position
        const exported = declared.get(host.projectionOf(path)) ?? []
        for (const each of exported) {
            if (each.method === undefined) continue
            if (!each.name.startsWith(PRIVATE_EXPORT)) continue
            const name = each.name.slice(PRIVATE_EXPORT.length)
            const address = privateAddress(below, name)
            for (const method of each.methods)
                mounts.push({
                    address,
                    method,
                    methods: each.methods,
                    source: relative,
                    name,
                    export: each.name,
                    scope,
                    matchers: {},
                    private: true,
                    description: each.description,
                    middleware: each.middleware,
                    ...ownVerb(each, method),
                    cli: false,
                    mcp: false,
                })
            diagnostics.warn(each.unread)
        }
    }
    return mounts
}

/**
 * What `method` carries of what `each` declares: all of it on the verb a call sends, and on every other
 * what its member's type says of that write (19.36), which the read's own says nothing of.
 */
function ownVerb(
    each: DeclaredExport,
    method: Method,
): Pick<
    Mount,
    | 'copy'
    | 'result'
    | 'chunk'
    | 'args'
    | 'defaults'
    | 'takesRecord'
    | 'cli'
    | 'mcp'
> {
    if (method === each.method)
        return {
            copy: each.copy,
            result: each.result,
            chunk: each.chunk,
            args: each.args,
            defaults: each.defaults,
            takesRecord: each.takesRecord,
            cli: each.cli,
            mcp: each.mcp,
        }
    const write = each.writes?.[method]
    return {
        copy: undefined,
        result: write?.result,
        chunk: undefined,
        args: write?.args,
        defaults: undefined,
        takesRecord: false,
        cli: write?.cli ?? each.cli,
        mcp: write?.mcp ?? each.mcp,
    }
}

/**
 * The address of the private handler `name` the `.abide` at `path` declares: below
 * `PRIVATE_HANDLERS_ADDRESS`, the file's path without its extension, each segment's brackets and
 * dots dropped so nothing in it reads as a parameter, then its name (16.70).
 */
export function privateAddress(path: string, name: string): string {
    const segments: string[] = []
    for (const segment of path.replace(/\.abide$/, '').split('/'))
        if (segment !== '' && segment !== '..')
            segments.push(segment.replace(/[[\].]/g, ''))
    return `${PRIVATE_HANDLERS_ADDRESS}/${segments.join('/')}/${name}`
}

/**
 * Throws where a handler's `Args` does not declare a parameter its route carries.
 *
 * 16.67 — read off the JSON Schema its annotation derives, which is what the wire holds the args
 * to: a parameter the schema does not name would reach the handler as a key it never typed.
 */
function refuseUndeclaredParameters(
    address: string,
    args: unknown,
    source: string,
): void {
    const schema = args as
        | {
              properties?: Record<string, unknown> | undefined
              additionalProperties?: unknown
          }
        | undefined
    // A record type — an index signature — declares every key.
    const open =
        schema?.additionalProperties !== undefined &&
        schema.additionalProperties !== false
    for (const segment of parseRoutePattern(address)) {
        if (segment.kind === 'static' || open) continue
        if (
            schema?.properties !== undefined &&
            segment.name in schema.properties
        )
            continue
        throw new Error(
            `abide: ${source} answers at ${address}, and its handler's args do not declare \`${segment.name}\`. RULEBOOK 16.67.`,
        )
    }
}
