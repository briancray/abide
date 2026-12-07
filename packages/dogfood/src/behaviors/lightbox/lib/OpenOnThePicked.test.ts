import { expect, test } from 'bun:test'

import { flushSync } from '@abide/abide'
import { mount } from '@abide/harness/abide'

import OpenOnThePicked from './OpenOnThePicked.abide'

const dialog = () => document.querySelector('dialog') as HTMLDialogElement
const showing = () =>
    dialog().querySelector('[data-current]')?.textContent?.trim()
const press = (key: string) => {
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    flushSync()
}

// 50.65-50.67 — `show` OPENS THE DIALOG ON THE ITEM PICKED, AND ITS ARROW KEYS STEP THE CAROUSEL.
// THE REVERT: drop the `hotkeys` the lightbox spreads on its dialog, and ArrowRight leaves Canyon
// showing where Meadow is.
test('a photo picked opens the lightbox on it, and the arrows step it — 50.65, 50.66, 50.67', async () => {
    using _viewer = await mount(OpenOnThePicked({}))
    expect(dialog().open).toBe(false)
    for (const button of document.querySelectorAll('.photos button'))
        if (button.textContent?.trim() === 'Canyon')
            (button as HTMLButtonElement).click()
    flushSync()
    expect(dialog().open).toBe(true)
    expect(showing()).toBe('Canyon')
    press('ArrowRight')
    expect(showing()).toBe('Meadow')
    press('ArrowLeft')
    expect(showing()).toBe('Canyon')
})
