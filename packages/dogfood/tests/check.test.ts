import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { DOGFOOD as APP } from './docsPages.ts'

// 38.346 — THE DOCS APP UNDER STOCK TYPESCRIPT, its `.abide` files typed through abide's content
// mapper (its `tsconfig.json` names it), so a checker that is not abide's reads every page as abide
// does. Abide's own reading of the same files is `bun run typecheck`, which runs the docs app's
// `abide check` (40.25), and is not run a second time here.
//
// THE REVERT: drop `__hold` from `lowerForTypeScript` (hold as `__value` does) and every `bind:`
// operand and every `Reactive` handed to a behavior is reported as its value.
test('stock tsc with abide’s content mapper finds no error anywhere in the docs app — 38.346', async () => {
    const { exitCode, stdout } = await spawned(
        [`${APP}/../../node_modules/.bin/tsc`, '--runExternalCode'],
        { cwd: APP, deadline: 110_000 },
    )
    expect(stdout).toBe('')
    expect(exitCode).toBe(0)
})
