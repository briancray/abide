// 27.13 — `Config` AS A CHECKER THAT IS NOT ABIDE'S SEES IT: `abide check` writes the fields each
// `onConfig`'s defaults declare into `.abide/types/config.d.ts`, which a tsconfig including it
// hands plain `tsc` — and an editor's TypeScript server on a `.ts` file — so `config.get().RETRIES`
// is the `number` its defaults return there too, rather than `unknown`.

import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { checkApp } from '#compiler/checkApp.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const TSC = Bun.fileURLToPath(
    new URL('../../../node_modules/.bin/tsc', import.meta.url),
)

// One default in the layout's server block, one in an rpc file, one typed by a type the app
// declares, and a field the app declares itself; and a module reading them, rightly and wrongly.
// THE REVERT: hand `configDeclaration` no refused field; `SHELF` is written `Shelf | undefined`,
// a name the written file has no binding for.
test('abide check writes Config for a checker that is not its own — 27.13', async () => {
    const app = appFixture({
        'tsconfig.json': JSON.stringify({
            compilerOptions: {
                strict: true,
                target: 'esnext',
                module: 'preserve',
                moduleResolution: 'bundler',
                moduleDetection: 'force',
                allowImportingTsExtensions: true,
                noEmit: true,
                skipLibCheck: true,
                types: ['bun'],
            },
            include: ['.', '.abide/types'],
        }),
        'layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'
import type { Shelf } from '#src/lib/Shelf.ts'
onConfig(() => ({ RETRIES: 3, MODE: 'a' as 'a' | 'b', SHELF: undefined as Shelf | undefined }))
</script>
<slot/>`,
        'index.abide': '<p>home</p>',
        'getLimit.rpc.ts': `import { onConfig, rpc } from '@abide/abide/server'
onConfig(() => ({ LIMIT: 7 }))
export default rpc(() => 1)
`,
        'lib/Shelf.ts': 'export type Shelf = { tall: boolean }\n',
        'lib/declared.ts': `export {}
declare module '@abide/abide/server' {
    interface Config {
        EXTRA: boolean
    }
}
`,
        'lib/reads.server.ts': `import { config } from '@abide/abide/server'
export const retries: number = config.get().RETRIES
export const limit: number = config.get().LIMIT
export const mode: 'a' | 'b' = config.get().MODE
export const extra: boolean = config.get().EXTRA
export const wrong: string = config.get().RETRIES
`,
    })
    expect(await checkApp(app)).toHaveLength(1)
    expect(await Bun.file(`${app}/.abide/types/config.d.ts`).text())
        .toBe(`// Written by \`abide check\` (RULEBOOK 27.14): the fields each \`onConfig\`'s defaults declare, for a
// checker that is not abide's. Not edited by hand; the next check writes it again.
export {}

declare module '@abide/abide/server' {
    interface Config {
        "RETRIES": number
        "MODE": "a" | "b"
        "SHELF": unknown
        "LIMIT": number
    }
}
`)
    const checked = await spawned([TSC, '-p', `${app}/tsconfig.json`], {
        cwd: app,
    })
    expect(checked.stdout.trim()).toBe(
        "lib/reads.server.ts(6,14): error TS2322: Type 'number' is not assignable to type 'string'.",
    )
    // THE NEXT CHECK READS THE DEFAULTS, NEVER WHAT THE LAST ONE WROTE: `RETRIES` turned text, and
    // the one finding is the read holding it to a number. THE REVERT: drop the overlay of the
    // declaration's path from `ShadowHost.open`; the written `number` and the defaults' `string`
    // are two declarations of one field, and the layout's shadow reports TS2430 beside it.
    const layout = Bun.file(`${app}/layout.abide`)
    await Bun.write(
        layout,
        (await layout.text()).replace('RETRIES: 3', "RETRIES: 'three'"),
    )
    expect(
        (await checkApp(app)).map(({ line, code }) => ({ line, code })),
    ).toEqual([{ line: 2, code: 2322 }])
    expect(await Bun.file(`${app}/.abide/types/config.d.ts`).text()).toContain(
        '"RETRIES": string',
    )
}, 90_000)
