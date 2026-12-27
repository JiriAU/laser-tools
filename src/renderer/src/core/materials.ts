/**
 * Materials the user has measured: name, thickness and kerf. Cutting tools
 * read the kerf from here to size slots and joints.
 */

export interface Material {
  id: string
  name: string
  /** measured thickness in millimetres */
  thickness: number
  /** kerf across the sheet (widths measured along X) and along it (Y) */
  kerfX: number
  kerfY: number
  /** the cut settings the kerf was measured with, in the user's words */
  note: string
  /** ISO date of the measurement */
  measured: string
}

function isMaterial(v: unknown): v is Material {
  const m = v as Material
  return (
    !!m &&
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    Number.isFinite(m.thickness) &&
    m.thickness > 0 &&
    Number.isFinite(m.kerfX) &&
    Number.isFinite(m.kerfY)
  )
}

/** Read the materials file. Entries that make no sense are dropped; a broken file gives an empty list. */
export function parseMaterials(text: string | null): Material[] {
  if (!text) return []
  try {
    const parsed = JSON.parse(text) as { materials?: unknown[] }
    if (!Array.isArray(parsed.materials)) return []
    return parsed.materials.filter(isMaterial).map((m) => ({
      id: m.id,
      name: m.name,
      thickness: m.thickness,
      kerfX: m.kerfX,
      kerfY: m.kerfY,
      note: typeof m.note === 'string' ? m.note : '',
      measured: typeof m.measured === 'string' ? m.measured : ''
    }))
  } catch {
    return []
  }
}

export function serializeMaterials(materials: Material[]): string {
  return JSON.stringify({ version: 1, materials }, null, 2)
}

function same(a: Pick<Material, 'name' | 'thickness'>, b: Pick<Material, 'name' | 'thickness'>): boolean {
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && Math.abs(a.thickness - b.thickness) < 0.005
}

/**
 * Add a measurement, or replace the one for the same material and thickness.
 * The list stays sorted by name, then thickness.
 */
export function upsertMaterial(list: Material[], entry: Omit<Material, 'id'>, newId: string): Material[] {
  const clean = { ...entry, name: entry.name.trim() }
  const existing = list.find((m) => same(m, clean))
  const next = existing ? list.map((m) => (m === existing ? { ...clean, id: existing.id } : m)) : [...list, { ...clean, id: newId }]
  return next.sort((a, b) => a.name.localeCompare(b.name) || a.thickness - b.thickness)
}

/** True when the two directions differ by more than can be felt in a fit. */
export function kerfDiffers(m: Pick<Material, 'kerfX' | 'kerfY'>): boolean {
  return Math.abs(m.kerfX - m.kerfY) >= 0.02
}

/**
 * Drawn width of a slot that this material fits snugly, when the slot's width
 * runs along the given direction.
 */
export function slotWidthFor(m: Pick<Material, 'thickness' | 'kerfX' | 'kerfY'>, direction: 'x' | 'y'): number {
  return m.thickness - (direction === 'x' ? m.kerfX : m.kerfY)
}
