import { directiveOf } from './classifyTemplate.ts'
import type { AbideFile } from './parseAbide.ts'
import { fileBody, visitBodies } from './TemplateNode.ts'

/**
 * Every class a `class:name` directive in `files` writes, sorted and once each.
 *
 * 34.36 — what a stylesheet tool scanning the source cannot read: `class:line-through` is a variant
 * Tailwind does not know, and the compiled module that names the class is one its bundler plugin
 * never scans, so the class shipped with no rule behind it.
 */
export function classDirectiveNames(
    files: Iterable<{ file: AbideFile }>,
): string[] {
    const names = new Set<string>()
    for (const { file } of files)
        visitBodies(fileBody(file), undefined, (body) => {
            for (const node of body.children) {
                if (node.kind !== 'element') continue
                for (const attribute of node.attributes)
                    if (directiveOf(attribute) === 'class')
                        names.add(attribute.name.slice('class:'.length))
            }
            return undefined
        })
    return [...names].sort()
}
