export async function* primeCounts(limit: number, block: number) {
    let count = 0
    for (let number = 2; number < limit; number += 1) {
        let prime = true
        for (let divisor = 2; divisor * divisor <= number; divisor += 1)
            if (number % divisor === 0) {
                prime = false
                break
            }
        if (prime) count += 1
        if (number % block === 0) yield count
    }
}
