/**
 * 32.90, 53.113 — whether `target` is laid out in a horizontal writing mode, where an observed box's
 * block size is its height and its inline size its width; a vertical one swaps them. Read through the
 * target's own window, so an element inside a frame answers by the frame's styles.
 */
export function writtenHorizontally(target: Element): boolean {
    const view = target.ownerDocument.defaultView
    const writingMode =
        view === null ? '' : view.getComputedStyle(target).writingMode
    return writingMode === '' || writingMode === 'horizontal-tb'
}
