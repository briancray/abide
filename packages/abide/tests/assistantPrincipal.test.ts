// 44.7 — A TOOL CALL IS ANSWERED AS THE ASKER, WHOEVER SIGNED THEM IN: a caller a rung presumed for the
// asking request alone (26.27, as `trustedIdentity` does from a proxy's header, 54.28) carries no
// cookie a tool call could re-read, and the header that named them is not carried (54.29 ignores it in
// process anyway). The call is answered as the asker's claims and caller instead.

import { afterAll, expect, test } from 'bun:test'

import { assistant, type Provider } from '../src/server/assistant.ts'
import { principal, rpc, signedIn } from '../src/server/index.ts'
import type { Middleware } from '../src/shared/Middleware.ts'
import { inMemoryApp } from './inMemoryApp.ts'

// A rung standing in for `trustedIdentity` on a request no listener received: the caller its header
// names, signed in for this request alone, and a request naming nobody passed as it came (54.30).
const presumeFromHeader: Middleware = async (next, { request }) => {
    const name = request.headers.get('x-user')
    if (name !== null) await principal.presume({ name })
    return next()
}

// A provider calling the one tool it is handed, and saying what it answered.
const callsWhoami: Provider = {
    async *run(_messages, tools) {
        const [tool] = tools.list
        const answered = await tools.call(tool?.name ?? '', {})
        const [piece] = answered.content
        yield {
            type: 'content_block_delta',
            index: 0,
            delta: {
                type: 'text_delta',
                text: piece?.type === 'text' ? piece.text : '',
            },
        }
    },
}

const app = await inMemoryApp({
    'whoami.rpc.ts': {
        default: rpc.POST(
            async () =>
                `${(await principal.resolved).name}:${principal.caller.get()}`,
            { middleware: [presumeFromHeader, signedIn], description: 'Who.' },
        ),
    },
    'ask.rpc.ts': {
        default: rpc.POST(
            async function* () {
                yield `caller:${principal.caller.get()}`
                yield* assistant(
                    [{ role: 'user', content: 'who am I?' }],
                    callsWhoami,
                    { tools: true },
                )
            },
            {
                middleware: [presumeFromHeader],
                clients: { mcp: false },
                description: 'Asks.',
            },
        ),
    },
})

afterAll(() => app.stop())

// THE REVERT: hand `toolboxOver` no presumed claims or caller (the asker's credentials alone), and the
// call is refused `signedIn`'s 401 — grace was signed in by a header the call no longer carries.
test('a tool call is answered as the asker a rung presumed, and as their caller — 44.7', async () => {
    const answer = await app.fetch(
        new Request('http://localhost/ask', {
            method: 'POST',
            headers: { 'x-user': 'grace', accept: 'application/jsonl' },
        }),
    )
    const lines = (await answer.text())
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line))
    const caller = String(lines[0]).slice('caller:'.length)
    expect(caller).not.toBe('')
    const said = lines.find(
        (line) => line?.type === 'content_block_delta',
    )?.delta.text
    expect(said).toBe(JSON.stringify(`grace:${caller}`))
})
