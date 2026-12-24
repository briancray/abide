/**
 * How long a test waits for what it REQUIRES before calling it a hang. Never how long the work ought to
 * take: a passing test costs nothing by it, and a loaded machine stretches a 200 ms step past any
 * number chosen to fit the step. Under the gate's one deadline (`scripts/testDeadline.ts`), so the test
 * that gives up says what never came. A wait meant to run OUT — nothing arrived — is the length it takes.
 */
export const HANG_MILLISECONDS = 60_000
