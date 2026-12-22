// 38.266 — `abide check` checks every build the app has, as `abide build` makes it, and says once what
// two builds both say. THE REVERT: check the web build only where `src/web/` holds a file (the
// covering builds this replaced); `label.abide`'s finding goes — only the web build reads
// `NATIVE_LABEL` as unfiled. Drop the `seen` check from `checkApp`; `index.abide`'s is reported twice.

import { afterAll, expect, test } from 'bun:test'

import { checkApp } from '#compiler/checkApp.ts'

import { appFixture } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

test('check reports each build’s findings, and a shared one once — 38.266', async () => {
    const app = appFixture({
        'package.json': JSON.stringify({
            name: 'check-builds',
            type: 'module',
        }),
        'macos/layout.abide': `<script server>
import { onConfig } from '@abide/abide/server'
onConfig(() => ({ NATIVE_LABEL: 'macos' }))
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
        'macos/settings.abide': `<script>
const native: number = 'macos'
</script>
<p>{native}</p>`,
    })
    const found: string[] = []
    for (const finding of await checkApp(app))
        found.push(`${finding.path.slice(app.length + 1)}:${finding.line}`)
    expect(found.sort()).toEqual([
        'index.abide:2',
        'label.abide:3',
        'macos/settings.abide:2',
    ])
}, 60_000)

// 38.328 — A `.ts` UNDER A PLATFORM DIRECTORY IS CHECKED IN THAT BUILD ALONE: the native build's test
// is held to the props of the component beside it. THE REVERT: drop the `isBuild(platform) && platform !== app.build` skip from `diagnoseSources`;
// the web pass types `Editor.test.ts` with no `Editor.abide` lowered, its `focus` an implicit any
// (7006). The native pass reading `callback.rpc.ts` no longer refuses its `url`, every build's pages
// being every pass's routes (30.26).
test('a .ts under a platform directory is typed in that build alone — 38.328', async () => {
    const app = appFixture({
        'package.json': JSON.stringify({
            name: 'check-platform-scripts',
            type: 'module',
            imports: { '#src/*': './*' },
        }),
        'index.abide': '<p>shared</p>',
        'macos/settings.abide': '<p>settings</p>',
        'web/people/[login]/index.abide': '<p>person</p>',
        'web/auth/callback.rpc.ts': `import { url } from '@abide/abide'
import { rpc } from '@abide/abide/server'
export default rpc(({ login }: { login: string }) => url('/people/[login]', { login }))
`,
        'macos/studio/lib/Editor.abide': `<script>
import { props } from '@abide/abide'
const { onsave } = props<{ onsave: (focus: string | null) => void }>()
</script>
<button onclick={() => onsave('kept')}>save</button>`,
        'macos/studio/lib/Editor.test.ts': `import { test } from 'bun:test'
import { mount } from '@abide/abide/test'
import Editor from './Editor.abide'
test('saves', async () => {
    using _editor = await mount(Editor({ onsave: (focus) => void focus?.length }))
})
`,
    })
    const found: string[] = []
    for (const finding of await checkApp(app))
        found.push(
            `${finding.path.slice(app.length + 1)}:${finding.line} ${finding.code}`,
        )
    expect(found).toEqual([])
}, 60_000)

// 30.26 — A LINK NAMES A PAGE OF ANY BUILD OF THE APP: a shared file's `url('/download')`, a page only
// `web/` has, typechecks in the Mac build's pass as in the web build's, and a literal no build files
// a page under is still refused, once. THE REVERT: hand `diagnose` the build's own layout rather than
// `linkableIn`'s union; the Mac pass refuses `/download` in both files, 3 findings where 1 is due.
test("a link to another build's page checks in every build — 30.26", async () => {
    const app = appFixture({
        'package.json': JSON.stringify({
            name: 'check-builds-links',
            type: 'module',
        }),
        'index.abide': `<script>
import { url } from '@abide/abide'
const download = url('/download')
const gone = url('/gone')
</script>
<a href={download}>{gone}</a>`,
        'lib/links.ts': `import { url } from '@abide/abide'
export const downloadLink = url('/download')
`,
        'web/download.abide': '<p>download</p>',
        'macos/settings.abide': '<p>settings</p>',
    })
    const found: string[] = []
    for (const finding of await checkApp(app))
        found.push(
            `${finding.path.slice(app.length + 1)}:${finding.line} ${finding.code}`,
        )
    expect(found).toEqual(['index.abide:4 2345'])
}, 60_000)
