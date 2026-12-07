import { expect, spyOn, test } from 'bun:test'

import { mount } from '@abide/harness/abide'

import SaveAFile from './SaveAFile.abide'

// 53.90 — THE PRESS SAVES THE TEXT AS A FILE UNDER ITS NAME, as a click on a link carrying that
// `download` would, written as its type. THE REVERT: save under no name — `saved` is `['']`.
test('the text is saved as a CSV under its name', async () => {
    using _save = await mount(SaveAFile({}))
    const saved: string[] = []
    const click = spyOn(
        HTMLAnchorElement.prototype,
        'click',
    ).mockImplementation(function (this: HTMLAnchorElement) {
        saved.push(this.download)
    })
    const made = spyOn(URL, 'createObjectURL')
    ;(document.querySelector('button') as HTMLButtonElement).click()
    click.mockRestore()
    expect(saved).toEqual(['items.csv'])
    const blob = made.mock.calls[0]?.[0] as Blob
    made.mockRestore()
    expect(blob.type).toStartWith('text/csv')
    expect(await blob.text()).toBe('item,count\nItem 1,1\nItem 2,2')
})
