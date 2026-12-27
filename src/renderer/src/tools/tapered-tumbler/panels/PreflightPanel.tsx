import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { warningCount } from '../../../core/preflight/preflight'
import { Note, Toggle } from '../../../ui/controls'
import { usePipeline } from '../pipeline'
import { CHECK_COLORS, describeFinding } from '../preflightText'
import { usePreflightView } from '../preflightView'
import { useSettings } from '../store'
import { useUnits } from '../units'
import { SmallestLine } from './fields'
import { Lead } from './shared'

/**
 * The artwork check: what in the loaded artwork will not engrave the way it
 * looks, each finding with its place in the flat preview. Nothing is changed
 * and nothing is held back: the file can be saved as it is.
 */
export function PreflightPanel(): ReactNode {
  const { check, checking, checkFailed, diagnostics, items, layout } = usePipeline()
  const showChecks = useSettings((s) => s.view.showChecks)
  const tab = useSettings((s) => s.view.tab)
  const patchView = useSettings((s) => s.patchView)
  const focus = usePreflightView((s) => s.focus)
  const setFocus = usePreflightView((s) => s.setFocus)
  const u = useUnits()

  if (items.length === 0) {
    return (
      <>
        <Lead>Looks through the artwork for what will not engrave the way it looks. Open artwork to have it checked.</Lead>
        <SmallestLine />
      </>
    )
  }

  const findings = check?.findings ?? []
  const warnings = warningCount(check)
  const clean = check !== null && !checking && findings.length === 0 && diagnostics.length === 0
  const pick = (kind: (typeof findings)[number]['kind']): void => {
    const next = focus === kind ? null : kind
    setFocus(next)
    // the places are marked in the flat preview
    if (next && tab !== '2d') patchView({ tab: '2d' })
  }

  return (
    <>
      <Lead>
        What in the artwork will not engrave the way it looks. Nothing is changed and nothing stops you saving: fix what matters in your
        drawing program and open the file again.
      </Lead>

      {checking && layout && (
        <p data-check="checking" className="m-0 text-[12px] text-faint">
          {check ? 'Checking again after the change…' : 'Checking…'}
        </p>
      )}
      {checkFailed && <Note>This artwork could not be checked. It is saved as it is.</Note>}
      {clean && (
        <div data-check="clean" className="flex items-center gap-2 text-[12.5px] text-good">
          <CircleCheck size={15} /> Nothing found.
        </div>
      )}

      {findings.length > 0 && (
        <ul data-check={`${warnings} of ${findings.length}`} className={`m-0 flex list-none flex-col gap-1.5 p-0 ${checking ? 'opacity-60' : ''}`}>
          {findings.map((f) => {
            const text = describeFinding(f, u)
            const on = focus === f.kind
            const Icon = f.level === 'warn' ? TriangleAlert : Info
            return (
              <li key={f.kind}>
                <button
                  type="button"
                  data-finding={f.kind}
                  aria-pressed={on}
                  title={on ? 'Show all the warnings again' : 'Show only these in the flat preview'}
                  onClick={() => pick(f.kind)}
                  className={`flex w-full gap-2 rounded-md border px-2.5 py-2 text-left ${on ? 'border-accent bg-raised' : 'border-line hover:bg-raised'}`}
                >
                  <Icon size={15} className="mt-[1px] shrink-0" style={{ color: CHECK_COLORS[f.level] }} />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-[12.5px] leading-snug font-semibold text-text">{text.title}</span>
                    <span className="text-[12px] leading-snug text-muted">{text.advice}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {check?.partial && (
        <Note tone="warn">The artwork has too many curves to look for overlaps and thin parts in. The other checks were made.</Note>
      )}

      {diagnostics.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">From reading the file</div>
          {diagnostics.map((d) => (
            <Note key={d.code} tone="warn">
              {d.message}
              {d.count > 1 ? ` (${d.count}×)` : ''}
            </Note>
          ))}
        </div>
      )}

      {findings.length > 0 && (
        <>
          <Toggle checked={showChecks} onChange={(on) => patchView({ showChecks: on })} label="Mark the warnings in the flat preview" />
          <p className="m-0 text-[12px] leading-snug text-faint">Click a finding to see only its places. Small ones have a ring around them.</p>
        </>
      )}
      <SmallestLine />
    </>
  )
}
