import { reactive } from '@abide/abide'

export const sharedCount = reactive.shared(() => 1)
