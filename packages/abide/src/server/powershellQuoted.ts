/** `text` as a PowerShell string nothing in it is read inside. */
export function powershellQuoted(text: string): string {
    return `'${text.replaceAll("'", "''")}'`
}
