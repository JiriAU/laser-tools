import type { ReactNode } from 'react'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { Segmented, Toggle } from '../../ui/controls'
import { ArtworkPanel } from './panels/ArtworkPanel'
import { DesignPanel } from './panels/DesignPanel'
import { ExportPanel } from './panels/ExportPanel'
import { NamesPanel } from './panels/NamesPanel'
import { ProofPanel } from './panels/ProofPanel'
import { RotaryPanel } from './panels/RotaryPanel'
import { TemplatePanel } from './panels/TemplatePanel'
import { PreflightPanel } from './panels/PreflightPanel'
import { TumblerPanel } from './panels/TumblerPanel'
import { ZonesPanel } from './panels/ZonesPanel'
import { warningCount } from '../../core/preflight/preflight'
import { PipelineProvider, usePipeline } from './pipeline'
import { Preview2D } from './preview/Preview2D'
import { Preview3D } from './preview/Preview3D'
import { useSettings } from './store'

/** What is set up: the tumbler, what goes on it, and how it sits in the machine. */
function SetupPanel(): ReactNode {
  const { errorStep } = usePipeline()
  return (
    <ToolPanel side="left" label="Tumbler, design and rotary">
      <PanelSection id="tapered-tumbler.tumbler" title="Tumbler" problem={errorStep === 'tumbler'}>
        <TumblerPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.zones" title="Keep-out zones" defaultOpen={false}>
        <ZonesPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.design" title="Design" problem={errorStep === 'design'}>
        <DesignPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.rotary" title="Rotary">
        <RotaryPanel />
      </PanelSection>
    </ToolPanel>
  )
}

/** The files: the artwork that comes in and what is saved for the laser. */
function FilesPanel(): ReactNode {
  const { check, checking, items } = usePipeline()
  const warnings = warningCount(check)
  return (
    <ToolPanel side="right" label="Artwork and export">
      {/* where the artwork check stands, for the scripts that try the app: it is worked out in the background */}
      <span hidden data-artwork-check={items.length === 0 ? 'none' : checking ? 'busy' : 'done'} />
      <PanelSection id="tapered-tumbler.artwork" title="Artwork">
        <ArtworkPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.names" title="Names in bulk" defaultOpen={false}>
        <NamesPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.template" title="Design template" defaultOpen={false}>
        <TemplatePanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.check" title={warnings > 0 ? `Artwork check · ${warnings}` : 'Artwork check'} defaultOpen={false}>
        <PreflightPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.export" title="Export">
        <ExportPanel />
      </PanelSection>
      <PanelSection id="tapered-tumbler.proof" title="Proof picture" defaultOpen={false}>
        <ProofPanel />
      </PanelSection>
    </ToolPanel>
  )
}

function ColourPicker(props: { label: string; title: string; value: string; onChange: (value: string) => void }): ReactNode {
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-muted" title={props.title}>
      {props.label}
      <input
        type="color"
        aria-label={props.title}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="h-6 w-8 cursor-pointer rounded border border-line bg-transparent p-0"
      />
    </label>
  )
}

function PreviewArea(): ReactNode {
  const view = useSettings((s) => s.view)
  const patchView = useSettings((s) => s.patchView)
  const { usingTestPattern, error, layout } = usePipeline()

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-bg">
      {/* the bar wraps onto a second line when both panels leave little room */}
      <div className="@container flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-1.5">
        <PanelToggle side="left" />
        <Segmented
          ariaLabel="Preview"
          value={view.tab}
          onChange={(tab) => patchView({ tab })}
          options={[
            { value: '2d', label: 'Flat' },
            { value: '3d', label: 'On tumbler' }
          ]}
        />
        {view.tab === '3d' ? (
          <>
            <Segmented
              ariaLabel="Correction"
              value={view.corrected ? 'on' : 'off'}
              onChange={(v) => patchView({ corrected: v === 'on' })}
              options={[
                { value: 'on', label: 'Corrected', title: 'What the distorted file engraves' },
                { value: 'off', label: 'Uncorrected', title: 'What the flat artwork would engrave without this tool' }
              ]}
            />
            <ColourPicker label="Tumbler" title="Tumbler colour" value={view.bodyColor} onChange={(bodyColor) => patchView({ bodyColor })} />
            <ColourPicker
              label="Graphics"
              title="Graphics colour: the colour of the engraving in this preview. Images keep their own colours."
              value={view.graphicColor}
              onChange={(graphicColor) => patchView({ graphicColor })}
            />
          </>
        ) : (
          <Toggle checked={view.showFrame} onChange={(showFrame) => patchView({ showFrame })} label="Show frame" />
        )}
        <div className="ml-auto flex min-w-0 items-center gap-3">
          {usingTestPattern && !error && (
            <span className="hidden truncate text-[12px] text-faint @min-[780px]:inline">
              Showing the test {layout?.pattern ? 'shape' : 'grid'}
            </span>
          )}
          <PanelToggle side="right" />
        </div>
      </div>
      <div className="min-h-0 flex-1">{view.tab === '3d' ? <Preview3D /> : <Preview2D />}</div>
    </main>
  )
}

export function TaperedTumblerTool(): ReactNode {
  return (
    <PipelineProvider>
      <div className="flex h-full min-h-0">
        <SetupPanel />
        <PreviewArea />
        <FilesPanel />
      </div>
    </PipelineProvider>
  )
}
