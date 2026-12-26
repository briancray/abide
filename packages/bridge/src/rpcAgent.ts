// AN AGENT SPOKEN TO IN JSON-RPC, RUN A TURN AT A TIME, whichever it is: what ends a turn, what its process may
// be handed another after, and the ending of it. What an agent is asked and what it says are its driver's.

import type { AgentOptions, AgentProcess, Launch } from './agent.ts'
import { AGENTS } from './AGENTS.ts'
import { machineServer } from './machineServer.ts'
import { promptBlocks, type PromptWriter } from './promptBlocks.ts'
import { RpcProcess } from './RpcProcess.ts'
import { scratchDirectory } from './scratchDirectory.ts'
import { StreamedAnswer } from './StreamedAnswer.ts'

/** The agent as its driver holds it, whose turns run on the session `open` starts. */
export function rpcAgent<Session extends { model: string }>(
    launch: Launch,
    mcpUrl: string,
    { agent, full }: AgentOptions,
    driver: {
        prompt: PromptWriter
        /** Starts it, by `spawn`, and its session: once, by the first turn, whose tools are asked of the site as that turn's. */
        open: () => Promise<Session>
        /** Asks `blocks` of it. The turn is over once `finish` is called, or either throws. */
        ask: (session: Session, blocks: unknown[]) => Promise<void>
    },
) {
    const { directory, remove, removeNow } = scratchDirectory()
    const machine =
        full || launch.grant.mcp.length === 0
            ? undefined
            : machineServer(launch, mcpUrl)
    let rpc: RpcProcess | undefined
    let session: Session | undefined
    let answer: StreamedAnswer | undefined
    // What the turn being run waits on, or `undefined` between two: nothing else awaits its rejection.
    let over: PromiseWithResolvers<void> | undefined
    let settled = false
    let ended = false
    let ranOwn = false
    const fail = (thrown: unknown): void => over?.reject(thrown)
    const finish = (stopReason: string): void => {
        answer?.end(stopReason)
        answer = undefined
        over?.resolve()
    }
    const stop = (): void => {
        settled = false
        ended = true
        rpc?.kill()
    }
    const running: AgentProcess = {
        async turn(prompt, signal, report) {
            settled = true
            signal.addEventListener('abort', stop, { once: true })
            if (signal.aborted) stop()
            try {
                const blocks = prompt.flatMap((block) =>
                    promptBlocks(block, driver.prompt),
                )
                session ??= await driver.open()
                answer = new StreamedAnswer(
                    report,
                    session.model,
                    launch.maxTurns,
                )
                over = Promise.withResolvers()
                driver.ask(session, blocks).catch(fail)
                await over.promise
            } catch (thrown) {
                settled = false
                if (!signal.aborted) throw thrown
            } finally {
                answer = over = undefined
                signal.removeEventListener('abort', stop)
            }
        },
        reusable: () => rpc?.alive === true && settled && !ranOwn,
        endInput() {
            // It ends with `end`: its input closed, the agent drops the turn it is running.
        },
        endNow() {
            stop()
            machine?.close()
            removeNow()
        },
        async end() {
            stop()
            machine?.close()
            await rpc?.ended
            await remove()
        },
    }
    return {
        running,
        directory,
        /** Where the visitor's own MCP tools are served, for a site given any. */
        machineUrl: machine?.url,
        /** The turn's answer as it is written, or `undefined` between two. */
        answer: () => answer,
        spawn(command: string[], cwd: string): RpcProcess {
            if (ended) throw new Error('The turn was ended.')
            rpc = new RpcProcess(command, cwd)
            void rpc.ended.then(fail)
            return rpc
        },
        /**
         * Reports the call `id`, answering whether it may run: made by the last run the turn may take, it
         * ends the turn unanswered, and asked for next it is no turn's to run. 44.11.
         */
        begin(id: string, name: string, input: unknown): boolean {
            if (answer === undefined) return false
            answer.call(id, name, input)
            if (!answer.isLast()) return true
            finish('tool_use')
            stop()
            return false
        },
        /** Something but a tool of the site's ran, which may have left something running. 44.121. */
        leftRunning(): void {
            ranOwn = true
        },
        /** Ends the turn, and the agent: held to the site's tools, it ran `name`, one of its own. 44.15. */
        broke(name: string): void {
            fail(
                new Error(
                    `${AGENTS[agent.name].label} ran ${name}, which this site was not given.`,
                ),
            )
            stop()
        },
        finish,
        fail,
    }
}
