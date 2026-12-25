// THE DOCS AND THE STARTERS BEHIND ONE ORIGIN: the docs app and each starter `abide scaffold` writes
// (built into `.starters` by `scripts/starter.ts`), each started as the process it is, and one server
// in front forwarding by path — HTTP and the WebSocket both, which a middleware cannot carry — so the
// home page frames the real starters, their own documents, links, handlers and sockets, each at
// `/starter/<name>`.
//
// `bun scripts/front.ts [--dev] [--port N]`: under `--dev` the docs run `abide dev`, else `abide` with
// no command over the build `bun run build` wrote (38.53) — never an executable, since a page reads
// the docs' own source off disk, which an executable does not carry (38.44). Each starter runs the
// executable `abide build --web` wrote (38.271). The port is `--port`, else `PORT`, else — as
// `abide dev` and a served build choose — 3000
// and the next free one under `--dev`, 3131 otherwise. The docs and the starters take free ones
// behind it, and print nothing but what goes wrong: the address to open is the front's.
import type { ServerWebSocket, Subprocess } from 'bun'

import { STARTERS } from '../src/lib/STARTERS.ts'

const DOGFOOD = Bun.fileURLToPath(new URL('..', import.meta.url))
const ABIDE = Bun.fileURLToPath(
    new URL('../../abide/bin/abide.ts', import.meta.url),
)
const BELOW = '/starter'

const argv = process.argv.slice(2)
const dev = argv.includes('--dev')
const portAt = argv.indexOf('--port')
const asked = portAt !== -1 ? argv[portAt + 1] : process.env.PORT
// Only a port nobody named moves on past a taken one.
const scanning = asked === undefined && dev
const firstPort = Number(asked ?? (dev ? 3000 : 3131))

function freePort(): number {
    const probe = Bun.serve({ port: 0, fetch: () => new Response() })
    const free = probe.port as number
    probe.stop(true)
    return free
}

const children: Subprocess[] = []

function run(
    argv: string[],
    cwd: string,
    env: Record<string, string | undefined>,
) {
    const child = Bun.spawn(argv, {
        cwd,
        env,
        // 38.55 — no input, so the shell the docs are served under keeps serving.
        stdin: 'ignore',
        // Each prints its own banner, on a port nobody opens.
        stdout: 'ignore',
        stderr: 'inherit',
    })
    children.push(child)
    // One gone is the front gone: what it fronted is no longer whole.
    void child.exited.then((code) => {
        stopAll()
        process.exit(code ?? 1)
    })
}

function stopAll(): void {
    for (const child of children) child.kill()
}
process.on('SIGINT', () => {
    stopAll()
    process.exit(0)
})
process.on('SIGTERM', () => {
    stopAll()
    process.exit(0)
})

const docsPort = freePort()
// Each starter's own port, by its name.
const starterPorts = new Map<string, number>()
for (const { name } of STARTERS) starterPorts.set(name, freePort())

/** The process answering `pathname`: a starter below `/starter/<name>`, else the docs. */
function backendOf(pathname: string): number {
    const below = pathname.slice(mount.length)
    for (const [name, port] of starterPorts) {
        const at = `${BELOW}/${name}`
        if (below === at || below.startsWith(`${at}/`)) return port
    }
    return docsPort
}

type Piped = {
    backend: WebSocket
    queued: (string | Uint8Array<ArrayBuffer>)[]
}

// 1005 and 1006 say no code was sent, and are refused as one to send on.
const sendable = (code: number): number =>
    code === 1005 || code === 1006 ? 1000 : code

/** Settles once the process on `port` answers anything at all. */
async function answering(port: number): Promise<void> {
    for (;;) {
        try {
            await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' })
            return
        } catch {
            await Bun.sleep(100)
        }
    }
}

// A REQUEST WAITS FOR EVERY PROCESS TO ANSWER, rather than failing while they start: the front binds
// first, so a tab left open is answered by it before any has listened.
const ready = Promise.all(
    [docsPort, ...starterPorts.values()].map((port) => answering(port)),
)

