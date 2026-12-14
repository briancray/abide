// 16.126, 16.132 IN A REAL BROWSER, against a served build: a file picked in a page is an arg of the
// call it is handed to, and the call's `onprogress` hears its body go out. Only a browser reports an
// upload's progress, so only one can say the call hears it.

import { expect, test } from '@playwright/test'
import type { Subprocess } from 'bun'

import { servedFixture } from './servedFixture.ts'

// ONE TREE AND ONE WORKER PER PROJECT, for `routing.spec.ts`'s reason.
test.describe.configure({ mode: 'default' })

const HANDLER = `import { rpc } from '@abide/abide/server'

export default rpc.POST(async ({ label, archive }: { label: string; archive: File }) => ({
    label,
    name: archive.name,
    size: archive.size,
}))
`

// A stream that says what it received, then waits on `release` before it says it is done.
const GATE = `let open = () => {}

export const released = () => new Promise<void>((resolve) => (open = resolve))
export const release = () => open()
`

const IMPORTING = `import { rpc } from '@abide/abide/server'

import { released } from './lib/gate.ts'

export default rpc.POST(async function* ({ archive }: { archive: File }) {
    const waiting = released()
    yield \`received \${archive.size}\`
    await waiting
    yield 'done'
})
`

const NOTING = `import { rpc } from '@abide/abide/server'

import { released } from './lib/gate.ts'

export default rpc.POST(async function* ({ text }: { text: string }) {
    const waiting = released()
    yield \`received \${text.length}\`
    await waiting
    yield 'done'
})
`

// No file in the call, and `onprogress` beside it.
const HEARD = `<script>
import { reactive } from '@abide/abide'
import noting from '#src/data/noting.rpc.ts'

let asked = reactive(false)
let last = reactive('')
const said = reactive(() =>
    asked
        ? noting(
              { text: 'x'.repeat(1024) },
              { onprogress: (sent, total) => (last = \`\${sent}/\${total}\`) },
          )
        : [],
)
</script>

<main>
<button id="send" onclick={() => (asked = true)}>Send</button>
<p id="said">{said.join(', ')}</p>
<p id="last">{last}</p>
</main>`

const RELEASE = `import { rpc } from '@abide/abide/server'

import { release } from './lib/gate.ts'

export default rpc.POST(() => release())
`

const STREAMED = `<script>
import { reactive } from '@abide/abide'
import importing from '#src/data/importing.rpc.ts'

let file = reactive<File | undefined>(undefined)
const said = reactive(() => (file ? importing({ archive: file }) : []))

function picked(event: Event) {
    file = (event.currentTarget as HTMLInputElement).files?.[0]
}
</script>

<main>
<input id="pick" type="file" onchange={picked} />
<p id="said">{said.join(', ')}</p>
</main>`

const ECHO = `import { rpc } from '@abide/abide/server'

export default rpc.POST(async ({ archive }: { archive: File }) => archive)
`

// The bytes the call answered, summed: a byte the answer's text read mangled changes the sum.
const ECHOED = `<script>
import { reactive } from '@abide/abide'
import echo from '#src/data/echo.rpc.ts'

let summed = reactive('')

async function picked(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0]
    if (file === undefined) return
    const answer: unknown = await echo({ archive: file })
    const bytes =
        answer instanceof Blob ? new Uint8Array(await answer.arrayBuffer()) : (answer as Uint8Array)
    let sum = 0
    for (const byte of bytes) sum += byte
    summed = \`\${bytes.length} \${sum}\`
}
</script>

<main>
<input id="pick" type="file" onchange={picked} />
<p id="summed">{summed}</p>
</main>`

const PAGE = `<script>
import { reactive } from '@abide/abide'
import put from '#src/data/put.rpc.ts'

let heard = reactive<string[]>([])
let answer = reactive('')

async function upload(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (file === undefined) return
    const stored = await put(
        { label: 'library', archive: file },
        { onprogress: (sent, total) => (heard = [...heard, \`\${sent}/\${total}\`]) },
    )
    answer = \`\${stored.label} \${stored.name} \${stored.size}\`
}
</script>

<main>
<input id="pick" type="file" onchange={upload} />
<p id="answer">{answer}</p>
<p id="last">{heard.at(-1) ?? ''}</p>
</main>`

let server: Subprocess | undefined
let base = ''

