import { markdown } from '@abide/abide'

import CodeWithCopy from './CodeWithCopy.abide'

export const shell = markdown.fence('sh', { draw: CodeWithCopy })
