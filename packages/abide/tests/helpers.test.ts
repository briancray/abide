// 52.110, 52.111 and 53.87-53.91 — `highlight`, `shrinkImage` on a server's `Bun.Image` (a browser's
// canvas is the e2e's), and `download` with the link it clicks caught here.

import { afterEach, expect, spyOn, test } from 'bun:test'

import { download, highlight, shrinkImage } from '#shared'

const ICON = new URL('../../dogfood/src/public/icon.png', import.meta.url)
const marked = (runs: ReturnType<typeof highlight>) =>
    runs
        .map((run) => (run.match === undefined ? run.text : `[${run.text}]`))
        .join('')

// THE REVERT: hand `labelRuns` no needles, and nothing in the text is marked.
test('highlight marks the first stretch holding the query, or each word of it — 52.110', () => {
    expect(marked(highlight('Engine renewal', 'REN'))).toBe('Engine [ren]ewal')
    expect(
        marked(highlight('Engine renewal', 'renewal engine', { words: true })),
    ).toBe('[Engine] [renewal]')
    expect(highlight('Engine', 'gin')[1]?.match).toEqual({
        'data-highlight-match': '',
    })
})

test('a blank query marks nothing — 52.111', () => {
    expect(highlight('Engine renewal', '  ')).toEqual([
        { text: 'Engine renewal', match: undefined },
    ])
})

const icon = async () =>
    new File([await Bun.file(ICON).bytes()], 'icon.png', { type: 'image/png' })
const edges = async (file: Blob) =>
    new Bun.Image(new Uint8Array(await file.arrayBuffer())).metadata()

// THE REVERT: write it at its own size, and a 1024px icon stays 1024px.
test('a picture is made no larger than maxEdge, as JPEG where its own type is neither — 53.87', async () => {
    const small = await shrinkImage(await icon(), { maxEdge: 64 })
    expect([small.name, small.type]).toEqual(['icon.jpg', 'image/jpeg'])
    expect(await edges(small)).toMatchObject({
        width: 64,
        height: 64,
        format: 'jpeg',
    })
})

// THE REVERT: write it once at its quality, and a byte budget below that is overrun.
test('a picture over maxBytes is lowered in quality, then in size, until it fits — 53.88', async () => {
    const roomy = await shrinkImage(await icon(), {
        maxEdge: 512,
        quality: 0.95,
    })
    const budget = Math.floor(roomy.size / 4)
    const tight = await shrinkImage(await icon(), {
        maxEdge: 512,
        maxBytes: budget,
        quality: 0.95,
    })
    expect(tight.size).toBeLessThanOrEqual(budget)
})

// THE REVERT: write every picture again, and one already small enough comes back changed.
test('a picture already within every bound is handed back as it is — 53.89', async () => {
    const written = await shrinkImage(await icon(), {
        maxEdge: 128,
        type: 'image/webp',
    })
    const again = await shrinkImage(written, { maxEdge: 128 })
    expect(again.size).toBe(written.size)
    expect(new Uint8Array(await again.arrayBuffer())).toEqual(
        new Uint8Array(await written.arrayBuffer()),
    )
})

// A small JPEG carrying an EXIF segment after its start, a stand-in for a phone's location in it.
async function withExif(): Promise<File> {
    const jpeg = await shrinkImage(await icon(), { maxEdge: 64 })
    const bytes = new Uint8Array(await jpeg.arrayBuffer())
    const payload = [
        ...new TextEncoder().encode('Exif\0\0'),
        // A big-endian TIFF header and one empty IFD.
        ...[0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0],
        ...new TextEncoder().encode('GPS 48.8584N 2.2945E'),
    ]
    const length = payload.length + 2
    return new File(
        [
            new Uint8Array([
                0xff,
                0xd8,
                0xff,
                0xe1,
                length >> 8,
                length & 0xff,
                ...payload,
                ...bytes.slice(2),
            ]),
        ],
        'photo.jpg',
        { type: 'image/jpeg' },
    )
}

// THE REVERT: drop `carriesMetadata` from the as-is test, and the photo within every bound comes
// back with its location still in it.
test('a picture carrying metadata is written again without it — 53.102', async () => {
    const photo = await withExif()
    const sent = await shrinkImage(photo, { maxEdge: 1600 })
    const text = new TextDecoder('latin1').decode(await sent.arrayBuffer())
    expect({
        exif: text.includes('Exif'),
        location: text.includes('48.8584N'),
        type: sent.type,
    }).toEqual({ exif: false, location: false, type: 'image/jpeg' })
})

afterEach(() => document.body.replaceChildren())

// THE REVERT: drop the `download` attribute from the link, and the browser opens the file rather than
// saving it.
test('download saves text or bytes under a name, through a link clicked — 53.90', () => {
    const clicked: { href: string; download: string }[] = []
    const click = spyOn(
        HTMLAnchorElement.prototype,
        'click',
    ).mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ href: this.href, download: this.download })
    })
    download('name,amount\nEngine renewal,12000', 'deals.csv', 'text/csv')
    click.mockRestore()
    expect(clicked).toHaveLength(1)
    expect(clicked[0]?.download).toBe('deals.csv')
    expect(clicked[0]?.href.startsWith('blob:')).toBe(true)
})

// THE REVERT: click the link without appending it, and revoke on `setTimeout(…, 0)` — the link is
// clicked outside the document and the address is gone a turn later, before WebKit's save reads it.
test('download clicks its link in the document and keeps the address past the click — 53.90', async () => {
    const connected: boolean[] = []
    const click = spyOn(
        HTMLAnchorElement.prototype,
        'click',
    ).mockImplementation(function (this: HTMLAnchorElement) {
        connected.push(this.isConnected)
    })
    const revoke = spyOn(URL, 'revokeObjectURL')
    const delays: number[] = []
    const timer = spyOn(globalThis, 'setTimeout').mockImplementation(((
        _run: () => void,
        delay = 0,
    ) => {
        delays.push(delay)
        return 0
    }) as unknown as typeof setTimeout)
    try {
        download('a,b', 'deals.csv', 'text/csv')
    } finally {
        timer.mockRestore()
        click.mockRestore()
    }
    await Bun.sleep(1)
    const revoked = revoke.mock.calls.length
    revoke.mockRestore()
    expect({
        connected,
        left: document.querySelector('a[download]') === null,
        revoked,
        releasedLate: delays.length === 1 && (delays[0] ?? 0) >= 10_000,
    }).toEqual({
        connected: [true],
        left: true,
        revoked: 0,
        releasedLate: true,
    })
})
