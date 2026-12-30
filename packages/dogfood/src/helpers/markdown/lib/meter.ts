import { markdown, raw } from '@abide/abide'

export const meter = markdown.fence('meter', {
    draw: ({ value, max = 100 }: { value: number; max?: number }) =>
        raw(`<meter max="${max}" value="${value}"></meter>`),
    description: 'Shows how full something is.',
    example: { value: 40 },
})
