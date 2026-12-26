// 38.94 — A PAGE LOADS WHAT IT USES. The `@abide/abide` barrel names every export, and a page that
// imports one of them through it must not load the modules behind the rest.

import { afterAll, expect, test } from 'bun:test'

import { buildFiles } from '#server/appBuild.ts'

import { appFixture, buildApp } from './builtApp.ts'
import { removeTemporaryModules } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

// A string `validateJson` throws with: a literal survives minification where a name does not.
const SCHEMA_VALIDATOR = 'does not implement the JSON Schema keyword'
const IMAGE_DRAWER = 'could not be drawn as one a model is shown'
// One for each `store` member: a page reading `store.web` loads that member and not its siblings, and a
// page reading none loads none (8.22, 8.34, 8.37). The namespace is one name an app imports, and what
// keeps it from being one module is that each member is a module of its own behind `export * as`.
// THE REVERT: write the three members' bodies into `shared/stores.ts` itself, and the page reading
// `store.web` loads `indexedDB` and `cookies` with it — `{ indexedDB: true, cookies: true }`.
// `storageArea`, the property the web store's cross-tab listener reads, and not a storage's name: the
// router keeps a page's scroll in `sessionStorage` on every page, and the log reads `localStorage`.
const WEB_STORE = 'storageArea'
const INDEXED_STORE = 'abide_store'
const COOKIE_STORE = 'past the'

// The static closure a page's document loads — the entry, then each chunk the manifest names for
// the page, and every chunk those import.
async function closureText(out: string, page: string): Promise<string> {
    const manifest = (await Bun.file(
        buildFiles(out, 'web').manifest,
    ).json()) as {
        entry: string
        chunks: Record<string, string[]>
    }
    const seen = new Set<string>()
    let text = ''
    const pending = [manifest.entry, ...(manifest.chunks[page] ?? [])]
    while (pending.length > 0) {
        const name = pending.pop() as string
        if (seen.has(name)) continue
        seen.add(name)
        const source = await Bun.file(
            `${buildFiles(out, 'web').client}/${name}`,
        ).text()
        text += source
        for (const imported of source.matchAll(
            /(?:from|import)\s*"\.\/([\w-]+\.js)"/g,
        ))
            pending.push(imported[1] as string)
    }
    return text
}

// THE REVERT: drop `sideEffects` from the package's `package.json` and the light page loads the
// schema validator — and the rest of the barrel with it, 20.2 KB brotli become 25.8.
test('a page loads the modules it uses and not the barrel’s rest — 38.94', async () => {
    const app = appFixture({
        'index.abide': `<script>
import { reactive } from '@abide/abide'

let count = reactive(0)
</script>

<button onclick={() => { count = count + 1 }}>{count}</button>`,
        'schema/index.abide': `<script>
import { assistantMessage, reactive, validateJson } from '@abide/abide'

let count = reactive(0)
</script>

<p onclick={() => assistantMessage('user', [new Blob()])}>{String(validateJson({ type: 'number' }, count) === null)}</p>`,
        'stored/index.abide': `<script>
import { reactive, store } from '@abide/abide'

let count = reactive(0, { store: store.web('count') })
</script>

<button onclick={() => { count = count + 1 }}>{count}</button>`,
        'indexed/index.abide': `<script>
import { reactive, store } from '@abide/abide'

let count = reactive(0, { store: store.indexedDB('count') })
</script>

<button onclick={() => { count = count + 1 }}>{count}</button>`,
        'cookie/index.abide': `<script>
import { reactive, store } from '@abide/abide'

let theme = reactive('system', { store: store.cookies('theme') })
</script>

<button onclick={() => { theme = 'dark' }}>{theme}</button>`,
    })
    const out = `${app}/.abide`
    const built = await buildApp(app)
    expect(built.exitCode, built.stderr).toBe(0)
    // The positive case first: the validator is in the build, so its absence below is the split.
    const heavy = await closureText(out, 'schema/index.abide')
    expect(heavy.includes(SCHEMA_VALIDATOR)).toBe(true)
    expect(heavy.includes(IMAGE_DRAWER)).toBe(true)
    const light = await closureText(out, 'index.abide')
    expect(light.includes(SCHEMA_VALIDATOR)).toBe(false)
    // 44.52 — nor the image a turn is pasted with, which only a chat panel draws.
    expect(light.includes(IMAGE_DRAWER)).toBe(false)
    // The positive cases first, so each marker's absence below is the split and not the minifier.
    expect(
        (await closureText(out, 'indexed/index.abide')).includes(INDEXED_STORE),
    ).toBe(true)
    expect(
        (await closureText(out, 'cookie/index.abide')).includes(COOKIE_STORE),
    ).toBe(true)
    // 8.22 — the member a page reads, and none of its siblings.
    const stored = await closureText(out, 'stored/index.abide')
    expect({
        web: stored.includes(WEB_STORE),
        indexedDB: stored.includes(INDEXED_STORE),
        cookies: stored.includes(COOKIE_STORE),
    }).toEqual({ web: true, indexedDB: false, cookies: false })
    // Nor a store the page does not read.
    expect(light.includes(WEB_STORE)).toBe(false)
})

// Names each part's module reads off the platform, which survive minification: the border box is
// `elementSize`'s alone, `isIntersecting` `elementVisible`'s, and `rootMargin` `elementRect`'s and
// `elementVisible`'s.
const SIZE_OBSERVER = 'borderBoxSize'
const VISIBLE_OBSERVER = 'isIntersecting'
const RECT_OBSERVER = 'rootMargin'

// THE REVERT: define the three in one module, and the size page loads `elementVisible`'s and
// `elementRect`'s observers with its own — `isIntersecting` and `rootMargin` both found. A module
// apiece keeps only the one read.
test('a page using elementSize loads neither elementVisible nor elementRect — 38.94', async () => {
    const app = appFixture({
        'index.abide': `<script>
import { reactive } from '@abide/abide'

let count = reactive(0)
</script>

<button onclick={() => { count = count + 1 }}>{count}</button>`,
        'sized/index.abide': `<script>
import { elementSize, reactive } from '@abide/abide'

let box = reactive({ width: 0, height: 0 })
</script>

<div {...elementSize((size) => { box = size }, { box: 'border-box' })}>{box.width}</div>`,
        'all/index.abide': `<script>
import { elementRect, elementVisible, reactive } from '@abide/abide'

let seen = reactive(false)
let placed = reactive<{ x: number }>()
</script>

<div {...elementVisible((visible) => { seen = visible })} {...elementRect((rect) => { placed = rect })}>{seen}</div>`,
    })
    const out = `${app}/.abide`
    const built = await buildApp(app)
    expect(built.exitCode, built.stderr).toBe(0)
    const all = await closureText(out, 'all/index.abide')
    expect(all.includes(VISIBLE_OBSERVER)).toBe(true)
    expect(all.includes(RECT_OBSERVER)).toBe(true)
    const sized = await closureText(out, 'sized/index.abide')
    expect(sized.includes(SIZE_OBSERVER)).toBe(true)
    expect(sized.includes(VISIBLE_OBSERVER)).toBe(false)
    expect(sized.includes(RECT_OBSERVER)).toBe(false)
    const light = await closureText(out, 'index.abide')
    expect(light.includes(SIZE_OBSERVER)).toBe(false)
    expect(light.includes(VISIBLE_OBSERVER)).toBe(false)
    expect(light.includes(RECT_OBSERVER)).toBe(false)
})
