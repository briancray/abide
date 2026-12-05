// 56.24-56.28 — A VALUE EDITED WHERE IT STANDS: shown as text that a press or Enter turns into a field,
// Enter or leaving saving it and Escape putting it back, as parts an app spreads onto a button and an
// input of its own. While a save is in flight the field waits, disabled; a save that fails keeps it
// open with the failure's message, as a prompt's `run` does (50.45).

import { messageOf } from './messageOf.ts'
import { type Bindable, bindable } from './reactive/bindable.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import { isThenable } from './reactive/isThenable.ts'

/** The value, and what saves an edit of it. */
export type InlineEditOptions = {
    /** The value shown and edited: a `Reactive` to read and write it. Held by the parts, and handed back as `value`, where none is given. */
    value?: Bindable<string> | undefined
    /** Saves the text an edit ends with, before `value` takes it; a promise it hands back is waited on, and its rejection keeps the field open. */
    save?: ((text: string) => unknown) | undefined
}

/** The parts `inlineEdit` hands back: `<button {...name.view}>`, `<input {...name.input}>`. */
export type InlineEdit = {
    /** The text shown while not editing: a button that starts an edit. */
    readonly view: {
        readonly type: 'button'
        readonly 'data-inline-edit-view': ''
        readonly hidden: boolean
        readonly onclick: () => void
        readonly 'bind:element': (element: HTMLElement) => () => void
    }
    /** The field shown while editing. */
    readonly input: {
        readonly 'data-inline-edit-input': ''
        readonly hidden: boolean
        readonly disabled: boolean
        readonly 'aria-busy': 'true' | undefined
        readonly 'aria-invalid': 'true' | undefined
        readonly value: string
        readonly 'bind:element': (element: HTMLInputElement) => () => void
        readonly onkeydown: (event: KeyboardEvent) => void
        readonly onblur: (event: FocusEvent) => void
    }
    /** Whether it is being edited; written, it starts or ends one without saving. */
    readonly editing: Reactive<boolean>
    /** The value — the `value` it was handed, or one of its own. */
    readonly value: Reactive<string>
    /** Whether a save is in flight. */
    get busy(): boolean
    /** The message of the save that failed last, while the edit it failed stays open. */
    get error(): string | undefined
}

/** A value shown as a button that turns into a field, saving on Enter and leaving, undone by Escape. */
export function inlineEdit(options: InlineEditOptions = {}): InlineEdit {
    const value = bindable(options.value) ?? reactive('')
    const editing = reactive(false)
    const busy = reactive(false)
    const error = reactive<string | undefined>(undefined)
    let view: HTMLElement | undefined

    // 56.27 — focus goes back to what started the edit, once the button stands again.
    const finish = (): void => {
        editing.set(false)
        error.set(undefined)
        queueMicrotask(() => view?.focus())
    }
    // 56.25, 56.26
    const commit = async (text: string): Promise<void> => {
        if (busy.peek() || !editing.peek()) return
        if (text === value.peek()) return finish()
        busy.set(true)
        try {
            const saved = options.save?.(text)
            if (isThenable(saved)) await saved
            // 49.19 — a refused write leaves the edit open, as it stood.
            if (value.set(text) === undefined) finish()
        } catch (failure) {
            error.set(messageOf(failure))
        } finally {
            busy.set(false)
        }
    }

    return {
        // 56.24
        view: {
            type: 'button',
            'data-inline-edit-view': '',
            get hidden() {
                return editing.get()
            },
            onclick: () => {
                error.set(undefined)
                editing.set(true)
            },
            'bind:element': (element: HTMLElement) => {
                view = element
                return () => {
                    if (view === element) view = undefined
                }
            },
        },
        input: {
            'data-inline-edit-input': '',
            get hidden() {
                return !editing.get()
            },
            get disabled() {
                return busy.get()
            },
            get 'aria-busy'() {
                return busy.get() ? 'true' : undefined
            },
            get 'aria-invalid'() {
                return error.get() === undefined ? undefined : 'true'
            },
            get value() {
                return value.get()
            },
            'bind:element': (element: HTMLInputElement) => {
                // 56.24 — the field starts from the value, selected, each time an edit begins. The
                // spread writes the property only where the value moved (32.113), and Escape leaves
                // what was typed in a field whose value never did.
                const started = (): void => {
                    if (!editing.peek()) return
                    const text = value.peek() ?? ''
                    if (element.value !== text) element.value = text
                    element.focus()
                    element.select()
                }
                return editing.watch(() => queueMicrotask(started))
            },
            onkeydown: (event: KeyboardEvent) => {
                if (event.isComposing) return
                if (event.key === 'Enter') {
                    event.preventDefault()
                    void commit((event.currentTarget as HTMLInputElement).value)
                } else if (event.key === 'Escape') {
                    // 56.27
                    event.preventDefault()
                    finish()
                }
            },
            onblur: (event: FocusEvent) => {
                if (!busy.peek() && error.peek() === undefined)
                    void commit((event.currentTarget as HTMLInputElement).value)
            },
        },
        editing,
        value,
        get busy() {
            return busy.get()
        },
        get error() {
            return error.get()
        },
    }
}
