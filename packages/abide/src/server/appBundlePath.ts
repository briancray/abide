/** The `.app` an app shown as `name` is written as in `directory`: a `/` in the name is no path. 38.78. */
export function appBundlePath(directory: string, name: string): string {
    return `${directory}/${name.replaceAll('/', '-')}.app`
}
