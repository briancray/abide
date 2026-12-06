import { SITE } from './SITE.ts'

const IMPORT = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(@abide\/[^']+)'/g

// Each page by the name it documents, a name two pages document read by the module it came from.
const PAGES_BY_NAME = new Map<string, { route: string; nav: string }[]>()
for (const group of SITE)
    for (const page of group.pages) {
        const name = /^`([^`]+)`$/.exec(page.title)?.[1]
        if (name === undefined) continue
        const pages = PAGES_BY_NAME.get(name) ?? []
        pages.push({ route: page.route, nav: page.nav })
        PAGES_BY_NAME.set(name, pages)
    }

/**
 * Each name `text` imports from abide that a page documents, with that page, in the order imported: a
 * harness name's page where it came from the harness, abide's otherwise. A type's name has none.
 */
export function pagesImported(
    text: string,
): { name: string; route: string; nav: string }[] {
    const found: { name: string; route: string; nav: string }[] = []
    for (const [, names, from] of text.matchAll(IMPORT))
        for (const part of (names as string).split(',')) {
            const name = part.trim().replace(/^type\s+/, '')
            const pages = PAGES_BY_NAME.get(name)
            if (pages === undefined || /^[A-Z]/.test(name)) continue
            const harness = (from as string).startsWith('@abide/harness')
            const page =
                pages.find(
                    (one) => one.route.startsWith('/harness/') === harness,
                ) ?? pages[0]
            if (page !== undefined) found.push({ name, ...page })
        }
    return found
}
