import type { Page } from '@playwright/test'

/** The key `mod` is on the platform the page's agent names (53.3): ⌘ where it is Apple's, Ctrl elsewhere. */
export async function modOf(page: Page): Promise<'Meta' | 'Control'> {
    const apple = await page.evaluate(() =>
        /Mac|iPhone|iPad|iPod/.test(navigator.userAgent),
    )
    return apple ? 'Meta' : 'Control'
}
