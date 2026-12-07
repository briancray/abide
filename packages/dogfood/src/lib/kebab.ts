/** `tooltipHost` as `tooltip-host`, the way a part's `data-` attribute spells its name (49.3). */
export function kebab(name: string): string {
    return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}
