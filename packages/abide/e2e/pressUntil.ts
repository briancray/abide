import type { Page } from '@playwright/test'

/**
 * Presses `selector` until the press is heard: one before hydration lands on markup with no handler.
 *
 * Not `hydrate.spec.ts`'s: it asserts on the first press that does anything, and waits between none.
 */
export async function pressUntil(
    page: Page,
    selector: string,
    heard: () => Promise<boolean>,
): Promise<void> {
    for (let tries = 0; tries < 100 && !(await heard()); tries += 1) {
        await page.click(selector)
        await page.waitForTimeout(50)
    }
}
