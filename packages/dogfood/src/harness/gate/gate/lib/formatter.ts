const NUMBER = new Intl.NumberFormat('en-US')

/** One formatter for every value, built once. */
export const formatter = {
    format: (value: number): string => NUMBER.format(value),
}
