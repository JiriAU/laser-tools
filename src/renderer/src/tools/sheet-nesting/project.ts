/** Saving the sheet nesting tool's work as a project and opening it again. */

import { fileFromJson, fileKey, fileToJson, isNumber, isRecord, kept, type ProjectPiece, settingsProject, type SourceFile } from '../../app/toolProject'
import { readParts, readSampleParts } from './parts'
import { type LoadedPart, NEST_SETTINGS, type NestSettings, useNestParts, useNestSettings } from './store'

type Part = Omit<LoadedPart, 'id'>

/** The files the parts came from, each once for each way it was opened (with its pieces taken apart, or whole). */
function filesOf(parts: LoadedPart[]): { file: SourceFile; separate: boolean }[] {
  const files: { file: SourceFile; separate: boolean }[] = []
  for (const { from } of parts) {
    if (from.file !== 'sample' && !files.some((f) => f.file === from.file && f.separate === from.separate)) files.push({ file: from.file, separate: from.separate })
  }
  return files
}

/**
 * The parts to nest. The project carries the files they came from, and for each part which of
 * the parts found in its file it is and how many are wanted; parts that were taken off the list
 * are not in it.
 */
const parts: ProjectPiece = {
  id: 'parts',
  write() {
    const list = useNestParts.getState().parts
    if (list.length === 0) return undefined
    const files = filesOf(list)
    return {
      files: files.map((f) => ({ ...fileToJson(f.file), separate: f.separate })),
      parts: list.map(({ from, count }) => ({
        file: from.file === 'sample' ? 'sample' : files.findIndex((f) => f.file === from.file && f.separate === from.separate),
        index: from.index,
        count
      }))
    }
  },
  async read(saved) {
    const problems: string[] = []
    const found: Part[] = []
    if (isRecord(saved)) {
      // the parts of every file, read once
      const sample = readSampleParts()
      const ofFile = (Array.isArray(saved.files) ? saved.files : []).map((entry, i) => {
        const file = fileFromJson(entry)
        if (!file) {
          problems.push(`Parts file ${i + 1} could not be read from the project.`)
          return []
        }
        try {
          return readParts(file, isRecord(entry) && entry.separate === true)
        } catch (e) {
          problems.push(`${file.name} could not be opened: ${e instanceof Error ? e.message : String(e)}`)
          return []
        }
      })
      let lost = 0
      for (const entry of Array.isArray(saved.parts) ? saved.parts : []) {
        if (!isRecord(entry) || !isNumber(entry.index)) continue
        const from = entry.file === 'sample' ? sample : isNumber(entry.file) ? ofFile[entry.file] : undefined
        const part = from?.[entry.index]
        if (part) found.push({ ...part, count: isNumber(entry.count) ? Math.max(0, Math.min(999, Math.round(entry.count))) : 1 })
        else if (from === undefined || from.length > 0) lost++
      }
      if (lost > 0) problems.push(lost === 1 ? 'One part could not be found in its file again.' : `${lost} parts could not be found in their files again.`)
    }
    return { show: () => useNestParts.getState().replace(found), problems }
  },
  clear: () => useNestParts.getState().clear(),
  key() {
    const list = useNestParts.getState().parts
    return list.length === 0 ? null : list.map(({ from, count }) => [fileKey(from.file), from.file === 'sample' ? false : from.separate, from.index, count])
  },
  watch: (onChange) => useNestParts.subscribe(onChange),
  ...kept(useNestParts)
}

export const nestProject = settingsProject<NestSettings>({
  store: useNestSettings,
  blank: NEST_SETTINGS,
  choices: { turns: { none: true, half: true, quarter: true, eighth: true, fine: true } },
  pieces: [parts],
  name: () => 'nested parts'
})
