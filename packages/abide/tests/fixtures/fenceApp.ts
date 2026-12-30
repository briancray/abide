// AN APP WHOSE ANSWER DRAWS FENCES: `lib` its files, `page` one that starts on a fence of text alone and
// is given `written` on a press, so its components are first drawn after load.

const METRIC = `<script>
import { props, reactive } from '@abide/abide'
const { metric, from } = props<{ metric: string; from?: string; many?: number[]; onpick?: () => void }>()
let presses = reactive(0)
</script>

<button class="metric" onclick={() => (presses = presses + 1)}>{metric} {from ?? 'ever'} {presses}</button>`

const TIMELINE = `<script>
import { props } from '@abide/abide'
const { source } = props<{ source: string }>()
</script>

<ol class="timeline"><li>{source}</li></ol>`

const FENCES = `import { markdown, raw } from '@abide/abide'
import Metric from './Metric.abide'
import Timeline from './Timeline.abide'

const metric = markdown.fence('metric', {
    draw: Metric,
    description: 'Charts a metric.',
    example: { metric: 'steps' },
    check: ({ metric }) => (metric === 'none' ? 'no such metric' : undefined),
})
const timeline = markdown.fence('timeline', {
    draw: Timeline,
    description: 'Dated events.',
    example: '2026: began',
})
const steps = markdown.fence('steps', {
    draw: ({ year }: { year: number }) =>
        metric({ metric: 'steps', from: \`\${year}-01-01\` }),
})
const loud = markdown.fence('loud', {
    draw: (source: string, info) => raw(\`<b data-info="\${info}">\${source.toUpperCase()}</b>\`),
})
const held = markdown.fence('held', {
    draw: (input: { a: string; pick?: () => void }) => raw(Object.keys(input).join()),
})
export const ANSWER_FENCES = [metric, held, timeline, steps, loud, 'own']
`

const ANSWER = `<script>
import { markdown, props, raw } from '@abide/abide'
import { ANSWER_FENCES } from './ANSWER_FENCES.ts'
const { text } = props<{ text: string }>()
const answer = markdown.incremental({ source: () => text, fences: ANSWER_FENCES })
</script>

{#for block of answer.blocks key block}
    {#if block.fence?.component}
        <script>
        const Drawn = block.fence.component
        </script>
        <Drawn {...block.fence.props} />
    {:else if block.fence?.problem}
        <p class="problem">{block.fence.problem}</p>
    {:else}
        {raw(block.html)}
    {/if}
{/for}`

const lib = {
    'lib/Metric.abide': METRIC,
    'lib/Timeline.abide': TIMELINE,
    'lib/ANSWER_FENCES.ts': FENCES,
    'lib/Answer.abide': ANSWER,
}

const written = [
    'Intro',
    '```loud now\nhey\n```',
    '```metric\n{"metric":"pulse","extra":1,"onpick":"x"}\n```',
    '```steps\n{"year":2026}\n```',
    '```timeline\n2020: *a*\n```',
    '```metric\n{"from":3}\n```',
    '```metric\n{"metric":"none"}\n```',
    '```held\n{"a":"x","b":1,"pick":"y"}\n```',
].join('\n\n')

const page = `<script>
import { reactive } from '@abide/abide'
import Answer from './lib/Answer.abide'
let text = reactive('\`\`\`loud\\nhey\\n\`\`\`')
</script>

<Answer text={text} />
<button id="more" onclick={() => (text = ${JSON.stringify(written).replaceAll('`', '\\u0060')})}>more</button>`

export const fenceApp = { lib, page, written }
