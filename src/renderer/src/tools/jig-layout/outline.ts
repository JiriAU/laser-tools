import { type SourceFile, textOf } from '../../app/toolProject'
import type { Subpath } from '../../core/bezier/cubic'
import { outlineItem } from '../../core/jig/layout'
import { flattenSvg } from '../../core/svg/flatten'
import { parseSvg } from '../../core/svg/parse'
import type { FlatNode } from '../../core/svg/types'
import { MM_PER_INCH } from '../../core/svg/units'
import type { Outline } from './store'

function allSubpaths(node: FlatNode, out: Subpath[] = []): Subpath[] {
  if (node.type === 'group') node.children.forEach((c) => allSubpaths(c, out))
  else if (node.type === 'path') out.push(...node.subpaths)
  return out
}

/** Reads the outline of an item from an SVG file, at the size the file gives. Throws, in words for the user, when it has none. */
export function readJigOutline(file: SourceFile): Outline {
  const doc = flattenSvg(parseSvg(textOf(file)))
  const unitsToMm = doc.physicalMm && doc.artboard.width > 0 ? doc.physicalMm.width / doc.artboard.width : MM_PER_INCH / 96
  const shape = outlineItem(allSubpaths(doc.root), unitsToMm)
  if (!shape || shape.kind !== 'outline') throw new Error('No outline was found in that file. It needs at least one drawn shape; convert text to outlines first.')
  return shape
}
