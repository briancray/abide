import { afterAll, expect, test } from 'bun:test'
import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own

import { launcherIcon } from '#server/launcherIcon.ts'
import { ran } from '#server/ran.ts'

const work = `${tmpdir()}/abide-launcher-icon-${crypto.randomUUID()}`
const PNG = `${import.meta.dir}/../../dogfood/src/public/icon.png`

afterAll(() => rm(work, { recursive: true, force: true }))

// 38.79, 38.101 — THE REVERT: hand the `.icns` to `Bun.Image`; the launcher has no icon and no accent.
test.skipIf(process.platform !== 'darwin')(
    'the launcher draws its icon and accent from an .icns alone, as from the png — 38.79, 38.101',
    async () => {
        await mkdir(`${work}/png`, { recursive: true })
        await mkdir(`${work}/icns`, { recursive: true })
        await Bun.write(`${work}/png/icon.png`, Bun.file(PNG))
        await ran([
            ...['sips', '-s', 'format', 'icns', '-z', '512', '512', PNG],
            ...['--out', `${work}/icns/icon.icns`],
        ])
        const fromPng = await launcherIcon(`${work}/png`, 'macos', work)
        const fromIcns = await launcherIcon(`${work}/icns`, 'macos', work)
        expect(fromPng?.accent).toBeDefined()
        expect(fromIcns?.accent).toBeDefined()
        expect(fromIcns?.icon).toStartWith('data:image/png;base64,iVBOR')
    },
)
