// THE BRIDGE CARRIES NO ABIDE AT RUN TIME: `bunx @abide/bridge` installs the bridge alone — `bin` and
// `src`, and no dependencies — so a value import that RESOLVES anywhere else is a module that machine
// does not have. abide is a workspace devDependency here, so nothing else fails on one — the
// typecheck and every test resolve it. Walked by resolution rather than by the specifier's text, as
// `harness/tests/lanes.test.ts` is: `../../abide/src/…` names no `@abide/` package and lands in abide
// all the same. A type import is erased and stays allowed. THE REVERT: import `messageOf` from
// `@abide/abide` in `src/bridge.ts`, or from `../../abide/src/shared/messageOf.ts`; this names
// `src/bridge.ts` either way.

import { expect, test } from 'bun:test'

test('nothing the bridge ships imports a module outside what it ships', async () => {
    const root = Bun.fileURLToPath(new URL('..', import.meta.url))
    const transpiler = new Bun.Transpiler({ loader: 'ts' })
    const importing: string[] = []
    for await (const path of new Bun.Glob('{src,bin}/**/*.ts').scan(root)) {
        // A shebang is a line the transpiler does not read.
        const code = (await Bun.file(`${root}${path}`).text()).replace(
            /^#!.*\n/,
            '',
        )
        const directory = `${root}${path}`.slice(
            0,
            `${root}${path}`.lastIndexOf('/'),
        )
        for (const { path: specifier } of transpiler.scanImports(code)) {
            const resolved = Bun.resolveSync(specifier, directory)
            // A builtin (`bun:sqlite`, `node:fs`) resolves to its own name, and every runtime has it.
            if (!resolved.startsWith('/')) continue
            if (
                !resolved.startsWith(`${root}src/`) &&
                !resolved.startsWith(`${root}bin/`)
            )
                importing.push(`${path} → ${specifier}`)
        }
    }
    expect(importing).toEqual([])
})
