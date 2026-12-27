import { create } from 'zustand'
import { type FixCounts, addCounts } from '../../core/preflight/fix'
import type { FixedDoc } from '../../core/preflight/onTumbler'
import { type FitBox, collectImages, sourceRect } from '../../core/svg/document'
import { countPaths, flattenSvg } from '../../core/svg/flatten'
import { parseSvg } from '../../core/svg/parse'
import type { FlatDoc } from '../../core/svg/types'
import { bytesToDataUrl, decodeImage, getDecoded, pruneDecoded, sniffImageType } from './images'
import { forgetSources } from './rasterClient'
import { useSettings } from './store'

export interface LoadedArtwork {
  /** stays the same for as long as the file is loaded */
  id: string
  name: string
  kind: 'svg' | 'image'
  /** the file as it was opened, so that a project can carry it */
  bytes: Uint8Array
  /** the drawing as it is used: as it was opened, or as the quick fix of the artwork check left it */
  doc: FlatDoc
  /** set while the quick fix is in place */
  repair?: Repair
  stats: { paths: number; images: number; segments: number }
  /** pattern: size of this shape relative to the others */
  scale: number
  /** set when the artwork was made inside the app and not opened from a file */
  generated?: { kind: 'qr'; key: string; squares: number }
}

/** The quick fix of the artwork check, for as long as its drawing is the one in use. */
export interface Repair {
  /** the drawing as it was opened */
  original: FlatDoc
  /** what was repaired, in all */
  done: FixCounts
  /** a number of its own for every repaired drawing, which tells a project that the artwork has changed */
  at: number
}

/** Artwork made inside the app, before the store gives it its place among the loaded files. */
export type MadeArtwork = Omit<LoadedArtwork, 'id' | 'scale' | 'repair'>

export interface ArtworkFile {
  name: string
  bytes: Uint8Array
}

/** A file of a saved project: at its saved size, and with the quick fix it was saved with. */
export interface SavedArtworkFile extends ArtworkFile {
  scale: number
  /** the repaired drawing, as an SVG in the coordinates of the file */
  repair?: { svg: string; done: FixCounts }
}

interface ArtworkStore {
  /** every loaded file. A pattern uses all of them as its shapes; the other design types use the first. */
  items: LoadedArtwork[]
  /** the first loaded file, or null */
  artwork: LoadedArtwork | null
  error: string | null
  busy: boolean
  /** Load one file in place of everything loaded so far. */
  load(name: string, bytes: Uint8Array): Promise<void>
  /** Take artwork made inside the app, in place of everything loaded so far. */
  use(artwork: MadeArtwork): void
  /** Add files to the ones already loaded. */
  add(files: ArtworkFile[]): Promise<void>
  remove(id: string): void
  setScale(id: string, scale: number): void
  clear(): void
  /**
   * Put the quick fix's drawings in place of the ones it was made for. `from` are those: artwork
   * that was loaded or changed while the fix was worked out is left alone. Says whether anything
   * was put in place.
   */
  repair(from: FlatDoc[], fixed: (FixedDoc | null)[]): boolean
  /** Back to the drawings as they were opened. */
  unrepair(): void
  /**
   * Put the files of a saved project in place of everything loaded, each at its saved size.
   * `whenRead` runs once the files are read, just before they are shown: the place to set the
   * settings that go with them, so that the two change together.
   * Resolves to what could not be read, as sentences for the user.
   */
  restore(files: SavedArtworkFile[], whenRead?: () => void): Promise<string[]>
  /**
   * For undo and redo: put back files as they were loaded before, with what was read from them.
   * `whenReady` runs just before they are shown, as in `restore`. A promise when the pixels of
   * their pictures, which went when the files did, have to be read again first.
   */
  putBack(items: LoadedArtwork[], whenReady?: () => void): void | Promise<void>
}

let nextId = 1
let nextRepair = 1

