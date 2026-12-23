// AN AGENT SPOKEN TO IN JSON-RPC, a line at a time over its stdio, as Codex's app server and an ACP agent
// both are: each may ask of the bridge as the bridge asks of it.

import { ExitedAgent } from './agent.ts'
import { disclaimed } from './disclaimed.ts'
import { messageOf } from './messageOf.ts'
import { readLines } from './readLines.ts'
import { tailOf } from './tailOf.ts'

type Message = {
    id?: number | string
    method?: string
    params?: unknown
    result?: unknown
    error?: { code?: number; message?: string; data?: unknown }
}

/** A request the agent refused, with the code it gave. */
export class RefusedRequest extends Error {
    code: number | undefined
    constructor(message: string, code: number | undefined) {
        super(message)
        this.code = code
    }
}

export class RpcProcess {
    #child: Bun.Subprocess<'pipe', 'pipe', 'pipe'>
    #waiting = new Map<
        number,
        { settle: (result: unknown) => void; fail: (thrown: unknown) => void }
    >()
    #asked = 0
    #gone: Error | undefined
    /** What the agent tells the bridge, set by what drives it. */
    onNotice: (method: string, params: unknown) => void = () => {}
    /** What the agent asks of the bridge: its answer, or a throw that refuses it. */
    onRequest: (method: string, params: unknown) => Promise<unknown> = () =>
        Promise.reject(new Error('unsupported'))
    /** Settles once the agent is gone. */
    ended: Promise<void>

    constructor(
        command: string[],
        cwd: string,
        env: Record<string, string | undefined> = { ...Bun.env },
    ) {
        const ran = disclaimed(command, env)
        const child = Bun.spawn({
            cmd: ran.cmd,
            cwd,
            env: ran.env,
            stdin: 'pipe',
            stdout: 'pipe',
            stderr: 'pipe',
        })
        this.#child = child
        const stderr = tailOf(child.stderr)
        this.ended = (async () => {
            let why = ''
            try {
                for await (const line of readLines(child.stdout))
                    if (line.trim() !== '')
                        this.#take(JSON.parse(line) as Message)
            } catch (thrown) {
                why = messageOf(thrown)
                child.kill()
            }
            const code = await child.exited
            await stderr.read
            this.#gone = new ExitedAgent(
                `${command[0]} exited ${code} with no result\n${why}${stderr.said()}`,
            )
            for (const { fail } of this.#waiting.values()) fail(this.#gone)
            this.#waiting.clear()
        })()
    }

    get alive(): boolean {
        return this.#gone === undefined && !this.#child.killed
    }

    request<Result>(method: string, params: unknown): Promise<Result> {
        const { promise, resolve, reject } = Promise.withResolvers<unknown>()
        if (this.#gone !== undefined) reject(this.#gone)
        else {
            const id = ++this.#asked
            this.#waiting.set(id, { settle: resolve, fail: reject })
            this.#send({ id, method, params })
        }
        return promise as Promise<Result>
    }

    notify(method: string, params?: unknown): void {
        this.#send({ method, params })
    }

    kill(): void {
        this.#child.kill()
    }

    #send(message: Message): void {
        try {
            this.#child.stdin.write(
                `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`,
            )
            void Promise.resolve(this.#child.stdin.flush()).catch(() => {})
        } catch {
            // Its stdin is closed because it is gone, which `ended` says to whoever waits.
        }
    }

    #take(message: Message): void {
        const { id, method, params } = message
        if (method === undefined) {
            const waiter = this.#waiting.get(id as number)
            this.#waiting.delete(id as number)
            if (message.error === undefined) waiter?.settle(message.result)
            else
                waiter?.fail(
                    new RefusedRequest(
                        message.error.message ?? 'failed',
                        message.error.code,
                    ),
                )
            return
        }
        if (id === undefined) {
            this.onNotice(method, params)
            return
        }
        void this.onRequest(method, params).then(
            (result) => this.#send({ id, result }),
            (thrown: unknown) =>
                this.#send({
                    id,
                    error: { code: -32601, message: messageOf(thrown) },
                }),
        )
    }
}
