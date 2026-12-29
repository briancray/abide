#!/usr/bin/env bun
// `agent.onDevice`'s program, scripted by the words asked: a word naming a tool calls it, `twice`
// calls it again once answered, and `blocked`, `full` and `off` fail as the real one does. Its answer
// is what it was handed, so a test reads that off the page.

const lines = console[Symbol.asyncIterator]()
const say = (line: unknown): void => console.log(JSON.stringify(line))
const turn = JSON.parse((await lines.next()).value as string) as {
    instructions: string
    tools: { name: string }[]
    history: unknown[]
    prompt: string
}
const KINDS: Record<string, string> = {
    blocked: 'blocked',
    full: 'full',
    off: 'unavailable',
}
const failing = KINDS[turn.prompt]
if (failing !== undefined)
    say({ type: 'fail', kind: failing, message: `it is ${turn.prompt}` })
else {
    let answered = ''
    const tool = turn.tools.find((each) =>
        turn.prompt.includes(each.name.split('_').at(-1) as string),
    )
    for (
        let made = 0;
        tool !== undefined && made < (turn.prompt.includes('twice') ? 2 : 1);
        made++
    ) {
        say({ type: 'call', id: `c${made}`, name: tool.name, input: {} })
        answered += (
            JSON.parse((await lines.next()).value as string) as {
                text: string
            }
        ).text
    }
    say({ type: 'text', text: JSON.stringify({ ...turn, answered }) })
    say({ type: 'end', input: 20, output: 5 })
}
process.exit(0)

export {}
