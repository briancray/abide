/**
 * 32.38 — AN ELEMENT LEAVING UNDER AN ANIMATION. A `bind:element` callback's `Disposer` that hands
 * back a thenable — `element.animate(…).finished` — keeps the nodes holding that element in the
 * document until it settles, wherever a region or a row removes them, and removes them then.
 *
 * AT THE NODE, NOT AT EACH CALLER: an arm's swap, a row the reconcile drops and a list emptied all
 * remove through `removeUntil` and `removeRow`, and what is leaving is a property of the element, not
 * of which of them reached it. A page with nothing leaving pays one `size` read per node removed.
 */
// One record per EXIT: an element may have two, and a node may hold several elements leaving.
type Exit = { element: Element; held: ChildNode[] }
const LEAVING = new Set<Exit>()

/** Holds `element`'s removal until `settling` settles. */
export function holdWhileLeaving(
    element: Element,
    settling: PromiseLike<unknown>,
): void {
    const exit: Exit = { element, held: [] }
    LEAVING.add(exit)
    const done = (): void => {
        LEAVING.delete(exit)
        // Through `leave`: another exit still running holds the node in its turn.
        for (const node of exit.held) leave(node)
    }
    settling.then(done, done)
}

/** Whether any element is leaving, so a removal has to ask each node whether it holds one. */
export function anyLeaving(): boolean {
    return LEAVING.size !== 0
}

/** Removes `node`, or holds it where it is while an element it holds is leaving. */
export function leave(node: ChildNode): void {
    if (LEAVING.size !== 0)
        for (const exit of LEAVING)
            if (node === exit.element || node.contains(exit.element)) {
                exit.held.push(node)
                return
            }
    node.remove()
}
