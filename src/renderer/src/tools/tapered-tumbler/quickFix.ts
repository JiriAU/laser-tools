/**
 * The quick fix of the artwork check: one press repairs what can be repaired in the loaded
 * artwork without asking (core/preflight/fix.ts). It is worked out in the background, as the
 * check is, and the repaired drawing takes the place of the opened one, which is kept: the fix
 * can be undone, and the file on disk is never touched.
 */

import { create } from 'zustand'
import { runJob } from '../../background/client'
import type { ArtworkCheckJob } from '../../background/jobs'
import { useArtwork } from './artwork'

interface QuickFix {
  /** a fix is being worked out */
  busy: boolean
  /** why the last press changed nothing */
  note: string | null
}

export const useQuickFix = create<QuickFix>(() => ({ busy: false, note: null }))

// what was said about artwork says nothing about the artwork that is loaded next
useArtwork.subscribe((s, before) => {
  if (s.items !== before.items && useQuickFix.getState().note !== null) useQuickFix.setState({ note: null })
})

/** Repair the loaded artwork. `job` is what the artwork check was asked: the fix is measured the same way. */
export async function quickFix(job: ArtworkCheckJob): Promise<void> {
  if (useQuickFix.getState().busy) return
  const from = useArtwork.getState().items.map((item) => item.doc)
  useQuickFix.setState({ busy: true, note: null })
  try {
    const fixed = await runJob('artworkFix', job)
    const changed = useArtwork.getState().repair(from, fixed)
    const note = changed
      ? null
      : fixed.some((f) => f !== null)
        ? 'The artwork changed while the fix was worked out. Press again.'
        : 'Nothing of what was found can be repaired here. It is for your drawing program.'
    useQuickFix.setState({ busy: false, note })
  } catch {
    useQuickFix.setState({ busy: false, note: 'The artwork could not be repaired. It is left as it was.' })
  }
}

/** Back to the artwork as it was opened. */
export function undoQuickFix(): void {
  if (useQuickFix.getState().busy) return
  useArtwork.getState().unrepair()
}
