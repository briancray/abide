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
    for (const [name, value] of own) {
        const standing = process.env[name]
        if (
            standing === undefined ||
            read.some((file) => file.get(name) === standing)
        )
            process.env[name] = value
    }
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
