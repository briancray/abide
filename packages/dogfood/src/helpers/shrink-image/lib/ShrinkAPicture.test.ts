import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import ShrinkAPicture from './ShrinkAPicture.abide'

const ICON = new URL('../../../public/icon.png', import.meta.url)

// 53.87, 53.88 — A PICTURE PICKED IS SHRUNK: written again as JPEG within `maxBytes`, smaller than the
// file picked. THE REVERT: read the size off the file picked rather than off what `shrinkImage`
// answers — Size reads 40.5 kB → 40.5 kB. what the JPEG weighs is the platform encoder's, so the
// test reads that it shrank rather than to which byte.
test('a picture picked is shrunk before its size is read', async () => {
    using _picture = await mount(ShrinkAPicture({}))
    const picture = new File([await Bun.file(ICON).bytes()], 'icon.png', {
        type: 'image/png',
    })
    const field = document.querySelector('input') as HTMLInputElement
    Object.defineProperty(field, 'files', { value: [picture] })
    field.dispatchEvent(new Event('change', { bubbles: true }))
    const size = () => document.querySelector('p')?.textContent ?? ''
    for (let wait = 0; wait < 50 && size() === 'Size: none'; wait += 1) {
        await Bun.sleep(20)
        flushSync()
    }
    const [before, after] = size().slice('Size: '.length).split(' → ')
    expect(picture.size).toBeGreaterThan(40_000)
    expect(before).toBe('40.5 kB')
    expect(Number.parseFloat(after ?? '')).toBeLessThan(
        Number.parseFloat(before ?? ''),
    )
    expect(after).toEndWith(' kB')
})
