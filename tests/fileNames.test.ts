import { describe, expect, it } from 'vitest'

/** The endings an import may leave out. */
const CODE = /\.(d\.ts|tsx?|mts|cts|jsx?|mjs|cjs|json)$/

/** Every file of the app's own, by its place from the top of the repository. Nothing is loaded: only the names are used. */
const FILES = Object.keys(import.meta.glob(['/src/**/*', '/tests/**/*', '/scripts/**/*', '/build/**/*', '/resources/**/*']))

describe('file names', () => {
  // Windows does not tell capital letters apart in file names. Two files of one folder whose names
  // differ only in capitals are one file there, or, when only their endings differ, an import of one
  // finds the other: `./PlaceMap` found `placeMap.ts` and not `PlaceMap.tsx`, and the app did not
  // build on Windows. Linux keeps them apart, so nothing here shows it but this test.
  it('do not differ only in capital letters within a folder', () => {
    expect(FILES.length).toBeGreaterThan(300)
    expect(FILES).toContain('/src/renderer/src/app/PlaceMap.tsx')
    // what every folder holds, files and folders alike
    const folders = new Map<string, Set<string>>()
    for (const file of FILES) {
      const parts = file.split('/').filter(Boolean)
      for (let i = 0; i < parts.length; i++) {
        const folder = parts.slice(0, i).join('/')
        if (!folders.has(folder)) folders.set(folder, new Set())
        folders.get(folder)!.add(parts[i])
      }
    }
    const clashes: string[] = []
    for (const [folder, names] of folders) {
      const seen = new Map<string, string>()
      for (const name of names) {
        const bare = name.replace(CODE, '')
        const other = seen.get(bare.toLowerCase())
        // the same name with two endings is the same on every computer; a difference in capitals is not
        if (other !== undefined && other.replace(CODE, '') !== bare) clashes.push(`${folder}: ${other} and ${name}`)
        seen.set(bare.toLowerCase(), name)
      }
    }
    expect(clashes).toEqual([])
  })
})