const serveOn = (port: number) =>
    Bun.serve<Piped, never>({
        port,
        idleTimeout: 0,
        async fetch(request, server) {
            await ready
            const asked = new URL(request.url)
            const backend = backendOf(asked.pathname)
            if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
                const protocols = request.headers.get('sec-websocket-protocol')
                // Bun's own client takes headers, which the DOM's type does not declare: the cookie
                // and the origin the starter reads its caller and its check off.
                const socket = new WebSocket(
                    `ws://127.0.0.1:${backend}${asked.pathname}${asked.search}`,
                    {
                        headers: {
                            cookie: request.headers.get('cookie') ?? '',
                            origin: request.headers.get('origin') ?? '',
                        },
                        protocols: protocols
                            ?.split(',')
                            .map((one) => one.trim()),
                    } as unknown as string[],
                )
                const data: Piped = { backend: socket, queued: [] }
                const chosen = protocols?.split(',')[0]?.trim()
                const upgraded =
                    chosen === undefined
                        ? server.upgrade(request, { data })
                        : server.upgrade(request, {
                              data,
                              headers: { 'sec-websocket-protocol': chosen },
                          })
                return upgraded
                    ? undefined
                    : new Response('Expected a WebSocket.', { status: 400 })
            }
            const answer = await fetch(
                `http://127.0.0.1:${backend}${asked.pathname}${asked.search}`,
                {
                    method: request.method,
                    headers: request.headers,
                    body: request.body,
                    redirect: 'manual',
                },
            )
            const headers = new Headers(answer.headers)
            // `fetch` hands the body on decoded, so what said how it was encoded no longer does.
            headers.delete('content-encoding')
            headers.delete('content-length')
            // The starter's documents refuse every frame; the docs frame it on their own pages.
            const policy = headers.get('content-security-policy')
            if (backend !== docsPort && policy !== null)
                headers.set(
                    'content-security-policy',
                    policy.replace(
                        "frame-ancestors 'none'",
                        "frame-ancestors 'self'",
                    ),
                )
            return new Response(answer.body, {
                status: answer.status,
                statusText: answer.statusText,
                headers,
            })
        },
        websocket: {
            open(socket: ServerWebSocket<Piped>) {
                const { backend, queued } = socket.data
                backend.binaryType = 'arraybuffer'
                backend.addEventListener('open', () => {
                    for (const message of queued) backend.send(message)
                    queued.length = 0
                })
                backend.addEventListener('message', (event) =>
                    socket.send(event.data as string | ArrayBuffer),
                )
                backend.addEventListener('close', (event) =>
                    socket.close(sendable(event.code), event.reason),
                )
            },
            message(socket: ServerWebSocket<Piped>, message) {
                const { backend, queued } = socket.data
                const sent =
                    typeof message === 'string'
                        ? message
                        : new Uint8Array(message)
                if (backend.readyState === WebSocket.OPEN) backend.send(sent)
                else queued.push(sent)
            },
            close(socket: ServerWebSocket<Piped>, code, reason) {
                socket.data.backend.close(sendable(code), reason)
            },
        },
    })

// THE FRONT BINDS FIRST: the docs and the starter are told the address they are reached at.
let server: ReturnType<typeof serveOn> | undefined
for (let port = firstPort; server === undefined; port += 1) {
    try {
        server = serveOn(port)
    } catch (thrown) {
        if (!scanning || (thrown as { code?: string }).code !== 'EADDRINUSE')
            throw thrown
    }
}
// The origin a reader's browser asks, and the docs' mount on it.
const appUrl = new URL(
    process.env.ABIDE_URL ?? `http://localhost:${server.port}`,
)
const mount = appUrl.pathname.replace(/\/$/, '')

run(
    [
        'bun',
        ABIDE,
        ...(dev ? ['dev'] : []),
        '--web',
        '--port',
        String(docsPort),
    ],
    DOGFOOD,
    { ...process.env, ABIDE_URL: appUrl.href },
)
for (const [name, port] of starterPorts)
    run(
        [`./dist/web/${name}`, 'start', '--port', String(port)],
        `${DOGFOOD}.starters/${name}`,
        // A starter is a reader's app, and is handed nothing of the docs' environment: no secret,
        // no setting, only where it answers and keeps its data, and the path its `bun` is found on.
        {
            PATH: process.env.PATH ?? '',
            HOME: process.env.HOME ?? '',
            ABIDE_URL: `${appUrl.origin}${mount}${BELOW}/${name}`,
            // Beside the starters, not in them: a build scaffolds `.starters` fresh, and would take
            // the database a running starter holds open with it.
            ABIDE_DATA_DIR: `${DOGFOOD}.starter-data/${name}`,
            NODE_ENV: 'production',
        },
    )

let printed = `\n  docs     ${appUrl.href}\n`
for (const name of starterPorts.keys())
    printed += `  ${name.padEnd(8)} ${appUrl.origin}${mount}${BELOW}/${name}\n`
console.log(printed)
