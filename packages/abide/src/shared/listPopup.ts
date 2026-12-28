import type { PlaceOptions } from './place.ts'
import { popoverOn } from './popover.ts'
import { type Reactive, reactive } from './reactive/index.ts'
import type { Disposer } from './reactive/watch.ts'
import { reactiveOver } from './reactiveOver.ts'

/**
 * The popup a field opens its list in, as `select` and `combobox` share it: what the `field` says of
 * the list while it is open, the `open` that renders the popup, and the `popup` itself, opened in
 * the top layer against the field. Focus stays in the field, which names the active option.
 */
export function listPopup<Field extends HTMLElement>(
    open: Reactive<boolean>,
    write: (next: boolean) => void,
    listId: string,
    activeId: () => string | undefined,
    options: PlaceOptions,
) {
    // What the open list is placed against.
    const field = reactive<Field | undefined>(undefined)
    return {
        field: {
            get 'aria-expanded'(): 'true' | 'false' {
                return open.get() ? 'true' : 'false'
            },
            // 49.17
            get 'data-open'(): '' | undefined {
                return open.get() ? '' : undefined
            },
            get 'aria-controls'(): string | undefined {
                return open.get() ? listId : undefined
            },
            get 'aria-activedescendant'(): string | undefined {
                return open.get() ? activeId() : undefined
            },
            'bind:element': (element: Field): Disposer => {
                field.set(element)
                return () => field.set(undefined)
            },
        },
        // The list is open for the popup once there is a field to open it against.
        open: reactiveOver(
            () => open.get() && field.get() !== undefined,
            write,
        ),
        popup: {
            popover: 'manual',
            onmousedown: (event: MouseEvent) => event.preventDefault(),
            'bind:element': (element: Element): Disposer =>
                popoverOn(field.peek() as Field, options)(element),
        },
    } as const
}
