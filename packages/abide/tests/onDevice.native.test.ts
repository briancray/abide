// 44.141, 44.144, 44.148, 44.149 — THE ON-DEVICE MODEL ITSELF, asked through the program a built `.app`
// carries, signed as the app is. The model's words differ between runs, so what is held is the calls it
// makes and what it is told of them. `onDevice.test.ts` holds the agent over it.

import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { ON_DEVICE_HELPER } from '#server/onDeviceHelper.ts'

import { nativeBuild, removeWorkspaces, workspace } from './nativeBuild.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

// Apple's SDK for the model is macOS 27's.
const BUILDS =
    process.platform === 'darwin' &&
    process.arch === 'arm64' &&
    Number.parseInt(
        (await spawned(['xcrun', '--sdk', 'macosx', '--show-sdk-version']))
            .stdout,
        10,
    ) >= 27

afterAll(async () => {
    await removeWorkspaces()
    removeTemporaryModules()
})

type Said = {
    type: string
    id: string
    name: string
    input: Record<string, unknown>
    text: string
    kind: string
    message: string
}

const TITLES = [
    {
        // A dash, as a route holding one gives its handler's tool.
        name: 'get_titles_find-title',
        description: 'Finds a title by name, with its id.',
        inputSchema: {
            type: 'object',
            properties: { words: { type: 'string' } },
            required: ['words'],
        },
    },
    {
        name: 'post_titles_tag',
        description: 'Puts tags on one title, by the id find-title gave.',
        inputSchema: {
            type: 'object',
            properties: {
                id: { type: 'integer' },
                tags: { type: 'array', items: { $ref: '#/$defs/tag' } },
                note: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            },
            required: ['id', 'tags'],
            $defs: { tag: { type: 'string', enum: ['favorite', 'rewatch'] } },
        },
    },
]

/** What `helper` says of `turn`, each call answered by `answer`. */
async function turnOf(
    helper: string,
    turn: Record<string, unknown>,
    answer: (call: Said) => string = () => '',
): Promise<Said[]> {
    const child = Bun.spawn([helper], {
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'ignore',
    })
    const send = (line: unknown): void => {
        child.stdin.write(`${JSON.stringify(line)}\n`)
        child.stdin.flush()
    }
    send({ instructions: '', tools: [], history: [], ...turn })
    const said: Said[] = []
    let buffered = ''
    const decoder = new TextDecoder()
    for await (const chunk of child.stdout) {
        buffered += decoder.decode(chunk, { stream: true })
        const lines = buffered.split('\n')
        buffered = lines.pop() as string
        for (const line of lines) {
            const each = JSON.parse(line) as Said
            said.push(each)
            if (each.type === 'call') send({ id: each.id, text: answer(each) })
        }
    }
    return said
}

test.skipIf(!BUILDS)(
    'a built app carries the program, signed, and the model calls the tools it is handed — 44.141, 44.144, 44.148, 44.149',
    async () => {
        const app = temporaryModule({
            'package.json': JSON.stringify({
                name: 'on-device',
                version: '1.0.0',
                type: 'module',
            }),
            'src/index.abide': '<main>titles</main>',
            'src/ask.rpc.ts': `import { agent, assistant, type AssistantMessage, rpc } from '@abide/abide/server'

export default rpc.POST(async function* ({ messages }: { messages: AssistantMessage[] }) {
    yield* assistant(messages, agent.onDevice({ systemPrompt: 'Be brief.' }))
}, { publish: { mcp: false } })
`,
        })
        const out = `${await workspace()}/macos/on-device.app`
        const built = await nativeBuild(app, out)
        expect(built.stderr).not.toContain('error')
        expect(built.exitCode).toBe(0)
        const helper = `${out}/Contents/Frameworks/${ON_DEVICE_HELPER}`
        for (const code of [helper, out])
            expect(
                (await spawned(['codesign', '--verify', '--strict', code]))
                    .exitCode,
            ).toBe(0)

        const instructions =
            'You manage a library of titles with the tools. Find a title first to get its id.'
        const said = await turnOf(
            helper,
            {
                instructions,
                tools: TITLES,
                prompt: 'Tag Aliens as a favorite',
            },
            ({ name }) =>
                name === 'get_titles_find-title'
                    ? 'id\ttitle\n21\tAliens (1986)'
                    : 'Tagged.',
        )
        // A Mac the model is not turned on for says so, and has nothing more to show.
        if (said[0]?.kind === 'unavailable') return
        const calls = said.filter((each) => each.type === 'call')
        expect(calls.map(({ name }) => name)).toEqual([
            'get_titles_find-title',
            'post_titles_tag',
        ])
        expect(calls[1]?.input).toMatchObject({ id: 21, tags: ['favorite'] })
        expect(said.at(-1)?.type).toBe('end')

        // The conversation before is the model's own: the id comes from an earlier call's answer.
        const next = await turnOf(helper, {
            instructions,
            tools: TITLES,
            history: [
                { type: 'prompt', text: 'Do I have Aliens?' },
                {
                    type: 'call',
                    id: 't1',
                    name: 'get_titles_find-title',
                    input: '{"words":"Aliens"}',
                },
                {
                    type: 'result',
                    id: 't1',
                    name: 'get_titles_find-title',
                    text: 'id\ttitle\n21\tAliens (1986)',
                },
                { type: 'response', text: 'Yes, Aliens (1986).' },
            ],
            prompt: 'Tag it as rewatch',
        })
        expect(
            next.findLast(
                (each) =>
                    each.type === 'call' && each.name === 'post_titles_tag',
            )?.input,
        ).toMatchObject({ id: 21, tags: ['rewatch'] })

        // 44.148 — more than it holds is said, and names the tools where they are what fills it.
        const [full] = await turnOf(helper, {
            instructions: 'A title is a film. '.repeat(3000),
            prompt: 'hello',
        })
        expect(full).toMatchObject({ type: 'fail', kind: 'full' })
        expect(full?.message).toContain('instructions and tools take')
    },
)
