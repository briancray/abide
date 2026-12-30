import { regionMarkup } from '#shared/anchorMarkup.ts'

import { callsMadeSoFar, deferBuild, refuseDocument } from './deferredBuilds.ts'
import { type Component, type Rendered, setUpComponent } from './render.ts'
import { TAGGED } from './TAGGED.ts'

/**
 * One component invocation's body markup, wrapped in region anchors; its head goes onto `heads`.
 *
 * 32.17 on the server — one invocation, rendered where it stands. The child is a function of its
 * props record and hands back its head and its body apart, the same pair a page hands `render`.
 *
 * THE ANCHORS ARE THE PARENT'S PROBLEM, not the child's: how many top-level nodes the child writes
 * is a fact about another file, so the nodes after the invocation cannot be addressed by counting
 * and the region is what makes the child's markup one thing to walk to. It is the pair `{#if}`
 * already uses, so the client's walk (`regionHere`) needs no second case.
 *
 * 39.1 — the child's head contributions are pushed onto the caller's, so a `<head>` in a component
 * reaches the document the way a page's does. The array is the caller's, which is what keeps the
 * order the tree order.
 *
 * 32.36 — A TAG CHOOSING BY A VALUE (32.34) MAY CHOOSE NOTHING, and writes the pair alone: the
 * region is still there for the browser to fill when the value arrives. 32.23 — so does a record
 * whose `{...expr}` has not landed, which `slotValue` hands over as `undefined`.
 */
export function renderComponent(
    component: Component | undefined | null,
    props: Record<string, () => unknown> | undefined,
    heads: string[],
): string {
    if (component == null || props === undefined) return regionMarkup('')
    const callsFrom = callsMadeSoFar()
    // 39.5 — THE HEAD'S SLOT IS TAKEN BEFORE THE CHILD IS SET UP, as `render` takes a level's: setting
    // it up renders what it holds between its tags, which pushes those heads as it goes. Pushed
    // after, the child's head landed behind theirs, so the server ranked a component under the ones
    // it holds and painted the outer `<title>`, where the browser, ranking by mount order, wrote the
    // inner one on the first change.
    const slot = heads.push('') - 1
    const rendered = setUpComponent(
        ((component as { [TAGGED]?: Component | undefined })[TAGGED] ??
            component) as (props: Record<string, () => unknown>) => Rendered,
        props,
    )
    // 41.28 — A CHILD WHOSE SETUP MADE A CALL, OR WHOSE MARKUP READS A BARE PROBE, ANSWERS AS A PAGE
    // DOES, with a `scope` and its build left for the first read, and is built after the turn where a
    // page is being built.
    if ('scope' in rendered) {
        const deferred = deferBuild(rendered, heads, callsFrom)
        if (deferred !== undefined) {
            heads[slot] = deferred.head
            return deferred.body
        }
    }
    refuseDocument(rendered)
    heads[slot] = rendered.head
    return regionMarkup(rendered.body)
}