function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/^\uFEFF/, '')
  return /<svg[\s>]/i.test(head) || /^\s*<\?xml/i.test(head) || /^\s*<!DOCTYPE svg/i.test(head)
}

/** Reads an SVG or a picture as artwork. Throws, in words for the user, when it is neither or holds nothing to engrave. */
async function readArtworkFile(name: string, bytes: Uint8Array): Promise<LoadedArtwork> {
  const id = `art-${nextId++}`
  const imageType = sniffImageType(bytes)
  if (imageType) {
    const href = await bytesToDataUrl(bytes, imageType)
    const img = await decodeImage(href)
    const doc: FlatDoc = {
      artboard: { x: 0, y: 0, width: img.width, height: img.height },
      physicalMm: null,
      root: {
        type: 'group',
        children: [{ type: 'image', href, matrix: [img.width, 0, 0, img.height, 0, 0], opacity: 1 }]
      },
      diagnostics: []
    }
    return { id, name, kind: 'image', bytes, doc, stats: { paths: 0, images: 1, segments: 0 }, scale: 1 }
  }
  if (!looksLikeSvg(bytes)) {
    throw new Error('This file type is not supported. Use SVG, PNG or JPG.')
  }
  const text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, '')
  const doc = flattenSvg(parseSvg(text))
  for (const img of collectImages(doc.root)) await decodeImage(img.href)
  const stats = countPaths(doc.root)
  if (stats.paths === 0 && stats.images === 0) {
    throw new Error('Nothing in this SVG can be engraved. If it only contains text, convert the text to outlines first.')
  }
  return { id, name, kind: 'svg', bytes, doc, stats, scale: 1 }
}

/** A repaired drawing from a project, in place of the drawing of the file it was made from. */
async function withRepair(artwork: LoadedArtwork, saved: { svg: string; done: FixCounts }): Promise<LoadedArtwork> {
  const read = flattenSvg(parseSvg(saved.svg))
  for (const img of collectImages(read.root)) await decodeImage(img.href)
  const stats = countPaths(read.root)
  if (stats.paths === 0 && stats.images === 0) throw new Error('nothing drawn')
  // what reading the file had to say is still true of it
  const doc: FlatDoc = { ...read, diagnostics: artwork.doc.diagnostics }
  return { ...artwork, doc, stats, repair: { original: artwork.doc, done: saved.done, at: nextRepair++ } }
}

