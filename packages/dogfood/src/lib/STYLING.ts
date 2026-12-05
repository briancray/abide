// 40.57 — WHAT A STYLESHEET SELECTS ON, per page of a headless component or an element behavior:
// each attribute its parts carry that a rule would name, as the selector naming it, what it marks, and how a stylesheet
// commonly draws it. Keyed by the page's route. `sources` are the files under `packages/abide/src`
// that write the attributes, which `styling.test.ts` holds every `data-` name of to a row.

export const STYLING: Readonly<
    Record<
        string,
        {
            sources: readonly string[]
            rows: readonly { selector: string; marks: string; styled: string }[]
        }
    >
> = {
    '/headless/tabs': {
        sources: ['shared/tabs.ts'],
        rows: [
            {
                selector: '`[data-tabs-list]`',
                marks: 'The row the tabs sit in.',
                styled: 'A flex row with a rule along its bottom edge.',
            },
            {
                selector: '`[data-tabs-tab]`',
                marks: 'One tab.',
                styled: 'A quiet button: no fill, muted text, padded.',
            },
            {
                selector: '`[data-tabs-tab][data-selected]`',
                marks: 'The tab whose panel shows; `aria-selected="true"` marks it too.',
                styled: 'Lit: full-strength text and a fill, or a line under it that joins the panel.',
            },
            {
                selector: '`[data-tabs-tab]:focus-visible`',
                marks: 'The tab the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-tabs-panel]`',
                marks: 'The panel showing the selected tab.',
                styled: 'A bordered box under the list, padded.',
            },
            {
                selector: '`[data-tabs-panel][hidden]`',
                marks: 'A panel kept for its tab while another is selected.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
        ],
    },
}
