/** A drawing opened from an SVG file, for the tools that work on one. */

import { placeArtwork } from '../core/shape/cutOutline'
import { flattenSvg } from '../core/svg/flatten'
import { parseSvg } from '../core/svg/parse'
import type { FlatDoc } from '../core/svg/types'
import { type ProjectPiece, type SessionStore, type SourceFile, filePiece, textOf } from './toolProject'

/** Reads an SVG file as a drawing. Throws, in words for the user, when nothing in it is drawn. */
export function readDrawing(file: SourceFile): FlatDoc {
  const doc = flattenSvg(parseSvg(textOf(file)))
  if (!placeArtwork(doc, null)) throw new Error('Nothing is drawn in that file. Text has to be converted to outlines first.')
  return doc
}

/** A drawing a tool has in hand, with the file it came from as it was opened, which a project carries. */
export interface OpenedDrawing {
  name: string
  doc: FlatDoc
  source: SourceFile
}

/** Opens a file as a drawing. `read` is for a tool that asks more of a drawing than that something is drawn. */
export function openDrawing(file: SourceFile, read: (file: SourceFile) => FlatDoc = readDrawing): OpenedDrawing {
  return { name: file.name, doc: read(file), source: file }
}

/** A drawing a tool has in hand, as a piece of the tool's project. */
export function drawingPiece(options: {
  id: string
  /** what it is, for a sentence: "The logo" */
  what: string
  /** the store that holds the drawing while it is open, for undo and redo */
  session: SessionStore
  watch(onChange: () => void): () => void
  get(): OpenedDrawing | null
  set(drawing: OpenedDrawing | null): void
  read?: (file: SourceFile) => FlatDoc
}): ProjectPiece {
  return filePiece({
    id: options.id,
    what: options.what,
    session: options.session,
    watch: options.watch,
    get() {
      const drawing = options.get()
      return drawing ? { source: drawing.source, with: {} } : null
    },
    open(file) {
      const drawing = openDrawing(file, options.read)
      return () => options.set(drawing)
    },
    clear: () => options.set(null)
  })
}
