// AN APP BOOTED IN THIS PROCESS OVER MODULES THE TEST ALREADY HOLDS — `bootApp` and `appSources`, the
// path a served build, a compiled app and `abide dev` all boot through, with no build ahead of it. What
// the build would have supplied is the handler table, and that is derived here off each handler
// file's default through the row `handlersUnder` builds (`rpcFileMount`) — at its file's route
// (16.2, 23.14), with what the handler says of itself at run time and no type-derived `args` schema
// (19.9) unless a row passes one. So a test of what a handler's ANNOTATION does to the
// wire stays on `builtApp.ts`.
//
// No socket is bound — `App.fetch` answers (42.5) — so the DOM preload's `Response` never meets
// `Bun.serve` (see `serve.test.ts`).

import { type App, bootApp } from '#server/createApp.ts'
import { NO_MANIFEST } from '#server/manifestOf.ts'
import type { Mount, MountRow } from '#server/mountHandlers.ts'
import { routeOf } from '#server/placement.ts'
import { rpcFileMount } from '#server/rpcFileMount.ts'
import { appSources } from '#server/servedApp.ts'
import type { Build } from '#shared/BUILDS.ts'
import type { Rpc } from '#shared/rpc.ts'

/**
 * An `App` over `modules`, by the path below the app's root of each rpc file —
 * `invoices/getInvoice.rpc.ts` — to what it exports, its handler as its default (16.73), with `rows`
 * laid over the table derived from them by address, booted as `build`.
 */
export function inMemoryApp(
    modules: Record<string, { default: unknown }>,
    rows: Partial<Mount>[] = [],
    build: Build = 'web',
): Promise<App> {
    const handlers: MountRow[] = []
    for (const [source, exported] of Object.entries(modules)) {
        const address = routeOf(source)
        const handler = exported.default as Rpc<unknown, unknown>
        // 16.111 — a row per verb the `rpc` answers.
        for (const method of handler.methods ?? [handler.method])
            handlers.push({
                ...rpcFileMount(
                    { address, source, scope: address, matchers: {} },
                    {
                        method,
                        methods: handler.methods ?? [handler.method],
                        description: handler.description,
                        middleware: [],
                        // Every listing, as a declaration that names none is listed on (20.3).
                        cli: true,
                        mcp: true,
                        copy: undefined,
                        defaults: undefined,
                        takesRecord: false,
                        args: undefined,
                        result: undefined,
                        chunk: undefined,
                    },
                ),
                load: async () => exported,
                ...rows.find((row) => row.address === address),
            })
    }
    return bootApp({ hooks: undefined, package: {}, build }, () =>
        appSources({
            table: { routes: [], errors: [] },
            handlers,
            published: new Map(),
            client: {
                manifest: NO_MANIFEST,
                head: '',
                framework: () => undefined,
                offline: false,
            },
            explained: undefined,
        }),
    )
}
