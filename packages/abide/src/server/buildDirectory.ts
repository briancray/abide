import { packageDirectory } from './packageDirectory.ts'

/** Where the build of the app under `root` goes: `.abide` in its package. 38.27. */
export function buildDirectory(root: string): string {
    return `${packageDirectory(root)}/.abide`
}
