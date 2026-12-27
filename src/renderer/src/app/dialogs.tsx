import { X, Zap } from 'lucide-react'
import { type ReactNode, Suspense, useEffect } from 'react'
import { Button } from '../ui/controls'
import { Dialog } from '../ui/Dialog'
import { answerQuestion, dismissNotice, useProject } from './project'
import { TOOLS } from './toolRegistry'
import { ToolBarSettings } from './ToolRail'
import { UpdateLine, UpdateSettings } from './UpdateDialog'

/** What stays the same for every project, tool by tool. */
export function SettingsDialog(props: { onClose: () => void }): ReactNode {
  const tools = TOOLS.filter((t) => t.settings)
  return (
    <Dialog
      title="Settings"
      width={500}
      onClose={props.onClose}
      footer={
        <Button variant="primary" autoFocus onClick={props.onClose}>
          Done
        </Button>
      }
    >
      <p className="m-0 text-[12.5px] leading-snug text-muted">
        These belong to the app, not to a project: opening, saving or starting a project leaves them as they are.
      </p>
      {tools.map((tool) => {
        const Body = tool.settings
        if (!Body) return null
        return (
          <div key={tool.id} data-settings={tool.id} className="flex flex-col gap-2.5">
            {tools.length > 1 && <h3 className="m-0 mt-1 text-[13px] font-semibold">{tool.name}</h3>}
            <Suspense fallback={<p className="m-0 text-[12.5px] text-muted">Loading…</p>}>
              <Body />
            </Suspense>
          </div>
        )
      })}
      <ToolBarSettings />
      <UpdateSettings />
    </Dialog>
  )
}

export function AboutDialog(props: { onClose: () => void }): ReactNode {
  return (
    <Dialog
      title="About"
      width={380}
      onClose={props.onClose}
      footer={
        <Button variant="primary" autoFocus onClick={props.onClose}>
          Close
        </Button>
      }
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink">
          <Zap size={20} strokeWidth={2.5} />
        </div>
        <div>
          <div className="text-[15px] font-semibold">Laser Tools</div>
          <div className="tabular text-[12.5px] text-muted">Version {__APP_VERSION__}</div>
          <UpdateLine />
        </div>
      </div>
      <p className="m-0 text-[12.5px] leading-snug text-muted">Helper tools for laser engraving and cutting. Free software under the GNU General Public License, version 3.</p>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[12.5px] text-muted">
        {TOOLS.map((tool) => (
          <li key={tool.id}>
            <span className="text-text">{tool.name}</span>: {tool.description}
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

/** Asked before a tool's project with changes is replaced or the window closed. */
export function SaveFirstDialog(): ReactNode {
  const asking = useProject((s) => s.asking)
  const name = useProject((s) => (s.asking ? (s.open[s.asking]?.name ?? null) : null))
  const tool = TOOLS.find((t) => t.id === asking)
  if (!asking || !tool) return null
  return (
    <Dialog
      title={name ? `Save the changes to ${name}?` : 'Save this project first?'}
      width={440}
      onClose={() => answerQuestion('cancel')}
      footer={
        <>
          <Button variant="ghost" onClick={() => answerQuestion('cancel')}>
            Cancel
          </Button>
          <div className="flex-1" />
          <Button onClick={() => answerQuestion('discard')}>Don't save</Button>
          <Button variant="primary" autoFocus onClick={() => answerQuestion('save')}>
            {name ? 'Save' : 'Save…'}
          </Button>
        </>
      }
    >
      <p className="m-0 leading-snug text-muted" data-save-first={tool.id}>
        {name
          ? `This is the project open in ${tool.name}. What you changed since it was last saved is lost if you don’t save it.`
          : `What is set up in ${tool.name} has not been saved to a file yet. It is lost if you don’t save it.`}
      </p>
    </Dialog>
  )
}

/** What the last project command has to say, along the bottom of the window. */
export function NoticeToast(): ReactNode {
  const notice = useProject((s) => s.notice)

  // good news goes away by itself; a problem stays until it has been read
  useEffect(() => {
    if (notice?.tone !== 'good') return
    const timer = setTimeout(dismissNotice, 3500)
    return () => clearTimeout(timer)
  }, [notice])

  if (!notice) return null
  const tone =
    notice.tone === 'good' ? 'border-good/50 text-good' : notice.tone === 'warn' ? 'border-warn/50 text-warn' : 'border-bad/50 text-bad'
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-6">
      <div
        role="status"
        data-notice={notice.tone}
        className={`pointer-events-auto flex max-w-[640px] items-start gap-2 rounded-md border bg-raised py-2 pr-1.5 pl-3 text-[12.5px] leading-snug shadow-lg shadow-black/60 ${tone}`}
      >
        <span className="py-0.5">{notice.text}</span>
        <button
          type="button"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={dismissNotice}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-panel hover:text-text"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  )
}
