import { type MenuItem, menuItem } from '@abide/abide'

import { SECTIONS, SITE } from './SITE.ts'

const plain = (text: string) => text.replaceAll('`', '')

/** The Ask menu's one item: ⌘K, which lands in the prompt (`Ask.abide`). */
export const ASK_ITEM = menuItem({ label: 'Ask Claude…', key: 'cmd+k' })

// Every primitive's page, a submenu per group, as the sidebar lists them, under its section's — the
// sections' groups share names, as their `Guides` do.
const REFERENCE: MenuItem[] = []
for (const section of SECTIONS) {
    const groups: MenuItem[] = []
    for (const group of SITE) {
        if (group.section !== section) continue
        const items: MenuItem[] = []
        for (const page of group.pages)
            items.push({ label: plain(page.nav), href: page.route })
        groups.push({ label: plain(group.group), items })
    }
    REFERENCE.push({ label: section, items: groups })
}

/** The menus the docs add to the native app's menu bar (38.88). */
export const MENUS: readonly MenuItem[] = [
    { label: 'Ask', items: [ASK_ITEM] },
    {
        label: 'Reference',
        items: [
            { label: 'Overview', key: 'cmd+shift+o', href: '/' },
            'separator',
            ...REFERENCE,
        ],
    },
    {
        label: 'Help',
        items: [
            { label: 'Rulebook', href: '/rulebook' },
            { label: 'The native app', href: '/native-app/is-native' },
        ],
    },
]