/** Keep the pixels of the images still in use, here and in the image worker. */
function releaseUnused(items: LoadedArtwork[]): void {
  const keep = new Set<string>()
  for (const item of items) for (const img of collectImages(item.doc.root)) keep.add(img.href)
  pruneDecoded(keep)
  forgetSources()
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Generated artwork is always placed whole and unstretched; files follow the Fit and Use settings. */
export function artworkBoxFor(artwork: LoadedArtwork | null, box: FitBox): FitBox {
  return artwork?.generated ? 'artboard' : box
}

/** Keep a logo's proportions the same as the artwork's. */
function matchLogoShape(artwork: LoadedArtwork): void {
  const s = useSettings.getState()
  if (!s.logo.lockAspect) return
  const src = sourceRect(artwork.doc, artworkBoxFor(artwork, s.artworkBox))
  if (src.width > 0 && src.height > 0) {
    s.patchLogo({ height: +((s.logo.width * src.height) / src.width).toFixed(3) })
  }
}

export const useArtwork = create<ArtworkStore>((set, get) => {
  const setItems = (items: LoadedArtwork[]): void => {
    releaseUnused(items)
    set({ items, artwork: items[0] ?? null })
  }
  return {
    items: [],
    artwork: null,
    error: null,
    busy: false,
    async load(name, bytes) {
      set({ busy: true, error: null })
      try {
        const artwork = await readArtworkFile(name, bytes)
        setItems([artwork])
        set({ busy: false })
        matchLogoShape(artwork)
      } catch (e) {
        // what was loaded before stays
        releaseUnused(get().items)
        set({ busy: false, error: message(e) })
      }
    },
    use(made) {
      const artwork: LoadedArtwork = { ...made, id: `art-${nextId++}`, scale: 1 }
      setItems([artwork])
      set({ busy: false, error: null })
      matchLogoShape(artwork)
    },
    async add(files) {
      if (files.length === 0) return
      set({ busy: true, error: null })
      const added: LoadedArtwork[] = []
      const failed: string[] = []
      for (const file of files) {
        try {
          added.push(await readArtworkFile(file.name, file.bytes))
        } catch (e) {
          failed.push(`${file.name}: ${message(e)}`)
        }
      }
      setItems([...get().items, ...added])
      set({ busy: false, error: failed.length > 0 ? failed.join(' ') : null })
    },
    remove(id) {
      setItems(get().items.filter((item) => item.id !== id))
      set({ error: null })
    },
    setScale(id, scale) {
      set((state) => {
        const items = state.items.map((item) => (item.id === id ? { ...item, scale } : item))
        return { items, artwork: items[0] ?? null }
      })
    },
    clear() {
      setItems([])
      set({ error: null })
    },
    repair(from, fixed) {
      const items = get().items
      if (items.length !== from.length || items.some((item, i) => item.doc !== from[i])) return false
      let any = false
      const next = items.map((item, i): LoadedArtwork => {
        const made = fixed[i]
        if (!made) return item
        any = true
        return {
          ...item,
          doc: made.doc,
          stats: countPaths(made.doc.root),
          repair: { original: item.repair?.original ?? item.doc, done: addCounts(item.repair?.done ?? {}, made.done), at: nextRepair++ }
        }
      })
      if (!any) return false
      setItems(next)
      set({ error: null })
      matchLogoShape(next[0])
      return true
    },
    unrepair() {
      const items = get().items
      if (!items.some((item) => item.repair)) return
      const next = items.map((item): LoadedArtwork => {
        if (!item.repair) return item
        const { repair, ...rest } = item
        return { ...rest, doc: repair.original, stats: countPaths(repair.original.root) }
      })
      setItems(next)
      set({ error: null })
      matchLogoShape(next[0])
    },
    async restore(files, whenRead) {
      set({ busy: true, error: null })
      const loaded: LoadedArtwork[] = []
      const failed: string[] = []
      for (const file of files) {
        try {
          const opened = { ...(await readArtworkFile(file.name, file.bytes)), scale: file.scale }
          try {
            loaded.push(file.repair ? await withRepair(opened, file.repair) : opened)
          } catch {
            loaded.push(opened)
            failed.push(`The quick fix of ${file.name} could not be read from the project: it is opened as it was before the fix.`)
          }
        } catch (e) {
          failed.push(`${file.name} could not be opened: ${message(e)}`)
        }
      }
      whenRead?.()
      setItems(loaded)
      set({ busy: false })
      return failed
    },
    putBack(items, whenReady) {
      const show = (): void => {
        whenReady?.()
        setItems(items)
        set({ busy: false, error: null })
      }
      const gone = new Set<string>()
      for (const item of items) for (const img of collectImages(item.doc.root)) if (!getDecoded(img.href)) gone.add(img.href)
      if (gone.size === 0) return show()
      return (async () => {
        // a picture that cannot be read again is drawn as one that could not be read the first time: not at all
        for (const href of gone) await decodeImage(href).catch(() => undefined)
        show()
      })()
    }
  }
})

/** Width divided by height of the loaded artwork, or null when nothing is loaded. */
export function artworkAspect(artwork: LoadedArtwork | null, box: FitBox): number | null {
  if (!artwork) return null
  const src = sourceRect(artwork.doc, artworkBoxFor(artwork, box))
  return src.width > 0 && src.height > 0 ? src.width / src.height : null
}
