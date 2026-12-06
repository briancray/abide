// THE DOCS AND THE STARTER BEHIND ONE ORIGIN: the docs app and the starter `abide scaffold` writes
// (built into `.starter` by `scripts/starter.ts`), each started as the process it is, and one server
// in front forwarding by path — HTTP and the WebSocket both, which a middleware cannot carry — so the
// home page frames the real starter, its own document, links, handlers and socket, at `/starter`.
//
// `bun scripts/front.ts [--dev] [--port N]`: under `--dev` the docs run `abide dev`, else `abide
// start`. The port is `--port`, else `PORT`, else 3131; the docs and the starter take free ones.
import type { ServerWebSocket, Subprocess } from 'bun'

const DOGFOOD = new URL('..', import.meta.url).pathname
const ABIDE = new URL('../../abide/bin/abide.ts', import.meta.url).pathname
const BELOW = '/starter'

const argv = process.argv.slice(2)
const dev = argv.includes('--dev')
const portAt = argv.indexOf('--port')
const port = Number(
    portAt === -1 ? (process.env.PORT ?? 3131) : argv[portAt + 1],
)
// The origin a reader's browser asks, and the docs' mount on it.
const appUrl = new URL(process.env.APP_URL ?? `http://localhost:${port}`)
const mount = appUrl.pathname.replace(/\/$/, '')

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
        stdout: 'inherit',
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
const starterPort = freePort()
run(
    ['bun', ABIDE, dev ? 'dev' : 'start', '--port', String(docsPort)],
    DOGFOOD,
    { ...process.env, APP_URL: appUrl.href },
)
run(
    ['bun', ABIDE, 'start', '--port', String(starterPort)],
    `${DOGFOOD}.starter`,
    // The starter is a reader's app, and is handed nothing of the docs' environment: no secret,
    // no setting, only where it answers and keeps its data, and the path its `bun` is found on.
    {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        APP_URL: `${appUrl.origin}${mount}${BELOW}`,
        APP_DATA_DIR: `${DOGFOOD}.starter/.data`,
        NODE_ENV: 'production',
    },
)

/** The process answering `pathname`: the starter below `/starter`, else the docs. */
function backendOf(pathname: string): number {
    const below = pathname.slice(mount.length)
    return below === BELOW || below.startsWith(`${BELOW}/`)
        ? starterPort
        : docsPort
}

type Piped = { backend: WebSocket; queued: (string | Uint8Array<ArrayBuffer>)[] }

// 1005 and 1006 say no code was sent, and are refused as one to send on.
const sendable = (code: number): number =>
    code === 1005 || code === 1006 ? 1000 : code

Bun.serve<Piped, never>({
    port,
    idleTimeout: 0,
    async fetch(request, server) {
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
                    protocols: protocols?.split(',').map((one) => one.trim()),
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
        if (backend === starterPort && policy !== null)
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
                typeof message === 'string' ? message : new Uint8Array(message)
            if (backend.readyState === WebSocket.OPEN) backend.send(sent)
            else queued.push(sent)
        },
        close(socket: ServerWebSocket<Piped>, code, reason) {
            socket.data.backend.close(sendable(code), reason)
        },
    },
})

console.log(`docs and starter on ${appUrl.href}`)
