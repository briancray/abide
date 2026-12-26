/** What an `elementSize`, an `elementVisible` or an `elementRect` hands its measurements to. */
export class Measured<Value> {
    target: (value: Value) => void
    // What the target was last handed, so the same measurement is not handed over twice.
    last: Value | undefined = undefined

    constructor(target: (value: Value) => void) {
        this.target = target
    }

    write(value: Value): void {
        this.last = value
        this.target(value)
    }
}
