import { pagesImported } from './pagesImported.ts'
import { SITE } from './SITE.ts'
import { STARTERS } from './STARTERS.ts'

// THE STARTER AS IT WAS SCAFFOLDED (`scripts/starter.ts`): every file of it, and every address it
// answers with the file answering, as `abide routes` printed them beside its build.
const STARTERS_DIRECTORY = new URL('../../.starters/', import.meta.url).pathname
// What a build, a run and an install leave beside the files, none of it the app's.
const LEFT_BESIDE = /^(?:\.abide|\.data|node_modules)\//
const ROUTE_LINE = /^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)\s+(\S+)$/

// What a `.abide` writes that a page of `.abide` files documents.
const CONSTRUCTS: [RegExp, string][] = [
    [/<script server>/, '/abide-files/blocks'],
    [/\{#(?:if|for|try)\b/, '/abide-files/control-flow'],
    [/\bbind:/, '/abide-files/binding'],
    [/<head>/, '/abide-files/head'],
    [/import \w+ from '[^']+\.abide'/, '/abide-files/components'],
]
const NAV_OF = new Map<string, string>()
for (const group of SITE)
    for (const page of group.pages) NAV_OF.set(page.route, page.nav)

/** The pages that teach what `text`, a file of the starter, uses: its abide names, then its constructs. */
function learnedFrom(
    name: string,
    text: string,
): { route: string; nav: string }[] {
    const routes: string[] = []
    for (const page of pagesImported(text))
        if (!routes.includes(page.route)) routes.push(page.route)
    if (name.endsWith('.abide'))
        for (const [construct, route] of CONSTRUCTS)
            if (construct.test(text) && !routes.includes(route))
                routes.push(route)
    const learned: { route: string; nav: string }[] = []
    for (const route of routes)
        learned.push({ route, nav: NAV_OF.get(route) ?? route })
    return learned
}

/** An editor's order: segment by segment, a directory's files ahead of the directories in it. */
function treeOrder(one: string, two: string): number {
    const left = one.split('/')
    const right = two.split('/')
    for (let at = 0; ; at += 1) {
        const leftFile = at === left.length - 1
        const rightFile = at === right.length - 1
        if (left[at] !== right[at] || leftFile || rightFile) {
            if (leftFile !== rightFile) return leftFile ? -1 : 1
            return (left[at] as string).localeCompare(right[at] as string)
        }
    }
}

/** Every file of the starter `name` names, in an editor's order, each with the addresses it answers and the pages that teach it. */
export async function starterFiles({ name: which }: { name: string }) {
    // Only a starter the home page runs: the name is a directory read off the disk.
    if (!STARTERS.some((one) => one.name === which))
        throw new Error(`docs: ${which} is not a starter`)
    const STARTER = `${STARTERS_DIRECTORY}${which}/`
    const addresses = new Map<string, { method: string; address: string }[]>()
    const printed = await Bun.file(`${STARTER}.abide/routes.txt`).text()
    for (const line of printed.split('\n')) {
        const row = ROUTE_LINE.exec(line.trim())
        if (row === null) continue
        const file = `src/${row[3]}`
        const answering = addresses.get(file) ?? []
        answering.push({ method: row[1] as string, address: row[2] as string })
        addresses.set(file, answering)
    }
    const files: {
        name: string
        text: string
        addresses: { method: string; address: string }[]
        learn: { route: string; nav: string }[]
    }[] = []
    for (const name of new Bun.Glob('**/*').scanSync({
        cwd: STARTER,
        dot: true,
    })) {
        if (LEFT_BESIDE.test(name)) continue
        const text = await Bun.file(`${STARTER}${name}`).text()
        files.push({
            name,
            text,
            addresses: addresses.get(name) ?? [],
            learn: learnedFrom(name, text),
        })
    }
    files.sort((one, two) => treeOrder(one.name, two.name))
    return files
}
