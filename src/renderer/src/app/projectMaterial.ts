/** A saved material chosen in a tool, on its way into a project file. */

import { useMaterials } from './materials'

/**
 * A tool that cuts remembers a saved material by its id, and has a thickness and a kerf typed in
 * for when none is chosen. A project keeps the id, and with it the material's own numbers in
 * place of the typed ones: opened where the material is no longer in the list, the project still
 * cuts the same. (For SettingsProject.toFile.)
 */
export function withMaterial<S extends { materialId: string }>(settings: Partial<S>): Partial<S> {
  const material = useMaterials.getState().materials.find((m) => m.id === settings.materialId)
  if (!material) return settings
  const out: Record<string, unknown> = { ...settings }
  if (typeof out.thickness === 'number') out.thickness = material.thickness
  if (typeof out.kerf === 'number') out.kerf = (material.kerfX + material.kerfY) / 2
  return out as Partial<S>
}
