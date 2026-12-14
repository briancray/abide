// 38.267 — `abide check` checks every build the app has, as `abide build` makes it, and says once what
// two builds both say. THE REVERT: check the web build only where `src/web/` holds a file (the
// covering builds this replaced); `label.abide`'s finding goes — only the web build reads
// `NATIVE_LABEL` as unfiled. Drop the `seen` check from `checkApp`; `index.abide`'s is reported twice.

import { afterAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

test('check reports each build’s findings, and a shared one once — 38.267', async () => {
    const app = appFixture({
        'package.json': JSON.stringify({
            name: 'check-builds',
            type: 'module',
        }),
        'native/layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'
onConfig(() => ({ NATIVE_LABEL: 'native' }))
</script>
<slot/>`,
        'index.abide': `<script>
const shared: number = 'shared'
</script>
<p>{shared}</p>`,
        'label.abide': `<script server>
import { config } from '@abide/abide/server'
const label: string = config.get().NATIVE_LABEL
</script>
<p>{label}</p>`,
        'native/settings.abide': `<script>
const native: number = 'native'
</script>
<p>{native}</p>`,
    })
    const found: string[] = []
    for (const finding of await checkApp(app))
        found.push(`${finding.path.slice(app.length + 1)}:${finding.line}`)
    expect(found.sort()).toEqual([
        'index.abide:2',
        'label.abide:3',
        'native/settings.abide:2',
    ])
}, 60_000)
