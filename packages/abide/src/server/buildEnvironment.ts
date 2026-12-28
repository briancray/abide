import type { Build } from '#shared/BUILDS.ts'

/**
 * 27.17 — `.env.<build>` read over `.env` in that build: each line it holds set in the environment
 * where nothing named it, or where what named it was a file bun read at start (`.env`,
 * `.env.<NODE_ENV>`, `.env.local`), and never over what the process was started with. Read from
 * where bun reads `.env`, the working directory.
 */
export async function buildEnvironment(build: Build): Promise<void> {
    const own = await envFile(`.env.${build}`)
    if (own.size === 0) return
    const read = [
        await envFile('.env'),
        await envFile(`.env.${process.env.NODE_ENV ?? 'development'}`),
        await envFile('.env.local'),
    ]
    FILES.set(build, { own, read })
    setOver(build)
}

// Each build's files as last read, so `standBuild` sets them again without waiting on a read: two
// apps stopping at once would otherwise each set the environment the other had just taken back.
const FILES = new Map<
    Build,
    { own: Map<string, string>; read: Map<string, string>[] }
>()

// Every name set here: what it was set to, and what it held before any build set it.
const SET = new Map<string, { value: string; before: string | undefined }>()

function setOver(build: Build): void {
    const files = FILES.get(build)
    if (files === undefined) return
    for (const [name, value] of files.own) {
        const standing = process.env[name]
        if (
            standing === undefined ||
            files.read.some((file) => file.get(name) === standing)
        ) {
            const earlier = SET.get(name)
            SET.set(name, {
                value,
                before: earlier === undefined ? standing : earlier.before,
            })
            process.env[name] = value
        }
    }
}

// 42.28 — the apps up, in the order each was booted, and the build that stood before the first.
const UP: { build: Build }[] = []
let stoodBefore: string | undefined

/**
 * Counts an app of `build` as up, and returns what counts it down: the environment then names the
 * build, and holds the `.env.<build>` values, of the apps still up, or what stood before the first
 * where none is. 42.28.
 */
export function standBuild(build: Build): () => void {
    if (UP.length === 0) stoodBefore = process.env.ABIDE_BUILD
    const app = { build }
    UP.push(app)
    return () => {
        const at = UP.indexOf(app)
        if (at === -1) return
        UP.splice(at, 1)
        for (const [name, { value, before }] of SET)
            // A name something else has set since is no longer this file's to take back.
            if (process.env[name] === value) setVariable(name, before)
        SET.clear()
        if (stoodBefore !== undefined) setOver(stoodBefore as Build)
        for (const each of UP) setOver(each.build)
        setVariable('ABIDE_BUILD', UP.at(-1)?.build ?? stoodBefore)
    }
}

function setVariable(name: string, value: string | undefined): void {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
}

// Bun parses the files it reads at start and exposes no parser, so this reads the same lines:
// `NAME=value`, an `export ` ahead, a quoted value whole, a `#` after an unquoted one a comment.
async function envFile(name: string): Promise<Map<string, string>> {
    const values = new Map<string, string>()
    const file = Bun.file(name)
    if (!(await file.exists())) return values
    for (const line of (await file.text()).split('\n')) {
        const found = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)$/.exec(line)
        if (found === null) continue
        const raw = (found[2] as string).trim()
        const quote = raw[0]
        let value: string
        if (
            (quote === '"' || quote === "'") &&
            raw.endsWith(quote) &&
            raw.length > 1
        ) {
            value = raw.slice(1, -1)
            if (quote === '"') value = value.replaceAll('\\n', '\n')
        } else value = raw.replace(/\s+#.*$/, '')
        values.set(found[1] as string, value)
    }
    return values
}
