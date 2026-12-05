// THE FRACTION, WITH A STATED DENOMINATOR. Not a timer — the engine lane's primary
// export is the number that says whether changing a layer can matter at all.
//
// Two reactive-core rewrites landed as no-ops because the path they improved is 0.055
// of a 1.45 ms op: the ceiling was 4% and both changes were inside the noise. A
// denominator that is optional is a denominator somebody omits, so it is required,
// and so is the threshold — "the expectation is that this layer is a few percent" is
// a prediction and gives nobody a reason to stop, where a frame or an interaction
// budget is a threshold and does.

import { THRESHOLDS } from '../report/THRESHOLDS.ts'
import type { Trace } from './Trace.ts'

/** Which measure is the layer, which is the op, and the threshold the op is judged against. */
export type SharesSpec = {
    /** The numerator, by the name the code under test measured it under. */
    layer: string
    /** The denominator. The WHOLE op somebody waits on, not the layer's parent. */
    of: string
    /** The perception threshold the op is judged against: `frame` (16.7 ms) or `interaction` (100 ms). Required, so a share is read against a budget rather than an expectation. */
    threshold: keyof typeof THRESHOLDS
}

/** The fraction of an op one layer took, and whether that can matter to a user. */
export type Shares = {
    /** The op's measure name, as `of` named it. */
    op: string
    /** The layer's measure name, as `layer` named it. */
    layer: string
    /** How long the layer took, in nanoseconds. */
    layerNanoseconds: number
    /** How long the whole op took, in nanoseconds. */
    opNanoseconds: number
    /**
     * The share, which is also the CPU ceiling.
     *
     * An optimization is capped by the fraction of the op it touches.
     */
    ceilingCpu: number
    /**
     * The ceiling a user would experience: zero whenever the op is under one frame.
     *
     * Click -> paint is frame quantized, so removing 4.3% of an op that gets rounded up to the
     * next frame boundary changes observed latency by exactly nothing. CPU is for seeing which
     * way the headroom runs and is never quoted as latency.
     */
    ceilingObserved: number
    /** The threshold the op was judged against, as `threshold` named it. */
    threshold: keyof typeof THRESHOLDS
    /** Whether the op took less than one frame (16.7 ms). */
    underOneFrame: boolean
    /** Whether the op took as long as its threshold or longer. */
    overTheThreshold: boolean
}

/** Every measure in the trace with this name, in trace order. */
export function measuresNamed(trace: Trace, name: string): Trace['measures'] {
    const found: Trace['measures'] = []
    for (const measure of trace.measures)
        if (measure.name === name) found.push(measure)
    return found
}

/**
 * Total nanoseconds of every measure with this name. Throws when there is none.
 *
 * Summed over every measure of that name — an op measured once, or a layer that ran several
 * times.
 */
export function durationOf(trace: Trace, name: string): number {
    const found = measuresNamed(trace, name)
    if (found.length === 0)
        throw new Error(
            `no measure named "${name}" in the trace of "${trace.op}"`,
        )
    let nanoseconds = 0
    for (const measure of found)
        nanoseconds += measure.endNanoseconds - measure.startNanoseconds
    return nanoseconds
}

/**
 * The fraction of one op a named layer took, with the op as the stated denominator.
 *
 * Throws on a denominator that is not exactly one measure, a missing
 * layer, a layer running outside the op, or an op of zero length.
 */
export function shares(trace: Trace, spec: SharesSpec): Shares {
    const denominators = measuresNamed(trace, spec.of)
    const [op] = denominators
    if (op === undefined || denominators.length !== 1)
        throw new Error(
            `shares("${spec.of}") found ${denominators.length} measures named "${spec.of}" in the trace of "${trace.op}". The denominator is one op somebody waits on.`,
        )
    const numerators = measuresNamed(trace, spec.layer)
    if (numerators.length === 0)
        throw new Error(
            `shares("${spec.of}") found no measure named "${spec.layer}". The code under test emits the marks; the sampler at ~1 ms cannot resolve a layer inside a 1.45 ms op.`,
        )

    // CONTAINMENT IS CHECKED, not assumed. A layer that also runs OUTSIDE the op — a second flush, an
    // idle pass — is a throw, not a smaller fraction.
    let layerNanoseconds = 0
    for (const run of numerators) {
        if (
            run.startNanoseconds < op.startNanoseconds ||
            run.endNanoseconds > op.endNanoseconds
        )
            throw new Error(
                `shares("${spec.of}") found "${spec.layer}" running outside it. A layer that runs outside the op is a throw, not a smaller fraction.`,
            )
        layerNanoseconds += run.endNanoseconds - run.startNanoseconds
    }

    const opNanoseconds = op.endNanoseconds - op.startNanoseconds
    if (opNanoseconds <= 0)
        throw new Error(
            `shares("${spec.of}") measured the op at ${opNanoseconds} ns. There is no fraction of zero.`,
        )
    const ceilingCpu = layerNanoseconds / opNanoseconds
    const underOneFrame = opNanoseconds < THRESHOLDS.frame
    return {
        op: spec.of,
        layer: spec.layer,
        layerNanoseconds,
        opNanoseconds,
        ceilingCpu,
        ceilingObserved: underOneFrame ? 0 : ceilingCpu,
        threshold: spec.threshold,
        underOneFrame,
        overTheThreshold: opNanoseconds >= THRESHOLDS[spec.threshold],
    }
}
