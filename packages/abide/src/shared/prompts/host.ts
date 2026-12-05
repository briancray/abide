// 50.6, 50.8-50.10, 50.34, 50.36, 50.45 — WHERE `prompts.confirm`, `prompts.alert` AND `prompts.prompt`
// SHOW, as parts an app spreads onto markup of its own: the queue's first prompt in a `<dialog>` over
// `dialog`'s part until it is answered — its form, the text typed where it asks for some, the error its
// `run` failed with, and its two buttons. Called from the script of the one component that shows the
// prompts; of several standing, the last shows them and the others show none.

import { dialog, type DialogParts } from '../dialog.ts'
import { messageOf } from '../messageOf.ts'
import { reactive, watch } from '../reactive/index.ts'
import type { Disposer } from '../reactive/watch.ts'
import { withPart } from '../withPart.ts'
import { asking, type Prompt, queue } from './queue.ts'

/** The prompt showing, as markup reads it: what it says and what its buttons say. */
export type ShownPrompt = Readonly<Omit<Prompt, 'resolve' | 'run'>>

/** The parts `prompts.host` hands back: `<dialog {...asked.dialog}>` holding `<form {...asked.form}>`. */
export type PromptsHost = {
    /** The `<dialog>`: `dialog`'s part, an `alertdialog` named by the prompt, with `data-danger` and `data-busy`. */
    readonly dialog: DialogParts['dialog'] & {
        readonly role: 'alertdialog'
        readonly 'data-prompts-dialog': ''
        readonly 'aria-label': string | undefined
        readonly 'data-danger': '' | undefined
        readonly 'data-busy': '' | undefined
    }
    /** The `<form method="dialog">` its buttons submit. */
    readonly form: {
        readonly method: 'dialog'
        readonly 'data-prompts-form': ''
        readonly onsubmit: (event: SubmitEvent) => Promise<void>
    }
    /** The prompt showing, or none. */
    get current(): ShownPrompt | undefined
    /** Whether it asks for text: a `prompts.prompt`, or a prompt with `mustType`. */
    get typing(): boolean
    /** Whether the prompt's `run` is in flight. */
    get busy(): boolean
    /** The prompt's title. */
    readonly title: { readonly 'data-prompts-title': '' }
    /** The prompt's body. */
    readonly body: { readonly 'data-prompts-body': '' }
    /** The label holding the text field. */
    readonly field: { readonly 'data-prompts-field': '' }
    /** The text field, holding what is typed. */
    readonly input: Readonly<Record<string, unknown>> & {
        readonly 'data-prompts-input': ''
        readonly autocomplete: 'off'
        readonly autofocus: true
        readonly 'aria-label': string | undefined
        readonly placeholder: string | undefined
        readonly oninput: (event: Event) => void
        readonly 'bind:element': (field: HTMLInputElement) => Disposer
    }
    /** What the prompt's `run` last failed with, while it shows. */
    get failed(): string | undefined
    /** The line `failed` is written in: an alert a screen reader reads out. */
    readonly error: {
        readonly role: 'alert'
        readonly 'data-prompts-error': ''
    }
    /** The confirming button, disabled until `mustType` is typed and while `run` is in flight. */
    readonly confirm: {
        readonly type: 'submit'
        readonly 'data-prompts-confirm': ''
        readonly value: 'confirm'
        readonly disabled: boolean
        readonly autofocus: boolean
    }
    /** The declining button, disabled while `run` is in flight; an alert has none to render. */
    readonly cancel: {
        readonly type: 'submit'
        readonly 'data-prompts-cancel': ''
        readonly value: 'cancel'
        readonly disabled: boolean
        readonly autofocus: boolean
    }
    /** The element holding the buttons. */
    readonly actions: { readonly 'data-prompts-actions': '' }
}

