// 40.57 — WHAT A STYLESHEET SELECTS ON, per page of a behavior or an element behavior:
// each selector a rule would name one of its parts or states by, what it marks, and how a
// stylesheet commonly draws it. Keyed by the page's route. `sources` are the files under
// `packages/abide/src` that write the attributes its markup carries — its own, and those of every
// component it is built on — and `absent` names an attribute among them its markup never carries.
// `styling.test.ts` holds each table to them.

export const STYLING: Readonly<
    Record<
        string,
        {
            sources: readonly string[]
            absent: readonly string[]
            rows: readonly { selector: string; marks: string; styled: string }[]
        }
    >
> = {
    '/behaviors/dialog': {
        sources: ['shared/dialog.ts', 'shared/dismissible.ts'],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-dialog]`',
                marks: 'The `<dialog>`.',
                styled: 'A raised box: a ground, a border, rounded corners, a shadow.',
            },
            {
                selector: '`[data-dialog][data-open]`',
                marks: 'The dialog while it shows; the `<dialog>`’s own `open` marks it too.',
                styled: 'An entrance: a fade or a short slide in.',
            },
            {
                selector: '`[data-dialog]:not(:modal)`',
                marks: 'A dialog opened beside the page, `modal: false`.',
                styled: 'A border that parts it from the page, since nothing dims behind it.',
            },
            {
                selector: '`[data-dialog]::backdrop`',
                marks: 'The layer behind a modal dialog, over the page.',
                styled: 'The page dimmed: a translucent dark ground, often a blur.',
            },
            {
                selector: '`[data-dialog-backdrop]`',
                marks: 'An element inside the dialog standing for its backdrop, where the dialog fills the viewport.',
                styled: 'Fills the dialog behind its content, with the dimmed ground `::backdrop` would have.',
            },
        ],
    },
    '/behaviors/prompts': {
        sources: [
            'shared/prompts/host.ts',
            'shared/dialog.ts',
            'shared/dismissible.ts',
        ],
        absent: [
            'data-dialog-backdrop',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-prompts-dialog]`',
                marks: 'The `<dialog>` the prompt showing is in.',
                styled: 'A raised box, centered, a fixed width.',
            },
            {
                selector: '`[data-prompts-dialog][data-open]`',
                marks: 'The dialog while a prompt shows; `dialog`’s `data-open`, as the `<dialog>`’s own `open` marks it too.',
                styled: 'A short fade in.',
            },
            {
                selector: '`[data-dialog]`',
                marks: 'The same `<dialog>`, by the name `dialog` gives it.',
                styled: 'Nothing: name the prompt’s own.',
            },
            {
                selector: '`[data-prompts-dialog][data-danger]`',
                marks: 'A prompt asked with `danger: true`: confirming loses something.',
                styled: 'A warning color on the confirming button, or the dialog’s edge.',
            },
            {
                selector: '`[data-prompts-dialog][data-busy]`',
                marks: 'The prompt while its `run` is in flight.',
                styled: 'A wait cursor, or a spinner on the confirming button.',
            },
            {
                selector: '`[data-prompts-dialog]::backdrop`',
                marks: 'The layer behind a modal prompt, over the page.',
                styled: 'The page dimmed: a translucent dark ground.',
            },
            {
                selector: '`[data-prompts-form]`',
                marks: 'The form its buttons submit.',
                styled: 'A column of the prompt’s lines, a gap between them.',
            },
            {
                selector: '`[data-prompts-title]`',
                marks: 'The prompt’s heading.',
                styled: 'A heading: larger, heavier text.',
            },
            {
                selector: '`[data-prompts-body]`',
                marks: 'The question or the message.',
                styled: 'Body text.',
            },
            {
                selector: '`[data-prompts-field]`',
                marks: 'The label holding the text field, where the prompt asks for text.',
                styled: 'A column: its words over the field.',
            },
            {
                selector: '`[data-prompts-input]`',
                marks: 'The text field.',
                styled: 'A full-width field.',
            },
            {
                selector: '`[data-prompts-error]`',
                marks: 'What the prompt’s `run` failed with.',
                styled: 'Text in the error color.',
            },
            {
                selector: '`[data-prompts-actions]`',
                marks: 'The row the two buttons sit in.',
                styled: 'A flex row at the end of the form, a gap between the buttons.',
            },
            {
                selector: '`[data-prompts-confirm]`',
                marks: 'The confirming button.',
                styled: 'The primary button: a filled ground.',
            },
            {
                selector: '`[data-prompts-confirm]:disabled`',
                marks: 'The confirming button until `mustType` is typed, and while `run` is in flight.',
                styled: 'Faded, with a `not-allowed` cursor.',
            },
            {
                selector: '`[data-prompts-cancel]`',
                marks: 'The declining button; an alert has none.',
                styled: 'A quiet button: no fill.',
            },
        ],
    },
    '/behaviors/notices': {
        sources: ['shared/notices.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-notices-region]`',
                marks: 'The live region the notices show in.',
                styled: 'A column of notices, a gap between them: a banner across the top, or a stack in a corner.',
            },
            {
                selector: '`[data-notices-notice]`',
                marks: 'One notice.',
                styled: 'A row of its text and its buttons, on a raised ground with a border.',
            },
            {
                selector: '`[data-notices-notice][data-tone]`',
                marks: 'A notice’s tone: `info`, `success` or `error`.',
                styled: 'The tone’s color on the notice’s border or edge.',
            },
            {
                selector: '`[data-notices-text]`',
                marks: 'What the notice says.',
                styled: 'Grows to fill the row, pushing its buttons to the end.',
            },
            {
                selector: '`[data-notices-action]`',
                marks: 'The button a notice offers, where it offers one.',
                styled: 'A text button in the accent color.',
            },
            {
                selector: '`[data-notices-close]`',
                marks: 'The button that dismisses the notice.',
                styled: 'A small quiet button, often a `×`.',
            },
        ],
    },
    '/behaviors/toasts': {
        sources: ['shared/notices.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-notices-region]`',
                marks: 'The live region the toasts show in.',
                styled: 'A fixed column in a corner of the viewport, a gap between toasts.',
            },
            {
                selector: '`[data-notices-notice]`',
                marks: 'One toast.',
                styled: 'A row of its text and its buttons, on a raised ground with a border and a shadow.',
            },
            {
                selector: '`[data-notices-notice][data-tone]`',
                marks: 'A toast’s tone: `info`, `success` or `error`.',
                styled: 'The tone’s color on the toast’s border or edge.',
            },
            {
                selector: '`[data-notices-text]`',
                marks: 'What the toast says.',
                styled: 'Grows to fill the row, pushing its buttons to the end.',
            },
            {
                selector: '`[data-notices-action]`',
                marks: 'The button a toast offers, an undo or a retry.',
                styled: 'A text button in the accent color.',
            },
            {
                selector: '`[data-notices-close]`',
                marks: 'The button that dismisses the toast.',
                styled: 'A small quiet button, often a `×`.',
            },
        ],
    },
    '/behaviors/announce': {
        sources: ['shared/announce.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-announce-polite]`',
                marks: 'The polite live region, `role="status"`.',
                styled: 'Visually hidden, as `sr-only` does: read out, never drawn.',
            },
            {
                selector: '`[data-announce-assertive]`',
                marks: 'The assertive live region, `role="alert"`.',
                styled: 'Visually hidden, as `sr-only` does: read out, never drawn.',
            },
        ],
    },
    '/behaviors/tooltip': {
        sources: [
            'shared/tooltip/tip.ts',
            'shared/tooltip/host.ts',
            'shared/anchored.ts',
            'shared/dismissible.ts',
        ],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-tooltip-anchor]`',
                marks: 'An element with a hint.',
                styled: 'A dotted underline, or `cursor: help`.',
            },
            {
                selector: '`[data-tooltip-hint]`',
                marks: 'The popover every hint shows in.',
                styled: 'A small raised box: a ground, a border, small text, a capped width.',
            },
            {
                selector: '`[data-tooltip-hint][data-open]`',
                marks: 'The popover while a hint shows.',
                styled: 'A short fade in.',
            },
            {
                selector: '`[data-tooltip-hint][data-side]`',
                marks: 'The side of its anchor it took: `top`, `bottom`, `left` or `right`.',
                styled: 'An arrow on the opposite edge, pointing at the anchor.',
            },
        ],
    },
    '/behaviors/menu': {
        sources: [
            'shared/menu.ts',
            'shared/anchored.ts',
            'shared/popover.ts',
            'shared/dismissible.ts',
        ],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-menu-trigger]`',
                marks: 'The button that opens the menu.',
                styled: 'A button, often with a chevron after its label.',
            },
            {
                selector: '`[data-menu-trigger][data-open]`',
                marks: 'The trigger while its menu is open; `aria-expanded="true"` marks it too.',
                styled: 'Pressed: a filled ground, the chevron turned.',
            },
            {
                selector: '`[data-popover-trigger]`',
                marks: 'The same trigger, by the name `popover` gives it.',
                styled: 'Nothing: name the menu’s own.',
            },
            {
                selector: '`[data-menu-anchor]`',
                marks: 'An element the menu is placed against that does not open it.',
                styled: 'Nothing of its own.',
            },
            {
                selector: '`[data-popover-anchor]`',
                marks: 'The same anchor, by the name `popover` gives it; it carries `data-open` while the menu is open.',
                styled: 'Nothing: name the menu’s own.',
            },
            {
                selector: '`[data-menu]`',
                marks: 'The menu, a popover.',
                styled: 'A raised sheet: a column of items, a border, a shadow.',
            },
            {
                selector: '`[data-menu][data-open]`',
                marks: 'The menu while it is open.',
                styled: 'Its `display`, set here: one set on `[data-menu]` alone draws a shut menu.',
            },
            {
                selector: '`[data-popover]`',
                marks: 'The same menu, by the name `popover` gives it.',
                styled: 'Nothing: name the menu’s own.',
            },
            {
                selector: '`[data-menu][data-side]`',
                marks: 'The side of its trigger it opened on: `top`, `bottom`, `left` or `right`.',
                styled: 'An entrance sliding in from that side.',
            },
            {
                selector: '`[data-menu][data-from]`',
                marks: 'A menu a group switched to, and the side the one it left stands on: `start` or `end`.',
                styled: 'Slides in from that side.',
            },
            {
                selector: '`[data-menu][data-to]`',
                marks: 'A menu a group switched away from, and the side the next stands on: `start` or `end`.',
                styled: 'Slides out toward that side.',
            },
            {
                selector: '`[data-menu-item]`',
                marks: 'One item.',
                styled: 'A full-width row, padded, its text at the start.',
            },
            {
                selector: '`[data-menu-item]:focus`',
                marks: 'The item focus is on, which the arrow keys move.',
                styled: 'Lit: a tinted ground.',
            },
            {
                selector: '`[data-menu-item][data-open]`',
                marks: 'An item whose submenu is open: it is the submenu’s trigger too.',
                styled: 'Lit as the focused item is, so the path to the submenu shows.',
            },
            {
                selector: '`[data-menu-item]:disabled`',
                marks: 'An item that cannot be picked; the keys pass over it.',
                styled: 'Faded.',
            },
        ],
    },
    '/behaviors/toolbar': {
        sources: ['shared/toolbar.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-toolbar]`',
                marks: 'The bar, a `toolbar` or a `menubar`.',
                styled: 'A flex row of controls, a small gap between them.',
            },
            {
                selector: '`[data-toolbar][aria-orientation="vertical"]`',
                marks: 'A bar that runs down rather than across.',
                styled: 'A flex column.',
            },
            {
                selector: '`[data-toolbar-item]`',
                marks: 'One control in the bar.',
                styled: 'A quiet button, the same size as its neighbors.',
            },
            {
                selector: '`[data-toolbar-item]:focus-visible`',
                marks: 'The control the arrow keys are on.',
                styled: 'An outline ring.',
            },
        ],
    },
    '/behaviors/popover': {
        sources: [
            'shared/popover.ts',
            'shared/anchored.ts',
            'shared/dismissible.ts',
        ],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-popover-trigger]`',
                marks: 'The button that opens and closes the popover.',
                styled: 'A button.',
            },
            {
                selector: '`[data-popover-trigger][data-open]`',
                marks: 'The trigger while its popover shows; `aria-expanded="true"` marks it too.',
                styled: 'Pressed: a filled ground.',
            },
            {
                selector: '`[data-popover-anchor]`',
                marks: 'An element the popover is placed against that does not open it.',
                styled: 'Nothing of its own.',
            },
            {
                selector: '`[data-popover-anchor][data-open]`',
                marks: 'The anchor while its popover shows; `aria-expanded="true"` marks it too.',
                styled: 'A field joined to the list under it: its lower corners square.',
            },
            {
                selector: '`[data-popover]`',
                marks: 'The popover.',
                styled: 'A raised panel: a ground, a border, a shadow, no margin.',
            },
            {
                selector: '`[data-popover][data-open]`',
                marks: 'The popover while it shows.',
                styled: 'A short fade in.',
            },
            {
                selector: '`[data-popover][data-side]`',
                marks: 'The side of its anchor it took: `top`, `bottom`, `left` or `right`.',
                styled: 'An arrow on the opposite edge, set along it at `--arrow-offset`.',
            },
        ],
    },
    '/behaviors/drawer': {
        sources: [
            'shared/drawer.ts',
            'shared/resizable.ts',
            'shared/dialog.ts',
            'shared/dismissible.ts',
        ],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-drawer]`',
                marks: 'The `<dialog>` standing on an edge.',
                styled: 'Fixed, full height or full width along its edge, no margin.',
            },
            {
                selector: '`[data-drawer][data-side]`',
                marks: 'The edge it stands on: `start`, `end`, `top` or `bottom`.',
                styled: 'Pushed to that edge, its inner corners rounded, sliding in from it.',
            },
            {
                selector: '`[data-drawer][data-open]`',
                marks: 'The drawer while it shows; `dialog`’s `data-open`, as the `<dialog>`’s own `open` marks it too.',
                styled: 'Shown as a flex column: a `display` on the drawer alone would draw it shut.',
            },
            {
                selector: '`[data-dialog]`',
                marks: 'The same `<dialog>`, by the name `dialog` gives it.',
                styled: 'Nothing: name the drawer’s own.',
            },
            {
                selector: '`[data-resizable-panel]`',
                marks: 'The same drawer, by the name `resizable` gives the panel it sizes.',
                styled: 'Nothing: name the drawer’s own.',
            },
            {
                selector: '`[data-drawer][data-following]`',
                marks: 'The drawer while a drag moves it with the pointer.',
                styled: 'No transition on `transform`, so it keeps up with the pointer.',
            },
            {
                selector: '`[data-drawer]::backdrop`',
                marks: 'The layer behind a modal drawer, over the page.',
                styled: 'The page dimmed: a translucent dark ground.',
            },
            {
                selector: '`[data-drawer-backdrop]`',
                marks: 'An element inside the drawer standing for its backdrop.',
                styled: 'Fills the drawer behind its content, with a dimmed ground.',
            },
            {
                selector: '`[data-dialog-backdrop]`',
                marks: 'The same backdrop, by the name `dialog` gives it.',
                styled: 'Nothing: name the drawer’s own.',
            },
            {
                selector: '`[data-drawer-handle]`',
                marks: 'The handle on its inner edge that sizes it.',
                styled: 'A thin bar, or a grabber across a bottom sheet, with a resize cursor.',
            },
            {
                selector: '`[data-resizable-handle]`',
                marks: 'The same handle, by the name `resizable` gives it.',
                styled: 'Nothing: name the drawer’s own.',
            },
            {
                selector: '`[data-drawer-handle][data-dragging]`',
                marks: 'The handle while it is pressed and dragged.',
                styled: 'Lit in the accent color.',
            },
            {
                selector: '`[data-drawer-handle]:focus-visible`',
                marks: 'The handle with the keyboard on it.',
                styled: 'Lit in the accent color, as while dragged.',
            },
        ],
    },
    '/behaviors/lightbox': {
        sources: [
            'shared/lightbox.ts',
            'shared/dialog.ts',
            'shared/dismissible.ts',
            'shared/carousel.ts',
            'shared/toggle.ts',
        ],
        absent: ['data-dismissible-host', 'data-dismissible-inside'],
        rows: [
            {
                selector: '`[data-lightbox-dialog]`',
                marks: 'The `<dialog>` the pictures show in.',
                styled: 'Centered, no border, no ground: the picture is the box.',
            },
            {
                selector: '`[data-lightbox-dialog][data-open]`',
                marks: 'The lightbox while it shows; `dialog`’s `data-open`, as the `<dialog>`’s own `open` marks it too.',
                styled: 'A short fade in.',
            },
            {
                selector: '`[data-dialog]`',
                marks: 'The same `<dialog>`, by the name `dialog` gives it.',
                styled: 'Nothing: name the lightbox’s own.',
            },
            {
                selector: '`[data-lightbox-dialog]::backdrop`',
                marks: 'The layer behind it, over the page.',
                styled: 'The page dimmed nearly to black, often a blur.',
            },
            {
                selector: '`[data-lightbox-backdrop]`',
                marks: 'An element inside the dialog standing for its backdrop.',
                styled: 'Fills the dialog behind the picture, with the dark ground.',
            },
            {
                selector: '`[data-dialog-backdrop]`',
                marks: 'The same backdrop, by the name `dialog` gives it.',
                styled: 'Nothing: name the lightbox’s own.',
            },
            {
                selector: '`[data-carousel-host]`',
                marks: 'The `carousel`’s row the pictures sit in, inside the dialog.',
                styled: 'A row that scrolls sideways, snapping to each picture, no scrollbar.',
            },
            {
                selector: '`[data-carousel-item]`',
                marks: 'One picture.',
                styled: 'The row’s full width, snapped to its center.',
            },
            {
                selector: '`[data-carousel-item][data-current]`',
                marks: 'The picture in view.',
                styled: 'Nothing more: the snap already centers it.',
            },
            {
                selector: '`[data-carousel-item][data-selected]`',
                marks: 'The picture the lightbox was opened on; stepping moves `data-current`, not this.',
                styled: 'Rarely drawn: `data-current` follows the picture in view.',
            },
            {
                selector: '`[data-carousel-previous]`',
                marks: 'The button stepping to the picture before; the left arrow key presses it.',
                styled: 'A round button over the picture’s left edge, on a dark translucent ground.',
            },
            {
                selector: '`[data-carousel-next]`',
                marks: 'The button stepping to the picture after; the right arrow key presses it.',
                styled: 'A round button over the picture’s right edge, on a dark translucent ground.',
            },
            {
                selector:
                    '`[data-carousel-previous]:disabled`, `[data-carousel-next]:disabled`',
                marks: 'An arrow at the end of the pictures, with nothing beyond it.',
                styled: 'Hidden, or faded.',
            },
            {
                selector: '`[data-carousel-play]`',
                marks: 'The play button, where the lightbox shows one; it is a `toggle`’s, carrying `data-toggle-button` too.',
                styled: 'A round button in a corner.',
            },
            {
                selector: '`[data-toggle-button]`',
                marks: 'The same play button, by the name `toggle` gives it.',
                styled: 'Nothing: name the carousel’s own.',
            },
            {
                selector: '`[data-carousel-play][data-checked]`',
                marks: 'The play button while the pictures play; `aria-pressed="true"` marks it too.',
                styled: 'A pause icon in place of the play icon.',
            },
        ],
    },
    '/behaviors/command-palette': {
        sources: [
            'shared/commandPalette.ts',
            'shared/listbox.ts',
            'shared/dialog.ts',
            'shared/dismissible.ts',
        ],
        absent: [
            'data-dialog-backdrop',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-command-palette-dialog]`',
                marks: 'The `<dialog>` the palette shows in.',
                styled: 'A raised box centered near the top, a fixed width, no padding.',
            },
            {
                selector: '`[data-command-palette-dialog][data-open]`',
                marks: 'The palette while it shows; `dialog`’s `data-open`, as the `<dialog>`’s own `open` marks it too.',
                styled: 'A short fade in.',
            },
            {
                selector: '`[data-dialog]`',
                marks: 'The same `<dialog>`, by the name `dialog` gives it.',
                styled: 'Nothing: name the palette’s own.',
            },
            {
                selector: '`[data-command-palette-dialog]::backdrop`',
                marks: 'The layer behind it, over the page.',
                styled: 'The page dimmed: a translucent dark ground.',
            },
            {
                selector: '`[data-command-palette-input]`',
                marks: 'The field a command is typed into.',
                styled: 'Full width across the top, a rule under it, no border of its own.',
            },
            {
                selector: '`[data-command-palette-input][data-open]`',
                marks: 'The field, its list showing; it shows whenever the palette does.',
                styled: 'Nothing more: the palette is drawn open already.',
            },
            {
                selector: '`[data-command-palette-listbox]`',
                marks: 'The list of commands matching what is typed.',
                styled: 'A column, no bullets, a little padding.',
            },
            {
                selector: '`[data-listbox]`',
                marks: 'The same list, by the name `listbox` gives it.',
                styled: 'Nothing: name the palette’s own.',
            },
            {
                selector: '`[data-command-palette-option]`',
                marks: 'One command.',
                styled: 'A row: its label at the start, its key at the end.',
            },
            {
                selector: '`[data-listbox-option]`',
                marks: 'The same command, by the name `listbox` gives it.',
                styled: 'Nothing: name the palette’s own.',
            },
            {
                selector: '`[data-command-palette-option][data-active]`',
                marks: 'The command the arrow keys are on, that Enter runs.',
                styled: 'Lit: a tinted ground.',
            },
            {
                selector: '`[data-command-palette-option][data-selected]`',
                marks: 'The same command: the palette selects the one the keys are on; `aria-selected="true"` marks it too.',
                styled: 'Nothing more: `data-active` lights it.',
            },
            {
                selector: '`[data-command-palette-label]`',
                marks: 'What the command is called.',
                styled: 'Body text.',
            },
            {
                selector: '`[data-command-palette-match]`',
                marks: 'A run of the label that matches what is typed.',
                styled: 'Lit: a tinted ground, the text left as it is.',
            },
            {
                selector: '`[data-command-palette-key]`',
                marks: 'The key that runs the command.',
                styled: 'Muted small text, or a key cap.',
            },
            {
                selector: '`[data-command-palette-empty]`',
                marks: 'What shows where no command matches.',
                styled: 'Muted text, padded.',
            },
        ],
    },
    '/behaviors/outlet': {
        sources: ['shared/outlet.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-outlet-host]`',
                marks: 'The element that holds what `outlet.into` fills under its name.',
                styled: 'Laid out for what it holds: a row or a column.',
            },
            {
                selector: '`[data-outlet-host][data-empty]`',
                marks: 'A host holding nothing.',
                styled: 'Hidden: `display: none`, so an empty host takes no room.',
            },
            {
                selector: '`[data-outlet-into]`',
                marks: 'An element moved into the host under its name.',
                styled: 'Nothing of its own: it is drawn as the host lays it out.',
            },
            {
                selector: '`[data-outlet-into][hidden]`',
                marks: 'An element no host stands to hold yet.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
        ],
    },
    '/behaviors/form': {
        sources: ['shared/form.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-form]`',
                marks: 'The form.',
                styled: 'A column of its fields, spaced.',
            },
            {
                selector: '`[data-form][data-dirty]`',
                marks: 'The form while any field differs from where it started.',
                styled: 'A mark beside its title, or its save button lit.',
            },
            {
                selector: '`[data-form-input]`',
                marks: 'One field.',
                styled: 'A bordered field, padded.',
            },
            {
                selector: '`[data-form-input][data-changed]`',
                marks: 'A field whose value differs from where it started.',
                styled: 'Its text or its border in the accent color.',
            },
            {
                selector: '`[data-form-input][aria-invalid="true"]`',
                marks: 'A field with a message against it.',
                styled: 'A red border.',
            },
            {
                selector: '`[data-form-error]`',
                marks: "A field's message, or the whole form's.",
                styled: 'Small red text under the field or the form.',
            },
            {
                selector: '`[data-form-error][hidden]`',
                marks: 'A message element while there is no message.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-form-submit]`',
                marks: 'The submit button.',
                styled: 'The filled button.',
            },
            {
                selector: '`[data-form-submit]:disabled`',
                marks: 'The submit button while the call is out.',
                styled: 'Dimmed, with a wait cursor.',
            },
            {
                selector: '`[data-form-reset]`',
                marks: 'The reset button.',
                styled: 'A quiet button beside submit.',
            },
            {
                selector: '`[data-form-reset]:disabled`',
                marks: 'The reset button while no field has changed.',
                styled: 'Dimmed.',
            },
        ],
    },
    '/behaviors/dropzone': {
        sources: ['shared/dropzone.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-dropzone-host]`',
                marks: 'The element files are dropped on.',
                styled: 'A dashed border round a padded box.',
            },
            {
                selector: '`[data-dropzone-host][data-dragging]`',
                marks: 'The drop target while files are dragged over it.',
                styled: 'Lit: an accent border and a tinted ground.',
            },
            {
                selector: '`[data-dropzone-input]`',
                marks: 'The file input inside it, the way in by keyboard.',
                styled: "The browser's file button, or visually hidden inside a `<label>` host.",
            },
        ],
    },
    '/behaviors/inline-edit': {
        sources: ['shared/inlineEdit.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-inline-edit-view]`',
                marks: 'The button showing the value, pressed to edit it.',
                styled: 'Plain text: no border or fill, a text cursor.',
            },
            {
                selector: '`[data-inline-edit-view][hidden]`',
                marks: 'The view while the field is open.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-inline-edit-input]`',
                marks: 'The field the value is edited in.',
                styled: 'A field the width of the text it replaces.',
            },
            {
                selector: '`[data-inline-edit-input][hidden]`',
                marks: 'The field while nothing is being edited.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-inline-edit-input]:disabled`',
                marks: 'The field while a save is out; `aria-busy="true"` marks it too.',
                styled: 'Dimmed, with a wait cursor.',
            },
            {
                selector: '`[data-inline-edit-input][aria-invalid="true"]`',
                marks: 'The field after a save failed.',
                styled: 'A red border.',
            },
        ],
    },
    '/behaviors/spinbutton': {
        sources: ['shared/spinbutton.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-spinbutton-decrement]`',
                marks: 'The button stepping it down.',
                styled: 'A small square button joined to the field.',
            },
            {
                selector: '`[data-spinbutton-decrement]:disabled`',
                marks: 'The down button at the least it takes.',
                styled: 'Dimmed.',
            },
            {
                selector: '`[data-spinbutton-input]`',
                marks: 'The number field.',
                styled: 'A narrow field, its number centered.',
            },
            {
                selector: '`[data-spinbutton-increment]`',
                marks: 'The button stepping it up.',
                styled: 'A small square button joined to the field.',
            },
            {
                selector: '`[data-spinbutton-increment]:disabled`',
                marks: 'The up button at the most it takes.',
                styled: 'Dimmed.',
            },
        ],
    },
    '/behaviors/combobox': {
        sources: [
            'shared/combobox.ts',
            'shared/PickedItems.ts',
            'shared/listPopup.ts',
            'shared/listbox.ts',
            'shared/anchored.ts',
            'shared/popover.ts',
            'shared/dismissible.ts',
        ],
        absent: [
            'data-popover',
            'data-popover-trigger',
            'data-popover-anchor',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-combobox-root]`',
                marks: 'The element around the field.',
                styled: 'A column: the chips, then the field.',
            },
            {
                selector: '`[data-combobox-root][data-open]`',
                marks: 'The root while the list is open.',
                styled: 'Its field squares its lower corners to join the list.',
            },
            {
                selector: '`[data-combobox-root][data-busy]`',
                marks: 'The root while a search is out and the list is open.',
                styled: 'A spinner at the end of the field.',
            },
            {
                selector: '`[data-combobox-input]`',
                marks: 'The text field.',
                styled: 'A bordered field, padded.',
            },
            {
                selector: '`[data-combobox-input][data-open]`',
                marks: 'The field while the list is open; `aria-expanded="true"` marks it too.',
                styled: 'An accent border.',
            },
            {
                selector: '`[data-combobox-chips]`',
                marks: 'The element holding the picks, where it picks many.',
                styled: 'A wrapping row.',
            },
            {
                selector: '`[data-combobox-chip]`',
                marks: 'One pick.',
                styled: 'A pill: rounded, a tinted ground.',
            },
            {
                selector: '`[data-combobox-remove]`',
                marks: 'The button taking a pick out.',
                styled: 'A small `×` at the end of the pill.',
            },
            {
                selector: '`[data-combobox-popup]`',
                marks: 'The element holding the list, opened under the field.',
                styled: 'A raised box with a border and a shadow, as wide as the field by `--anchor-width`.',
            },
            {
                selector: '`[data-combobox-popup][data-side]`',
                marks: 'The side of the field it opened on: `top`, `bottom`, `left` or `right`.',
                styled: 'A gap or an arrow on the side facing the field.',
            },
            {
                selector: '`[data-combobox-listbox]`',
                marks: 'The list.',
                styled: 'No bullets, no margin, no padding.',
            },
            {
                selector: '`[data-listbox]`',
                marks: 'The same list, by the `listbox` it is built on.',
                styled: 'Nothing of its own: `data-combobox-listbox` names it already.',
            },
            {
                selector: '`[data-combobox-group]`',
                marks: 'The options under one heading, where `group` is given.',
                styled: 'A block, or a flyout beside its heading.',
            },
            {
                selector: '`[data-combobox-group][data-active]`',
                marks: 'The group holding the active option.',
                styled: 'Its heading lit, or its flyout shown.',
            },
            {
                selector: '`[data-combobox-group-heading]`',
                marks: "A group's heading.",
                styled: 'Small muted text above its options.',
            },
            {
                selector: '`[data-combobox-option]`',
                marks: 'One option.',
                styled: 'A padded row.',
            },
            {
                selector: '`[data-listbox-option]`',
                marks: 'The same option, by the `listbox` it is built on.',
                styled: 'Nothing of its own: `data-combobox-option` names it already.',
            },
            {
                selector: '`[data-combobox-option][data-active]`',
                marks: 'The option the arrows are on, which Enter picks.',
                styled: 'A tinted ground.',
            },
            {
                selector: '`[data-combobox-option][data-selected]`',
                marks: 'An option picked; `aria-selected="true"` marks it too where it picks many.',
                styled: 'Bold, or a check after it.',
            },
            {
                selector: '`[data-combobox-match]`',
                marks: 'A run of a label the typed text was found in.',
                styled: 'A light highlight behind it.',
            },
            {
                selector: '`[data-combobox-empty]`',
                marks: 'The line saying nothing matched.',
                styled: 'Muted text, padded like an option.',
            },
        ],
    },
    '/behaviors/select': {
        sources: [
            'shared/select.ts',
            'shared/PickedItems.ts',
            'shared/listPopup.ts',
            'shared/listbox.ts',
            'shared/anchored.ts',
            'shared/popover.ts',
            'shared/dismissible.ts',
        ],
        absent: [
            'data-popover',
            'data-popover-trigger',
            'data-popover-anchor',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-select-root]`',
                marks: 'The element around the trigger.',
                styled: 'A column: the trigger, then the list.',
            },
            {
                selector: '`[data-select-root][data-open]`',
                marks: 'The root while the list is open.',
                styled: 'Its trigger squares its lower corners to join the list.',
            },
            {
                selector: '`[data-select-trigger]`',
                marks: 'The button showing the pick, pressed to open the list.',
                styled: 'A bordered field with a chevron after it.',
            },
            {
                selector: '`[data-select-trigger][data-open]`',
                marks: 'The trigger while the list is open; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron turned up.',
            },
            {
                selector: '`[data-select-trigger][data-placeholder]`',
                marks: 'The trigger while nothing is picked.',
                styled: 'Muted text.',
            },
            {
                selector: '`[data-select-popup]`',
                marks: 'The element holding the list, opened under the trigger.',
                styled: 'A raised box with a border and a shadow, as wide as the trigger by `--anchor-width`.',
            },
            {
                selector: '`[data-select-popup][data-side]`',
                marks: 'The side of the trigger it opened on: `top`, `bottom`, `left` or `right`.',
                styled: 'A gap or an arrow on the side facing the trigger.',
            },
            {
                selector: '`[data-select-listbox]`',
                marks: 'The list.',
                styled: 'No bullets, no margin, no padding.',
            },
            {
                selector: '`[data-listbox]`',
                marks: 'The same list, by the `listbox` it is built on.',
                styled: 'Nothing of its own: `data-select-listbox` names it already.',
            },
            {
                selector: '`[data-select-option]`',
                marks: 'One option.',
                styled: 'A padded row.',
            },
            {
                selector: '`[data-listbox-option]`',
                marks: 'The same option, by the `listbox` it is built on.',
                styled: 'Nothing of its own: `data-select-option` names it already.',
            },
            {
                selector: '`[data-select-option][data-active]`',
                marks: 'The option the arrows are on, which Enter picks.',
                styled: 'A tinted ground.',
            },
            {
                selector: '`[data-select-option][data-selected]`',
                marks: 'An option picked; `aria-selected="true"` marks it too where it picks many.',
                styled: 'Bold, or a check after it.',
            },
            {
                selector: '`[data-select-input]`',
                marks: 'The hidden field posting the pick under `name`.',
                styled: 'Nothing: a `type="hidden"` input draws no box.',
            },
        ],
    },
    '/behaviors/toggle': {
        sources: ['shared/toggle.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-toggle-button]`',
                marks: 'The button.',
                styled: 'A quiet button: a border, no fill.',
            },
            {
                selector: '`[data-toggle-button][data-checked]`',
                marks: 'The button while it is pressed; `aria-pressed="true"`, or a switch\'s `aria-checked="true"`, marks it too.',
                styled: 'Lit: a filled ground.',
            },
            {
                selector: '`[data-toggle-button][role="switch"]`',
                marks: "The button where `role` is `'switch'`.",
                styled: 'A rounded track with a knob, slid across while checked.',
            },
        ],
    },
    '/behaviors/toggle-group': {
        sources: ['shared/toggleGroup.ts', 'shared/toggle.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-toggle-group-group]`',
                marks: 'The element around the buttons.',
                styled: 'A row of buttons, touching or spaced.',
            },
            {
                selector: '`[data-toggle-group-item]`',
                marks: 'One button.',
                styled: 'A quiet button: no fill, muted text.',
            },
            {
                selector: '`[data-toggle-group-item][data-checked]`',
                marks: 'A button picked; `aria-checked="true"` marks it too, or `aria-pressed="true"` where it picks many.',
                styled: 'Lit: a filled ground and full-strength text.',
            },
            {
                selector: '`[data-toggle-group-item]:focus-visible`',
                marks: 'The button the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-toggle-group-item][data-toggle-button]`',
                marks: 'A button where it picks many, each a `toggle`.',
                styled: 'Nothing of its own: `data-toggle-group-item` names it already.',
            },
        ],
    },
    '/behaviors/playback': {
        sources: [
            'shared/playback.ts',
            'shared/toggle.ts',
            'shared/toggleGroup.ts',
        ],
        absent: [],
        rows: [
            {
                selector: '`[data-playback-root]`',
                marks: 'The element whose keys drive it.',
                styled: 'A row of the controls.',
            },
            {
                selector: '`[data-playback-play]`',
                marks: 'The play button.',
                styled: 'A round button with a play glyph.',
            },
            {
                selector: '`[data-playback-play][data-checked]`',
                marks: 'The play button while it plays; `aria-pressed="true"` marks it too.',
                styled: 'Its glyph swapped for pause.',
            },
            {
                selector: '`[data-toggle-button]`',
                marks: 'The play button again, by the `toggle` it is built on.',
                styled: 'Nothing of its own: `data-playback-play` names it already.',
            },
            {
                selector: '`[data-playback-scrubber]`',
                marks: 'The range input from the start to the end.',
                styled: 'A full-width track.',
            },
            {
                selector: '`[data-toggle-group-group]`',
                marks: 'The speeds, a `toggleGroup`.',
                styled: 'A row of small buttons.',
            },
            {
                selector: '`[data-toggle-group-item]`',
                marks: 'One speed.',
                styled: 'A quiet button: no fill, muted text.',
            },
            {
                selector: '`[data-toggle-group-item][data-checked]`',
                marks: 'The speed it plays at; `aria-checked="true"` marks it too.',
                styled: 'Lit: a filled ground.',
            },
        ],
    },
    '/behaviors/slider': {
        sources: ['shared/slider.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-slider-root]`',
                marks: 'The element around the track.',
                styled: 'Padded, so the thumbs have room.',
            },
            {
                selector: '`[data-slider-root][data-dragging]`',
                marks: 'The root while a pointer holds a thumb.',
                styled: 'A grabbing cursor on the thumbs.',
            },
            {
                selector: '`[data-slider-track]`',
                marks: 'The line the thumbs move along.',
                styled: 'A thin rounded bar, positioned for the thumbs.',
            },
            {
                selector: '`[data-slider-fill]`',
                marks: 'The span picked along the track.',
                styled: 'The accent color, placed by the `left` and `right` it is handed.',
            },
            {
                selector: '`[data-slider-thumb]`',
                marks: 'The handle the value is moved by.',
                styled: 'A round knob centered on the `left` it is handed.',
            },
            {
                selector: '`[data-slider-thumb][data-thumb]`',
                marks: "A range's thumb: `low` or `high`.",
                styled: 'Usually nothing; one end colored apart.',
            },
            {
                selector: '`[data-slider-thumb]:focus-visible`',
                marks: 'The thumb the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-slider-input]`',
                marks: "The hidden field posting a thumb's value under `name`.",
                styled: 'Nothing: a `type="hidden"` input draws no box.',
            },
        ],
    },
    '/behaviors/listbox': {
        sources: ['shared/listbox.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-listbox]`',
                marks: 'The list.',
                styled: 'A bordered box, no bullets.',
            },
            {
                selector: '`[data-listbox-option]`',
                marks: 'One option.',
                styled: 'A padded row.',
            },
            {
                selector: '`[data-listbox-option][data-active]`',
                marks: 'The option the arrows are on.',
                styled: 'A tinted ground.',
            },
            {
                selector: '`[data-listbox-option][data-selected]`',
                marks: 'An option selected; `aria-selected="true"` marks it too.',
                styled: 'Bold, or a check after it.',
            },
        ],
    },
    '/behaviors/calendar': {
        sources: ['shared/calendar.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-calendar-previous]`',
                marks: 'The button showing the month before.',
                styled: 'A small quiet button with a `‹`.',
            },
            {
                selector: '`[data-calendar-next]`',
                marks: 'The button showing the month after.',
                styled: 'A small quiet button with a `›`.',
            },
            {
                selector: '`[data-calendar-heading]`',
                marks: "A month's name.",
                styled: 'Bold text over its grid.',
            },
            {
                selector: '`[data-calendar-grid]`',
                marks: 'One month.',
                styled: 'A column of its rows.',
            },
            {
                selector: '`[data-calendar-header]`',
                marks: 'The row of weekday names.',
                styled: 'A seven-column grid.',
            },
            {
                selector: '`[data-calendar-weekday]`',
                marks: "A weekday's name.",
                styled: 'Small muted text, centered.',
            },
            {
                selector: '`[data-calendar-week]`',
                marks: 'One week.',
                styled: 'A seven-column grid.',
            },
            {
                selector: '`[data-calendar-day]`',
                marks: 'One day.',
                styled: 'A square cell, its number in a corner.',
            },
            {
                selector: '`[data-calendar-day]:focus-visible`',
                marks: 'The day the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-calendar-day][data-today]`',
                marks: 'Today; `data-current` and `aria-current="date"` mark it too.',
                styled: 'Ringed in the accent color.',
            },
            {
                selector: '`[data-calendar-day][data-current]`',
                marks: 'Today, as `data-today` marks it.',
                styled: 'Nothing of its own: name it by `data-today`.',
            },
            {
                selector: '`[data-calendar-day][data-selected]`',
                marks: 'A day picked, or in the range picked; `aria-selected="true"` marks it too.',
                styled: 'Lit: an accent ground and light text.',
            },
            {
                selector: '`[data-calendar-day][data-range-start]`',
                marks: 'The first day of the range picked.',
                styled: 'Rounded on its left only.',
            },
            {
                selector: '`[data-calendar-day][data-range-end]`',
                marks: 'The last day of the range picked.',
                styled: 'Rounded on its right only.',
            },
            {
                selector: '`[data-calendar-day][data-preview]`',
                marks: 'A day the range would hold, while it has a start and no end.',
                styled: 'A faint ground, where it is not also selected.',
            },
            {
                selector: '`[data-calendar-day][data-outside]`',
                marks: 'A day of the month before or after, filling a week.',
                styled: 'Muted text.',
            },
        ],
    },
    '/behaviors/sortable-list': {
        sources: [
            'shared/sortableList.ts',
            'shared/listbox.ts',
            'shared/announce.ts',
        ],
        absent: ['data-announce-polite', 'data-announce-assertive'],
        rows: [
            {
                selector: '`[data-sortable-list-list]`',
                marks: 'The list; `data-listbox` marks it too, since it is a listbox.',
                styled: 'A column of items with a small gap, no bullets.',
            },
            {
                selector: '`[data-sortable-list-list]:focus-visible`',
                marks: 'The list while the keyboard is in it; focus stays on the list, not an item.',
                styled: 'No ring of its own: the active item takes the ring.',
            },
            {
                selector: '`[data-sortable-list-item]`',
                marks: 'One item; `data-listbox-option` marks it too.',
                styled: 'A card: bordered, padded, a flex row holding its grip.',
            },
            {
                selector: '`[data-sortable-list-item][data-active]`',
                marks: 'The item the keys are on.',
                styled: 'A signal border while the list has focus.',
            },
            {
                selector: '`[data-sortable-list-item][data-selected]`',
                marks: 'An item picked; `aria-selected="true"` marks it too.',
                styled: 'Tinted: a light signal fill and border.',
            },
            {
                selector: '`[data-sortable-list-item][data-grabbed]`',
                marks: 'An item being dragged.',
                styled: 'Faded: `opacity: 0.5`.',
            },
            {
                selector: '`[data-sortable-list-handle]`',
                marks: 'The grip a pointer drags the item by.',
                styled: 'Muted, with `cursor: grab`.',
            },
            {
                selector: '`[data-listbox]`, `[data-listbox-option]`',
                marks: 'The list and an item, named as the listbox they are built on.',
                styled: 'Shared rules with every listbox, where an app has them.',
            },
        ],
    },
    '/behaviors/tree': {
        sources: ['shared/tree.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-tree]`',
                marks: 'The tree.',
                styled: 'A list with no bullets and no padding.',
            },
            {
                selector: '`[data-tree-item]`',
                marks: 'One node.',
                styled: 'A row with a small radius, `cursor: default`.',
            },
            {
                selector: '`[data-tree-item][aria-expanded]`',
                marks: 'A branch: a node with children. A leaf carries no `aria-expanded`.',
                styled: 'A chevron drawn before it, pointing right.',
            },
            {
                selector: '`[data-tree-item][data-open]`',
                marks: 'A branch whose children show; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron rotated 90° to point down.',
            },
            {
                selector: '`[data-tree-item][data-selected]`',
                marks: 'A node picked; `aria-selected="true"` marks it too.',
                styled: 'Lit: signal text, semibold.',
            },
            {
                selector: '`[data-tree-item]:focus-visible`',
                marks: 'The node the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-tree-expander]`',
                marks: 'What a click opens and shuts a branch by: a chevron, or the item itself.',
                styled: '`cursor: pointer`, and the chevron drawn on it rather than on the item.',
            },
            {
                selector: '`[data-tree-group]`',
                marks: 'The element holding a branch’s children.',
                styled: 'Indented under its branch, no bullets.',
            },
            {
                selector: '`[data-tree-group][hidden]`',
                marks: 'The children of a branch that is shut.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
        ],
    },
    '/behaviors/json-inspector': {
        sources: ['shared/jsonInspector.ts', 'shared/tree.ts'],
        absent: ['data-tree-group'],
        rows: [
            {
                selector: '`[data-json-inspector-search]`',
                marks: 'The search field.',
                styled: 'A field across the top.',
            },
            {
                selector: '`[data-json-inspector-tree]`',
                marks: 'The tree of rows; `data-tree` marks it too.',
                styled: 'A list with no bullets, set in a monospace face.',
            },
            {
                selector: '`[data-tree]`',
                marks: 'The tree of rows, named as the tree it is built on.',
                styled: 'Shared rules with every tree, where an app has them.',
            },
            {
                selector: '`[data-json-inspector-item]`',
                marks: 'One value’s row; `data-tree-item` marks it too, and `aria-level` says its depth.',
                styled: 'A row indented by its depth.',
            },
            {
                selector: '`[data-tree-item]`',
                marks: 'A row, named as the tree item it is built on.',
                styled: 'Shared rules with every tree item, where an app has them.',
            },
            {
                selector: '`[data-json-inspector-item][aria-expanded]`',
                marks: 'An object or array that has entries; a value with none carries no `aria-expanded`.',
                styled: 'A chevron before it, pointing right.',
            },
            {
                selector: '`[data-json-inspector-item][data-open]`',
                marks: 'An object or array whose entries show; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron rotated 90° to point down.',
            },
            {
                selector: '`[data-json-inspector-item][data-selected]`',
                marks: 'The row picked; `aria-selected="true"` marks it too.',
                styled: 'Lit: a fill or signal text.',
            },
            {
                selector: '`[data-json-inspector-item][data-match]`',
                marks: 'A row whose key or value matches the search.',
                styled: 'A faint highlight across the row.',
            },
            {
                selector: '`[data-json-inspector-item]:focus-visible`',
                marks: 'The row the keyboard is on.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-json-inspector-expander]`',
                marks: 'What a click opens and shuts an object or array by; `data-tree-expander` marks it too.',
                styled: 'A chevron, `cursor: pointer`.',
            },
            {
                selector: '`[data-tree-expander]`',
                marks: 'The expander, named as the tree’s it is built on.',
                styled: 'Shared rules with every tree expander, where an app has them.',
            },
            {
                selector: '`[data-json-inspector-match]`',
                marks: 'The run of a key or value the search found, on the `<mark>` it is spread on.',
                styled: 'A highlighter fill behind the text.',
            },
        ],
    },
    '/behaviors/carousel': {
        sources: ['shared/carousel.ts', 'shared/toggle.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-carousel-host]`',
                marks: 'The scroller the items sit in.',
                styled: 'A flex row with `overflow-x: auto` and `scroll-snap-type: x mandatory`, its scrollbar hidden.',
            },
            {
                selector: '`[data-carousel-item]`',
                marks: 'One item.',
                styled: 'Full width, `flex-shrink: 0`, `scroll-snap-align: center`.',
            },
            {
                selector: '`[data-carousel-item][data-current]`',
                marks: 'The item the scroller is aligned on.',
                styled: 'Lit: a signal border.',
            },
            {
                selector: '`[data-carousel-item][data-selected]`',
                marks: 'The item the carousel rests on; it is current too once a scroll settles there.',
                styled: 'Usually nothing apart from current.',
            },
            {
                selector: '`[data-carousel-previous]`, `[data-carousel-next]`',
                marks: 'The buttons stepping to the item before and after.',
                styled: 'Round buttons over the scroller’s left and right edges.',
            },
            {
                selector:
                    '`[data-carousel-previous]:disabled`, `[data-carousel-next]:disabled`',
                marks: 'A step button at the first or last item, where the carousel does not loop.',
                styled: 'Dimmed, or hidden.',
            },
            {
                selector: '`[data-carousel-play]`',
                marks: 'The button that plays and pauses; `data-toggle-button` marks it too.',
                styled: 'A small icon button, its label switching between Play and Pause.',
            },
            {
                selector: '`[data-carousel-play][data-checked]`',
                marks: 'The play button while it plays; `aria-pressed="true"` marks it too.',
                styled: 'A pause icon in place of the play one.',
            },
            {
                selector: '`[data-toggle-button]`',
                marks: 'The play button, named as the toggle it is built on.',
                styled: 'Shared rules with every toggle button, where an app has them.',
            },
        ],
    },
    '/behaviors/sortable-table': {
        sources: ['shared/sortableTable.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-sortable-table-table]`',
                marks: 'The table.',
                styled: 'Full width, `border-collapse: collapse`.',
            },
            {
                selector: '`[data-sortable-table-header]`',
                marks: 'A column’s header cell.',
                styled: 'Muted, left-aligned, a rule under it.',
            },
            {
                selector: '`[data-sortable-table-header][data-sort]`',
                marks: 'The header of the column sorted by: `ascending` or `descending`; `aria-sort` marks it too.',
                styled: 'Full-strength text, with an arrow up or down.',
            },
            {
                selector: '`[data-sortable-table-sort]`',
                marks: 'The button in a header that sorts by its column.',
                styled: 'Plain text, no fill, stretched over the cell; the arrow’s room held while unsorted.',
            },
            {
                selector: '`[data-sortable-table-cell]`',
                marks: 'A body cell of a column.',
                styled: 'Padded, aligned to the top.',
            },
            {
                selector: '`[data-align]`',
                marks: 'A header or cell of a column lined up on a side: `start` or `end`.',
                styled: '`end` is `text-align: end`, the sort arrow before the name.',
            },
            {
                selector: '`[data-sortable-table-row]`',
                marks: 'A body row.',
                styled: 'Striped: every other row a faint fill.',
            },
            {
                selector: '`[data-sortable-table-row][data-selected]`',
                marks: 'A row picked.',
                styled: 'Tinted: a light signal fill.',
            },
            {
                selector: '`[data-sortable-table-select]`',
                marks: 'The cell holding a row’s checkbox, or the header’s.',
                styled: 'Narrow, its checkbox centered.',
            },
            {
                selector: '`[data-sortable-table-checkbox]`',
                marks: 'A row’s checkbox, or the header’s picking every row.',
                styled: 'The browser’s checkbox, `accent-color` set.',
            },
            {
                selector: '`[data-sortable-table-checkbox]:indeterminate`',
                marks: 'The header’s checkbox while some rows are picked but not all.',
                styled: 'Nothing: the browser draws the dash.',
            },
            {
                selector: '`[data-sortable-table-detail]`',
                marks: 'A row of detail under a row.',
                styled: 'Striped with the row above it rather than counted as one.',
            },
        ],
    },
    '/behaviors/virtual-list': {
        sources: ['shared/virtualList.ts', 'shared/sections.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-virtual-list-host]`',
                marks: 'The element the items sit in; its block padding is the rows left out, written inline.',
                styled: 'A list, grid or wrapping row of the app’s choosing; never a block padding of its own.',
            },
            {
                selector: '`[data-virtual-list-item]`',
                marks: 'One item rendered.',
                styled: 'A row, a grid cell or a tile, as the layout lays it.',
            },
            {
                selector: '`[data-virtual-list-item][data-index]`',
                marks: 'An item’s place in the whole list, from `0`.',
                styled: 'Striping by `[data-index]` value, since `:nth-child` counts only what renders.',
            },
            {
                selector: '`[data-virtual-list-sections]`',
                marks: 'The index of jumps between sections.',
                styled: 'A narrow column of letters down the list’s side.',
            },
            {
                selector: '`[data-virtual-list-sections][data-scrubbing]`',
                marks: 'The index while a pointer drags along it.',
                styled: 'Lit: a fill behind the column.',
            },
            {
                selector: '`[data-virtual-list-jump]`',
                marks: 'A section’s jump.',
                styled: 'A small text button, no fill.',
            },
            {
                selector: '`[data-virtual-list-jump][data-current]`',
                marks: 'The jump to the section in view; `aria-current="true"` marks it too.',
                styled: 'Lit: signal text, semibold.',
            },
            {
                selector: '`[data-virtual-list-jump]:disabled`',
                marks: 'The jump to a section with no items.',
                styled: 'Dimmed.',
            },
        ],
    },
    '/behaviors/time': {
        sources: ['shared/time.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-time]`',
                marks: 'A `<time>` that stays current; its `title` is the date in full.',
                styled: 'Muted, with `font-variant-numeric: tabular-nums` so a tick does not shift it.',
            },
        ],
    },
    '/behaviors/chat': {
        sources: [
            'shared/chat.ts',
            'shared/autoscroll.ts',
            'shared/dropzone.ts',
        ],
        absent: [],
        rows: [
            {
                selector: '`[data-chat-root]`',
                marks: 'The whole conversation.',
                styled: 'A column: the transcript over the composer.',
            },
            {
                selector: '`[data-chat-root][data-streaming]`',
                marks: 'The conversation while an answer streams.',
                styled: 'Shows the stop button and hides send.',
            },
            {
                selector: '`[data-chat-root][data-stop]`',
                marks: 'Why the latest answer ended: `end_turn`, `max_tokens`, `stopped` and the like.',
                styled: 'A note under a `stopped` or `max_tokens` answer.',
            },
            {
                selector: '`[data-chat-root][data-failed]`',
                marks: 'The conversation once the latest answer failed.',
                styled: 'Shows the failure line.',
            },
            {
                selector: '`[data-chat-transcript]`',
                marks: 'The messages, a `role="log"`; `data-autoscroll-host` marks it too.',
                styled: 'A scrolling column with a fixed height, no bullets.',
            },
            {
                selector: '`[data-autoscroll-host][data-following]`',
                marks: 'The transcript while it is kept at its bottom.',
                styled: 'Nothing, or `overflow-anchor: none` since the parts do the following.',
            },
            {
                selector: '`[data-autoscroll-jump]`',
                marks: 'The button taking the reader back down.',
                styled: 'A small round button pinned over the transcript’s bottom edge.',
            },
            {
                selector: '`[data-autoscroll-jump][hidden]`',
                marks: 'The jump while the transcript is following.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-autoscroll-jump][data-unseen]`',
                marks: 'The jump once something arrived while the reader was scrolled up.',
                styled: 'A dot or a signal fill on the button.',
            },
            {
                selector: '`[data-chat-message]`',
                marks: 'One message.',
                styled: 'A column holding its speaker over a bubble.',
            },
            {
                selector: '`[data-chat-message][data-speaker]`',
                marks: 'Who spoke: `you` or `assistant`.',
                styled: '`you` set against the right edge in a tinted bubble.',
            },
            {
                selector: '`[data-chat-message][data-streaming]`',
                marks: 'A message of the answer still streaming.',
                styled: 'A blinking caret after its last block.',
            },
            {
                selector: '`[data-chat-message][data-ends]`',
                marks: 'An answer’s last message.',
                styled: 'Space under it, where its actions show.',
            },
            {
                selector: '`[data-chat-speaker]`',
                marks: 'The element naming who spoke.',
                styled: 'A small muted uppercase tag.',
            },
            {
                selector: '`[data-chat-text]`',
                marks: 'A text block.',
                styled: 'A bubble: bordered, rounded, padded.',
            },
            {
                selector: '`[data-chat-image]`',
                marks: 'An image block.',
                styled: 'Rounded, at most the bubble’s width.',
            },
            {
                selector: '`[data-chat-document]`',
                marks: 'A document block; its `title` is the file’s name.',
                styled: 'A file chip: an icon beside the name.',
            },
            {
                selector: '`[data-chat-tool]`',
                marks: 'A tool call.',
                styled: 'A bordered box in a monospace face.',
            },
            {
                selector: '`[data-chat-tool][data-status]`',
                marks: 'Where the call stands: `running`, `done` or `failed`.',
                styled: '`running` with a spinner, `failed` in a danger color.',
            },
            {
                selector: '`[data-chat-tool-name]`',
                marks: 'The tool’s name.',
                styled: 'Semibold.',
            },
            {
                selector: '`[data-chat-tool-input]`',
                marks: 'What the tool was called with.',
                styled: 'Preformatted, muted, scrolling across.',
            },
            {
                selector: '`[data-chat-tool-result]`',
                marks: 'What the tool answered.',
                styled: 'Preformatted, a rule above it.',
            },
            {
                selector: '`[data-chat-thinking]`',
                marks: 'A thinking block.',
                styled: 'Muted and italic, often folded in a `<details>`.',
            },
            {
                selector: '`[data-chat-thinking][data-status]`',
                marks: 'Where the thinking stands: `running` or `done`.',
                styled: '`running` pulsing.',
            },
            {
                selector: '`[data-chat-actions]`',
                marks: 'What shows under an answer that has ended.',
                styled: 'A row of small quiet buttons.',
            },
            {
                selector: '`[data-chat-permission]`',
                marks: 'A permission prompt.',
                styled: 'A bordered box with its two buttons in a row.',
            },
            {
                selector: '`[data-chat-permission][data-answer]`',
                marks: 'The visitor’s answer: `waiting`, `allowed` or `denied`.',
                styled: '`waiting` with a signal border; once answered, muted.',
            },
            {
                selector: '`[data-chat-permission-name]`',
                marks: 'The name of the tool asking.',
                styled: 'Semibold.',
            },
            {
                selector: '`[data-chat-permission-input]`',
                marks: 'What the tool would be called with.',
                styled: 'Preformatted, muted.',
            },
            {
                selector: '`[data-chat-allow]`, `[data-chat-deny]`',
                marks: 'The buttons answering a prompt.',
                styled: 'Allow filled, deny quiet.',
            },
            {
                selector:
                    '`[data-chat-allow]:disabled`, `[data-chat-deny]:disabled`',
                marks: 'The buttons once the prompt is answered, or where nothing answers them.',
                styled: 'Dimmed.',
            },
            {
                selector: '`[data-chat-failure]`',
                marks: 'Why the latest answer failed, a `role="alert"`.',
                styled: 'A line in a danger color.',
            },
            {
                selector: '`[data-chat-composer]`',
                marks: 'The form that sends.',
                styled: 'A row: the input beside the send button.',
            },
            {
                selector: '`[data-chat-composer][data-attaching]`',
                marks: 'The composer while a file is still being taken.',
                styled: 'A spinner beside send.',
            },
            {
                selector: '`[data-dropzone-host]`',
                marks: 'Where files are dropped or pasted, spread on the composer or the root.',
                styled: 'Nothing until a drag comes over it.',
            },
            {
                selector: '`[data-dropzone-host][data-dragging]`',
                marks: 'The drop target while files are dragged over it.',
                styled: 'A dashed signal outline and a faint fill.',
            },
            {
                selector: '`[data-dropzone-input]`',
                marks: 'The file picker.',
                styled: 'Visually hidden, opened by a label styled as a button.',
            },
            {
                selector: '`[data-chat-input]`',
                marks: 'The text input.',
                styled: 'A field growing to fill the row.',
            },
            {
                selector: '`[data-chat-input]:disabled`',
                marks: 'The input where the chat is disabled or the conversation failed to load.',
                styled: 'Dimmed.',
            },
            {
                selector: '`[data-chat-attachments]`',
                marks: 'What is attached to the draft.',
                styled: 'A wrapping row of chips over the input.',
            },
            {
                selector: '`[data-chat-attachment]`',
                marks: 'One attachment.',
                styled: 'A chip with its remove button in a corner.',
            },
            {
                selector: '`[data-chat-attachment][data-type]`',
                marks: 'What it is: `image`, `document` or `text`.',
                styled: '`image` as a thumbnail, the others as a named chip.',
            },
            {
                selector: '`[data-chat-remove]`',
                marks: 'The button taking an attachment out.',
                styled: 'A small round × over the chip’s corner.',
            },
            {
                selector: '`[data-chat-queued]`',
                marks: 'What was sent while an answer streamed, waiting to go.',
                styled: 'A muted bubble, dashed.',
            },
            {
                selector: '`[data-chat-cancel]`',
                marks: 'The button dropping what is queued.',
                styled: 'A small quiet button.',
            },
            {
                selector: '`[data-chat-stop]`',
                marks: 'The button stopping the answer streaming.',
                styled: 'Shown in place of send while the root has `data-streaming`.',
            },
            {
                selector: '`[data-chat-send]`',
                marks: 'The submit button.',
                styled: 'A filled button.',
            },
            {
                selector: '`[data-chat-send]:disabled`',
                marks: 'Send while there is nothing to send.',
                styled: 'Dimmed.',
            },
        ],
    },
    '/behaviors/autoscroll': {
        sources: ['shared/autoscroll.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-autoscroll-host]`',
                marks: 'The scroller kept at its bottom.',
                styled: 'A fixed height with `overflow-y: auto`.',
            },
            {
                selector: '`[data-autoscroll-host][data-following]`',
                marks: 'The scroller while it is kept at its bottom.',
                styled: 'Nothing, or `overflow-anchor: none` since the parts do the following.',
            },
            {
                selector: '`[data-autoscroll-jump]`',
                marks: 'The button taking the reader back down.',
                styled: 'A small round button pinned over the scroller’s bottom edge.',
            },
            {
                selector: '`[data-autoscroll-jump][hidden]`',
                marks: 'The button while the scroller is following.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-autoscroll-jump][data-unseen]`',
                marks: 'The button once something arrived while the reader was scrolled up.',
                styled: 'A dot or a signal fill on the button.',
            },
        ],
    },
    '/behaviors/tabs': {
        sources: ['shared/tabs.ts'],
        absent: [],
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
    '/behaviors/disclosure': {
        sources: ['shared/disclosure.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-disclosure-button]`',
                marks: 'The button that shows and hides the region.',
                styled: 'A plain button with a chevron after its label.',
            },
            {
                selector: '`[data-disclosure-button][data-open]`',
                marks: 'The button while its region shows; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron rotated 90°.',
            },
            {
                selector: '`[data-disclosure-region]`',
                marks: 'The region the button shows and hides.',
                styled: 'Padded, indented under the button.',
            },
            {
                selector: '`[data-disclosure-region][data-open]`',
                marks: 'The region while it shows.',
                styled: 'A short fade or slide in.',
            },
            {
                selector: '`[data-disclosure-region][hidden]`',
                marks: 'The region while it is shut: `hidden="until-found"`, so find in page still reaches it.',
                styled: 'Padding and border zeroed: `until-found` hides what it holds, not its own box.',
            },
        ],
    },
    '/behaviors/accordion': {
        sources: ['shared/accordion.ts', 'shared/disclosure.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-accordion-button]`',
                marks: "One key's button; it carries `[data-disclosure-button]` too.",
                styled: 'A full-width row with a chevron at its end and a rule above it.',
            },
            {
                selector: '`[data-accordion-button][data-open]`',
                marks: 'The button whose region shows; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron rotated 180°, its label at full strength.',
            },
            {
                selector: '`[data-disclosure-button]`',
                marks: "The same button as `[data-accordion-button]`: each key's parts are a disclosure's.",
                styled: "Nothing more: one rule naming the accordion's part is enough.",
            },
            {
                selector: '`[data-accordion-region]`',
                marks: "One key's region, under its button; it carries `[data-disclosure-region]` too.",
                styled: 'Padded, under its button.',
            },
            {
                selector: '`[data-accordion-region][data-open]`',
                marks: 'The region while it shows.',
                styled: 'A short fade or slide in.',
            },
            {
                selector: '`[data-accordion-region][hidden]`',
                marks: 'A region while it is shut: `hidden="until-found"`, so find in page still reaches it.',
                styled: 'Padding and border zeroed: `until-found` hides what it holds, not its own box.',
            },
            {
                selector: '`[data-disclosure-region]`',
                marks: 'The same region as `[data-accordion-region]`.',
                styled: "Nothing more: one rule naming the accordion's part is enough.",
            },
        ],
    },
    '/behaviors/clamp': {
        sources: ['shared/clamp.ts', 'shared/disclosure.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-clamp-text]`',
                marks: 'The text; it carries `[data-disclosure-region]` too, and its lines are cut in its `style` while it is shut.',
                styled: 'Its type and measure; the cut needs nothing more.',
            },
            {
                selector: '`[data-clamp-text][data-clamped]`',
                marks: 'The text while it is cut to its lines.',
                styled: 'A fade over its last line, from a gradient mask.',
            },
            {
                selector: '`[data-clamp-text][data-open]`',
                marks: 'The text while all of it shows: the opposite of `[data-clamped]`.',
                styled: 'Nothing, or the height eased open.',
            },
            {
                selector: '`[data-disclosure-region]`',
                marks: 'The same element as `[data-clamp-text]`, never hidden: clamped instead.',
                styled: "Nothing more: one rule naming the clamp's part is enough.",
            },
            {
                selector: '`[data-clamp-button]`',
                marks: 'The button showing the rest, and cutting it back; it carries `[data-disclosure-button]` too.',
                styled: 'A link-like button: no fill, accent text.',
            },
            {
                selector: '`[data-clamp-button][data-open]`',
                marks: 'The button while all the text shows; `aria-expanded="true"` marks it too.',
                styled: 'Its chevron turned to point up.',
            },
            {
                selector: '`[data-disclosure-button]`',
                marks: 'The same button as `[data-clamp-button]`.',
                styled: "Nothing more: one rule naming the clamp's part is enough.",
            },
        ],
    },
    '/behaviors/spoiler': {
        sources: ['shared/spoiler.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-spoiler-cover]`',
                marks: 'The button standing in for the content until it is pressed.',
                styled: 'A solid or blurred block with a pointer cursor.',
            },
            {
                selector: '`[data-spoiler-cover][hidden]`',
                marks: 'The cover once the content shows.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-spoiler-content]`',
                marks: 'What the cover hides.',
                styled: 'Its own type; it takes focus once shown, so no outline.',
            },
            {
                selector: '`[data-spoiler-content][hidden]`',
                marks: 'The content while it is covered.',
                styled: 'Nothing: `hidden` takes it out of the layout already.',
            },
            {
                selector: '`[data-spoiler-content][data-open]`',
                marks: 'The content once shown.',
                styled: 'A short fade in.',
            },
        ],
    },
    '/behaviors/pagination': {
        sources: ['shared/pagination.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-pagination-nav]`',
                marks: 'The nav the page links sit in.',
                styled: 'A flex row with a small gap.',
            },
            {
                selector: '`[data-pagination-previous]`',
                marks: 'The link or button to the page before.',
                styled: 'A bordered square button, or an arrow.',
            },
            {
                selector:
                    '`[data-pagination-previous]:is(:disabled, [aria-disabled="true"])`',
                marks: 'The page before while on the first page: `disabled` as a button, `aria-disabled` as a link.',
                styled: 'Dimmed, with the default cursor.',
            },
            {
                selector: '`[data-pagination-page]`',
                marks: "One page's link or button.",
                styled: 'A square button with its number centred.',
            },
            {
                selector: '`[data-pagination-page][data-current]`',
                marks: 'The page on; `aria-current="page"` marks it too.',
                styled: 'Lit: a filled ground and full-strength text.',
            },
            {
                selector: '`[data-pagination-next]`',
                marks: 'The link or button to the page after.',
                styled: 'A bordered square button, or an arrow.',
            },
            {
                selector:
                    '`[data-pagination-next]:is(:disabled, [aria-disabled="true"])`',
                marks: 'The page after while on the last page: `disabled` as a button, `aria-disabled` as a link.',
                styled: 'Dimmed, with the default cursor.',
            },
        ],
    },
    '/behaviors/breadcrumbs': {
        sources: [
            'shared/breadcrumbs.ts',
            'shared/menu.ts',
            'shared/popover.ts',
            'shared/dismissible.ts',
            'shared/anchored.ts',
        ],
        absent: [
            'data-menu-anchor',
            'data-popover-anchor',
            'data-from',
            'data-to',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-breadcrumbs-nav]`',
                marks: 'The nav the trail sits in.',
                styled: 'A flex row, a `/` or `›` drawn between crumbs with `::before`.',
            },
            {
                selector: '`[data-breadcrumbs-link]`',
                marks: "One crumb's link.",
                styled: 'Muted text, underlined on hover.',
            },
            {
                selector: '`[data-breadcrumbs-link][data-current]`',
                marks: 'The crumb for the page itself; `aria-current="page"` marks it too.',
                styled: 'Full-strength text, no underline.',
            },
            {
                selector: '`[data-menu-trigger]`',
                marks: 'The button standing where the middle folds; it carries `[data-popover-trigger]` too.',
                styled: 'A crumb-sized `…` button, no fill.',
            },
            {
                selector: '`[data-menu-trigger][data-open]`',
                marks: 'That button while the folded crumbs show; `aria-expanded="true"` marks it too.',
                styled: 'Pressed: a tinted ground.',
            },
            {
                selector: '`[data-popover-trigger]`',
                marks: 'The same button as `[data-menu-trigger]`: the menu is built on a popover.',
                styled: "Nothing more: one rule naming the menu's part is enough.",
            },
            {
                selector: '`[data-menu]`',
                marks: 'The menu of folded crumbs, a popover; it carries `[data-popover]` too.',
                styled: 'A raised sheet: a column of crumbs, a border, a shadow.',
            },
            {
                selector: '`[data-menu][data-open]`',
                marks: 'The menu while it shows; `:popover-open` matches it too.',
                styled: 'Its `display`, set here: one set on `[data-menu]` alone draws a shut menu.',
            },
            {
                selector: '`[data-menu][data-side]`',
                marks: 'The side of the button it opened on: `top`, `bottom`, `left` or `right`.',
                styled: 'An entrance sliding in from that side.',
            },
            {
                selector: '`[data-popover]`',
                marks: 'The same element as `[data-menu]`.',
                styled: "Nothing more: one rule naming the menu's part is enough.",
            },
            {
                selector: '`[data-breadcrumbs-item]`',
                marks: 'A folded crumb in the menu; it carries `[data-menu-item]` too.',
                styled: "A row of the menu, padded like the menu's other items.",
            },
            {
                selector: '`[data-menu-item]`',
                marks: 'The same link as `[data-breadcrumbs-item]`.',
                styled: 'Lit on `:focus`, which the arrow keys move: a tinted ground.',
            },
        ],
    },
    '/behaviors/scroll-spy': {
        sources: ['shared/scrollSpy.ts', 'shared/sections.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-scroll-spy-host]`',
                marks: 'The index the jumps sit in.',
                styled: 'A column, sticky beside the page it follows.',
            },
            {
                selector: '`[data-scroll-spy-host][data-scrubbing]`',
                marks: 'The index while a pointer drags along it, where `scrub` is on.',
                styled: '`user-select: none` and a grabbing cursor.',
            },
            {
                selector: '`[data-scroll-spy-jump]`',
                marks: "One section's link.",
                styled: 'Muted text with a rule along its left edge.',
            },
            {
                selector: '`[data-scroll-spy-jump][data-current]`',
                marks: 'The link to the section scrolled to; `aria-current="true"` marks it too.',
                styled: 'Lit: full-strength text and an accent rule.',
            },
        ],
    },
    '/behaviors/wizard': {
        sources: ['shared/wizard.ts', 'shared/meter.ts'],
        absent: ['data-indeterminate', 'data-level'],
        rows: [
            {
                selector: '`[data-wizard-step]`',
                marks: "One step's marker in the list of steps.",
                styled: 'A numbered circle and its label, muted.',
            },
            {
                selector: '`[data-wizard-step][data-current]`',
                marks: 'The step on; `aria-current="step"` marks it too.',
                styled: 'Lit: a filled circle and full-strength text.',
            },
            {
                selector: '`[data-wizard-step][data-done]`',
                marks: 'A step before the one on; pressing it goes back to it.',
                styled: 'A check in its circle and a pointer cursor.',
            },
            {
                selector: '`[data-wizard-previous]`',
                marks: 'The button back to the step before.',
                styled: 'A quiet button: outlined, no fill.',
            },
            {
                selector: '`[data-wizard-previous]:disabled`',
                marks: 'The button back while on the first step.',
                styled: 'Dimmed, or hidden with `visibility: hidden`.',
            },
            {
                selector: '`[data-wizard-next]`',
                marks: 'The button on to the step after.',
                styled: 'The primary button: a filled ground.',
            },
            {
                selector: '`[data-wizard-next]:disabled`',
                marks: 'The button on while on the last step, or while `valid` refuses the step on.',
                styled: 'Dimmed, with the default cursor.',
            },
            {
                selector: '`[data-meter]`',
                marks: 'The progress track, its value the step on among the steps.',
                styled: 'A thin rounded bar in a muted ground.',
            },
            {
                selector: '`[data-meter-fill]`',
                marks: 'The fill, as wide as the steps taken are of all of them.',
                styled: 'Full height in the signal color, with a transition on its width.',
            },
        ],
    },
    '/behaviors/resizable': {
        sources: ['shared/resizable.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-resizable-panel]`',
                marks: 'The panel the handle sizes; its size is written to its `style` once dragged.',
                styled: '`flex: none`, so a flex row keeps the size it is given.',
            },
            {
                selector: '`[data-resizable-handle]`',
                marks: "The handle on the panel's edge.",
                styled: 'A thin bar with a `col-resize` cursor.',
            },
            {
                selector:
                    '`[data-resizable-handle][aria-orientation="horizontal"]`',
                marks: "The handle of a panel sized by its height (`axis: 'y'`).",
                styled: 'A thin bar across, with a `row-resize` cursor.',
            },
            {
                selector: '`[data-resizable-handle][data-dragging]`',
                marks: 'The handle while a pointer drags it.',
                styled: 'Lit: an accent fill.',
            },
            {
                selector: '`[data-resizable-handle]:focus-visible`',
                marks: 'The handle the keyboard is on.',
                styled: 'An outline ring, or the accent fill.',
            },
        ],
    },
    '/behaviors/floating': {
        sources: ['shared/floating.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-floating-panel]`',
                marks: 'The panel; where it stands is written to its `style` once moved.',
                styled: 'Where it stands before anyone moves it, on a raised ground with a shadow.',
            },
            {
                selector: '`[data-floating-panel][data-placed]`',
                marks: 'The panel once moved or sized.',
                styled: '`position: fixed`, which its `style` counts from, and a `z-index` over the page.',
            },
            {
                selector: '`[data-floating-panel][data-dragging]`',
                marks: 'The panel while a pointer moves or sizes it.',
                styled: 'A deeper shadow, and `user-select: none`.',
            },
            {
                selector: '`[data-floating-mover]`',
                marks: 'The button that moves it.',
                styled: 'A `move` cursor, and `touch-action: none` so a finger drags it rather than the page.',
            },
            {
                selector: '`[data-floating-mover]:focus-visible`',
                marks: 'The button while the keyboard is on it, when the arrow keys move the panel.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-floating-description]`',
                marks: 'The words saying which keys move and size it.',
                styled: 'Small and muted, or visually hidden.',
            },
            {
                selector: '`[data-floating-grip]`',
                marks: 'A grip that sizes it.',
                styled: 'Absolutely placed on its side, with `touch-action: none`.',
            },
            {
                selector: '`[data-floating-grip][data-side="bottom-right"]`',
                marks: 'The grip on one side or corner, named as `grip` was handed it.',
                styled: 'That corner, with its `nwse-resize` cursor.',
            },
        ],
    },
    '/behaviors/pan-zoom': {
        sources: ['shared/panZoom.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-pan-zoom-surface]`',
                marks: 'The surface the wheel, pointers and keys move.',
                styled: '`overflow: hidden`, `touch-action: none` and a grab cursor.',
            },
            {
                selector: '`[data-pan-zoom-surface]:focus-visible`',
                marks: 'The surface while the keyboard is on it.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-pan-zoom-content]`',
                marks: 'What moves inside the surface; its transform is written to its `style`.',
                styled: 'Its own size; nothing else, since the transform places it.',
            },
        ],
    },
    '/behaviors/chart': {
        sources: [
            'shared/chart/chart.ts',
            'shared/element/elementSize.ts',
            'shared/dismissible.ts',
            'shared/announce.ts',
            'shared/anchored.ts',
        ],
        absent: [
            'data-element-size-host',
            'data-dismissible-host',
            'data-dismissible-inside',
            'data-announce-polite',
            'data-announce-assertive',
        ],
        rows: [
            {
                selector: '`[data-chart-root]`',
                marks: 'The chart: the `<svg>` or element its marks draw in.',
                styled: 'A height and a full width; the marks draw in `currentColor`, so its `color` is theirs.',
            },
            {
                selector: '`[data-chart-root][data-measured]`',
                marks: 'A root measured at its own size, rather than drawn at the guess a server page paints.',
                styled: 'Marks eased in only from here, so a hydrating chart does not animate from the guess.',
            },
            {
                selector: '`[data-chart-root][data-hovering]`',
                marks: 'A root whose crosshair is on an x, by the pointer or the arrows.',
                styled: 'Marks dimmed, so the crosshair and its points stand out.',
            },
            {
                selector: '`[data-chart-root]:focus-visible`',
                marks: 'The chart, when the keyboard is on it.',
                styled: 'An outline ring.',
            },
            {
                selector: '`[data-chart-grid]`',
                marks: 'A gridline; `data-axis` is `y` for a line across, `x` for a line down.',
                styled: 'A faint stroke: it is drawn at `stroke-opacity: 0.2` already.',
            },
            {
                selector: '`[data-chart-zero]`',
                marks: 'The zero line, where the range crosses it; `data-axis` as a gridline.',
                styled: 'A full-strength stroke, darker than the gridlines.',
            },
            {
                selector: '`[data-chart-tick]`',
                marks: 'A tick label; `data-axis` says which axis: `x` or `y`.',
                styled: 'Small muted text.',
            },
            {
                selector: '`[data-chart-tick][data-axis="x"]`',
                marks: 'A tick label under the plot, rather than beside it.',
                styled: 'Nudged down off the plot with a margin or a `translate`.',
            },
            {
                selector: '`[data-chart-line]`',
                marks: "A line series' path.",
                styled: 'A stroke width of 2; dashed for a target.',
            },
            {
                selector: '`[data-chart-area]`',
                marks: "An area series' path.",
                styled: 'A translucent fill, so what it covers still reads.',
            },
            {
                selector: '`[data-chart-columns]`',
                marks: "The group holding a column series' bars.",
                styled: "The series' color, set once for all its bars.",
            },
            {
                selector: '`[data-chart-bar]`',
                marks: 'One column.',
                styled: 'A fill in its series color, with a transition on `x`, `y`, `width` and `height`.',
            },
            {
                selector: '`[data-chart-bar][data-disabled]`',
                marks: 'A column whose x takes no pick.',
                styled: 'Faded: a lower opacity.',
            },
            {
                selector: '`[data-chart-point]`',
                marks: 'A dot on a series, at a value or where the crosshair crosses it.',
                styled: "A small filled circle in its series' color.",
            },
            {
                selector: '`[data-series]`',
                marks: 'Every mark of one series, and a readout value of it: `0`, `1`, … in the order the series are given.',
                styled: 'A `color` per series, which every mark drawn in `currentColor` takes.',
            },
            {
                selector: '`[data-chart-crosshair]`',
                marks: 'The line down the plot at the x being read.',
                styled: 'A thin muted stroke, often dashed.',
            },
            {
                selector: '`[data-chart-readout]`',
                marks: 'The readout: the popover beside the crosshair.',
                styled: 'A small raised box: border, ground, padding and a shadow, as wide as what it says.',
            },
            {
                selector: '`[data-chart-readout][data-side]`',
                marks: 'The side of the crosshair the readout opens on, the one with more plot: `left` or `right`.',
                styled: 'Nothing usually; an arrow drawn toward the crosshair turns by it.',
            },
            {
                selector: '`[data-chart-readout][data-disabled]`',
                marks: 'A readout at an x that takes no pick.',
                styled: 'Muted text.',
            },
            {
                selector: '`[data-chart-readout-x]`',
                marks: "The readout's heading: the x it reads.",
                styled: 'Bold or muted, above the values.',
            },
            {
                selector: '`[data-chart-readout-value]`',
                marks: "One series' value in the readout, carrying its `data-series`.",
                styled: 'A line of text in its series color, or led by a swatch of it.',
            },
        ],
    },
    '/behaviors/pie': {
        sources: [
            'shared/chart/pie.ts',
            'shared/tooltip/tip.ts',
            'shared/dismissible.ts',
        ],
        absent: [
            'data-tooltip-anchor',
            'data-dismissible-host',
            'data-dismissible-inside',
        ],
        rows: [
            {
                selector: '`[data-pie-svg]`',
                marks: 'The pie: the `<svg>` its slices draw in.',
                styled: 'A square size; the slices stroke in `currentColor`, so its `color` is theirs.',
            },
            {
                selector: '`[data-pie-slice]`',
                marks: 'One slice, drawn as a stroked arc.',
                styled: 'A transition on `stroke-dasharray` and `stroke-dashoffset`, and a lower opacity on `:hover`.',
            },
            {
                selector: '`[data-pie-slice][data-series]`',
                marks: 'A slice by its place in the list: `0`, `1`, …',
                styled: 'A `color` per slice, which its stroke takes.',
            },
            {
                selector: '`[data-pie-slice][data-disabled]`',
                marks: 'A slice that takes no pick.',
                styled: 'Faded: a lower opacity.',
            },
        ],
    },
    '/behaviors/sparkline': {
        sources: ['shared/chart/sparkline.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-sparkline-svg]`',
                marks: 'The sparkline: the `<svg>` its marks draw in.',
                styled: 'A small fixed size in a cell; the marks draw in `currentColor`, so its `color` is theirs.',
            },
            {
                selector: '`[data-sparkline-svg][data-trend]`',
                marks: 'The way it moved, last value against first: `up`, `down` or `flat`.',
                styled: 'A color per trend: green up, red down, muted flat.',
            },
            {
                selector: '`[data-sparkline-line]`',
                marks: 'The line through the values.',
                styled: 'A stroke width of 2.',
            },
            {
                selector: '`[data-sparkline-area]`',
                marks: 'The area under the line.',
                styled: 'A faint fill: it is drawn at `fill-opacity: 0.15` already.',
            },
            {
                selector: '`[data-sparkline-bar]`',
                marks: 'The bars, one path for all of them.',
                styled: 'A fill in the sparkline color.',
            },
            {
                selector: '`[data-sparkline-dot]`',
                marks: 'The dot at the last value.',
                styled: 'A round stroke wide enough to read as a dot.',
            },
        ],
    },
    '/behaviors/meter': {
        sources: ['shared/meter.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-meter]`',
                marks: 'The track, carrying `role`, the `aria-value` attributes and `--fraction`.',
                styled: 'A thin rounded bar in a muted ground.',
            },
            {
                selector: '`[data-meter][data-level]`',
                marks: 'Where the value falls among the bands: `low`, `middle` or `high`.',
                styled: 'The fill recolored by level: red while low.',
            },
            {
                selector: '`[data-meter][data-indeterminate]`',
                marks: 'A progress bar whose value is not known.',
                styled: 'A moving stripe or a pulse in place of a fill.',
            },
            {
                selector: '`[data-meter-fill]`',
                marks: 'The fill, as wide as the value is along the range.',
                styled: 'Full height and rounded, in the signal color, with a transition on its width.',
            },
        ],
    },
    '/behaviors/dismissible': {
        sources: ['shared/dismissible.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-dismissible-host]`',
                marks: 'The element a press outside or an Escape closes.',
                styled: 'Nothing for the mark itself: the panel is drawn as the app draws it.',
            },
            {
                selector: '`[data-dismissible-inside]`',
                marks: 'An element a press on is not outside: the button that opens the host.',
                styled: 'Nothing: it is a hook for a rule, not a look.',
            },
        ],
    },
    '/behaviors/copy': {
        sources: ['shared/copy.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-copy-host]`',
                marks: 'The element a click copies from, or that holds the buttons that copy.',
                styled: 'A pointer cursor where it is the button itself.',
            },
            {
                selector: '`[data-copied]`',
                marks: 'The element clicked, for `copiedFor` milliseconds after its copy landed.',
                styled: 'Its label swapped: "Copy" hidden and "Copied" shown, by `group-data-copied:`.',
            },
        ],
    },
    '/behaviors/highlight': {
        sources: ['shared/highlight.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-highlight-match]`',
                marks: 'The element a run that matched the search is spread on, `<mark {...run.match}>`.',
                styled: 'A tint behind the matched text, or bold, in place of the browser’s yellow.',
            },
        ],
    },
    '/behaviors/hotkeys': {
        sources: ['shared/hotkeys.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-hotkeys-host]`',
                marks: 'The element whose key presses run the bindings; on `<window>` there is no element, and it marks nothing.',
                styled: 'Nothing: the shortcut is what it adds, and a `<kbd>` beside it, as `keyLabel` writes it, is what shows.',
            },
        ],
    },
    '/behaviors/scroll-edges': {
        sources: ['shared/scrollEdges.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-scroll-edges-host]`',
                marks: 'The scrolling element the edges are read from.',
                styled: 'Nothing for the mark itself: it needs `overflow: auto` to scroll at all.',
            },
            {
                selector: '`[data-scrollable~="top"]`',
                marks: 'A scroller with content beyond an edge; `data-scrollable` holds `top`, `bottom`, `start` or `end`, as many as apply.',
                styled: 'Faded or shadowed at that edge: a `mask` gradient, one per token with `~=`.',
            },
        ],
    },
    '/behaviors/element-size': {
        sources: ['shared/element/elementSize.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-element-size-host]`',
                marks: 'The element whose size is read.',
                styled: 'Nothing: it is the measured element, and the reading is what styles anything.',
            },
        ],
    },
    '/behaviors/resize-iframe': {
        sources: ['shared/element/resizeIframe.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-resize-iframe-host]`',
                marks: 'The frame whose height is written, as a `style` property in pixels.',
                styled: 'Nothing for the mark: the frame keeps its own width and border, and drops its height.',
            },
        ],
    },
    '/behaviors/element-visible': {
        sources: ['shared/element/elementVisible.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-element-visible-host]`',
                marks: 'The element whose visibility is read.',
                styled: 'Nothing: it is the watched element, and the reading is what styles anything.',
            },
        ],
    },
    '/behaviors/element-rect': {
        sources: ['shared/element/elementRect.ts'],
        absent: [],
        rows: [
            {
                selector: '`[data-element-rect-host]`',
                marks: 'The element whose rectangle is read.',
                styled: 'Nothing: it is the measured element, and the reading is what styles anything.',
            },
        ],
    },
}