test.beforeAll(async ({}, testInfo) => {
    ;({ base, server } = await servedFixture(
        `e2e-upload-${testInfo.project.name}`,
        {
            'data/put.rpc.ts': HANDLER,
            'data/importing.rpc.ts': IMPORTING,
            'data/release.rpc.ts': RELEASE,
            'data/noting.rpc.ts': NOTING,
            'heard/index.abide': HEARD,
            'data/lib/gate.ts': GATE,
            'data/echo.rpc.ts': ECHO,
            'echo/index.abide': ECHOED,
            'store/index.abide': PAGE,
            'import/index.abide': STREAMED,
        },
    ))
})

test.afterAll(() => {
    server?.kill()
})

// THE REVERT: send through `fetch` in `answerOf`'s `fetched`, whatever the body or `onprogress`;
// the file still arrives, and `#last` stays empty.
test("a picked file is a call's arg, and onprogress hears its body sent — 16.126, 16.132", async ({
    page,
}) => {
    const SIZE = 8 * 1024 * 1024
    await page.goto(`${base}/store`)
    await page.locator('#pick').setInputFiles({
        name: 'library.sqlite',
        mimeType: 'application/x-sqlite3',
        buffer: Buffer.alloc(SIZE, 7),
    })
    await expect(page.locator('#answer')).toHaveText(
        `library library.sqlite ${SIZE}`,
    )
    // The body is the file and the form around it, so its total is past the file's size; the last
    // report is all of it sent.
    const [sent, total] = (await page.textContent('#last'))
        ?.split('/')
        .map(Number) ?? [0, 0]
    expect(total).toBeGreaterThan(SIZE)
    expect(sent).toBe(total)
})

// 16.32 — A CALL WITH A FILE IN IT STILL STREAMS ITS ANSWER: it is sent where its upload can be heard
// (16.132), and the first chunk lands while the handler is still waiting. THE REVERT: resolve
// `sentWithProgress` on `onload` with the whole answer; `#said` stays empty until `release`.
test('a call carrying a file hands over its streamed answer as it lands — 16.32, 16.132', async ({
    page,
}) => {
    await page.goto(`${base}/import`)
    await page.locator('#pick').setInputFiles({
        name: 'export.zip',
        mimeType: 'application/zip',
        buffer: Buffer.alloc(1024, 1),
    })
    await expect(page.locator('#said')).toHaveText('received 1024')
    await page.request.post(`${base}/data/release`, {
        headers: { 'content-type': 'application/json' },
        data: {},
    })
    await expect(page.locator('#said')).toHaveText('received 1024, done')
})

// 16.34 — AND A BINARY ANSWER CROSSES BYTE FOR BYTE, every value 0-255 four times. THE REVERT: drop
// `overrideMimeType` in `sentWithProgress`; the answer is read as UTF-8, a byte past 127 is no
// longer the one sent, and the sum is not 130560.
test('a call carrying a file reads a binary answer byte for byte — 16.34, 16.132', async ({
    page,
}) => {
    const bytes = Buffer.alloc(1024)
    for (let at = 0; at < bytes.length; at += 1) bytes[at] = at % 256
    await page.goto(`${base}/echo`)
    await page.locator('#pick').setInputFiles({
        name: 'bytes.bin',
        mimeType: 'application/octet-stream',
        buffer: bytes,
    })
    await expect(page.locator('#summed')).toHaveText('1024 130560')
})

// 16.32, 16.132 — A CALL WITH NO FILE, HANDED `onprogress`, hears its body go out and still streams its
// answer. THE REVERT: resolve `sentWithProgress` once the answer is `DONE` rather than once its headers
// arrive; `#said` stays empty until `release`.
test('a call handed onprogress with no file hears its body sent and streams its answer — 16.32, 16.132', async ({
    page,
}) => {
    await page.goto(`${base}/heard`)
    await page.locator('#send').click()
    await expect(page.locator('#said')).toHaveText('received 1024')
    const [sent, total] = (await page.textContent('#last'))
        ?.split('/')
        .map(Number) ?? [0, 0]
    expect(total).toBeGreaterThan(1024)
    expect(sent).toBe(total)
    await page.request.post(`${base}/data/release`, {
        headers: { 'content-type': 'application/json' },
        data: {},
    })
    await expect(page.locator('#said')).toHaveText('received 1024, done')
})