/** The `<dialog>` the queued prompts show in, as parts to spread. */
export function host(): PromptsHost {
    // 50.36 — this host, among the ones standing; the last shows the queue.
    const shows = asking.stand()
    const current = reactive(() => (shows() ? queue.get()[0] : undefined))
    // Closing writes `false` here; the queue moving on computes it again.
    const showing = reactive(() => shows() && queue.get().length > 0)
    // Each prompt starts from its own `value`; typing writes over it until the queue moves on.
    const typed = reactive(() => current.get()?.value ?? '')
    const typedRight = reactive(() => {
        const asked = current.get()?.mustType
        return (
            asked === undefined ||
            typed.get().trim().toLowerCase() === asked.trim().toLowerCase()
        )
    })
    // 50.45 — a confirm whose `run` is in flight, and what its last run failed with; each prompt starts
    // from neither. Each reads `current` alone so the queue moving on resets it, as `typed` is.
    const busy = reactive((): boolean => {
        void current.get()
        return false
    })
    const failure = reactive((): string | undefined => {
        void current.get()
        return undefined
    })

    // The first prompt off the queue, and its caller settled — where it is still the first: a withdrawn
    // prompt (50.43) is gone already, and its close answers nothing.
    const settle = (asked: Prompt, answer: string | undefined): void => {
        if (queue.peek()?.[0] !== asked) return
        queue.patch((waiting) => {
            waiting.shift()
        })
        asked.resolve(answer)
    }

    // Only the confirming button's `value` confirms; Escape, the backdrop and Cancel decline (50.8) —
    // save while `run` is in flight, when a close declines nothing the call has not answered (50.45).
    const answered = (returnValue: string): void => {
        const asked = current.peek()
        if (asked === undefined || (returnValue !== 'confirm' && busy.peek()))
            return
        settle(
            asked,
            returnValue === 'confirm' && typedRight.peek()
                ? typed.peek()
                : undefined,
        )
    }

    // 50.45 — THE CONFIRM IS A CALL: the dialog stays up while it runs, closes on its answer, and shows
    // what it failed with. The form's own close is held back, since it would answer before the call does.
    const submitted = async (event: SubmitEvent): Promise<void> => {
        const asked = current.peek()
        const submitter = event.submitter as HTMLButtonElement | null
        if (asked?.run === undefined || submitter?.value !== 'confirm') return
        event.preventDefault()
        if (busy.peek() || !typedRight.peek()) return
        const answer = typed.peek() ?? ''
        busy.set(true)
        failure.set(undefined)
        try {
            await asked.run(answer)
        } catch (thrown) {
            if (current.peek() === asked) {
                busy.set(false)
                failure.set(messageOf(thrown))
            }
            return
        }
        settle(asked, answer)
    }

    const typedInto = (event: Event): void => {
        typed.set((event.currentTarget as HTMLInputElement).value)
    }
    // The field's own value follows what is typed, which a prompt moving on starts again.
    const following = (field: HTMLInputElement) =>
        watch(() => {
            const text = typed.get() ?? ''
            if (field.value !== text) field.value = text
        })

    const shown: PromptsHost['dialog'] = withPart(
        {
            role: 'alertdialog',
            'data-prompts-dialog': '',
            get 'aria-label'() {
                return current.get()?.title ?? current.get()?.body
            },
            get 'data-danger'() {
                return current.get()?.danger ? '' : undefined
            },
            get 'data-busy'() {
                return busy.get() ? '' : undefined
            },
        } as const,

        dialog({
            open: showing,
            modal: () => current.get()?.modal ?? true,
            dismissible: () => !busy.get(),
            onclose: answered,
        }).dialog,
    )

    return {
        dialog: shown,
        form: {
            method: 'dialog',
            'data-prompts-form': '',
            onsubmit: submitted,
        },
        get current() {
            return current.get()
        },
        get busy() {
            return busy.get()
        },
        get typing() {
            const asked = current.get()
            return (
                asked !== undefined &&
                (asked.mustType !== undefined || asked.kind === 'prompt')
            )
        },
        title: { 'data-prompts-title': '' },
        body: { 'data-prompts-body': '' },
        field: { 'data-prompts-field': '' },
        // 50.83 — the prompt's own attributes first, so the ones the host keeps are its to keep.
        get input(): PromptsHost['input'] {
            const asked = current.get()
            return {
                ...asked?.input,
                'data-prompts-input': '',
                autocomplete: 'off',
                autofocus: true,
                'aria-label':
                    asked?.mustType === undefined
                        ? (asked?.title ?? asked?.body)
                        : undefined,
                placeholder: asked?.placeholder,
                oninput: typedInto,
                'bind:element': following,
            }
        },
        get failed() {
            return failure.get()
        },
        error: { role: 'alert', 'data-prompts-error': '' },
        confirm: {
            type: 'submit',
            'data-prompts-confirm': '',
            value: 'confirm',
            get disabled() {
                return !typedRight.get() || busy.get()
            },
            get autofocus() {
                return current.get()?.kind === 'alert'
            },
        },
        cancel: {
            type: 'submit',
            'data-prompts-cancel': '',
            value: 'cancel',
            get disabled() {
                return busy.get()
            },
            get autofocus() {
                const asked = current.get()
                return asked?.kind === 'confirm' && asked.mustType === undefined
            },
        },
        actions: { 'data-prompts-actions': '' },
    }
}
