/**
 * `run` once in the next frame, however often it is asked for before then: a scroll fires many times
 * a frame, and the layout `run` reads is laid out once. The frame is cleared before `run`, so one it
 * asks for is the frame after.
 */
export function oncePerFrame(run: () => void): {
    ask: () => void
    cancel: () => void
} {
    let frame = 0
    const ran = (): void => {
        frame = 0
        run()
    }
    return {
        ask: () => {
            if (frame === 0) frame = requestAnimationFrame(ran)
        },
        cancel: () => {
            if (frame !== 0) cancelAnimationFrame(frame)
            frame = 0
        },
    }
}
