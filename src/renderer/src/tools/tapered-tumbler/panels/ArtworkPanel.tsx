import { FileUp, X } from 'lucide-react'
import { type DragEvent, type ReactNode, useState } from 'react'
import { platform } from '../../../platform'
import { Button, Field, Note, Segmented } from '../../../ui/controls'
import { useArtwork } from '../artwork'
import { usePipeline } from '../pipeline'
import { useSettings } from '../store'
import { useUnits } from '../units'
import { QrPanel } from './QrPanel'
import { ShapeList } from './ShapeList'
import { Lead } from './shared'

const FILTERS = [
  { name: 'Artwork', extensions: ['svg', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
  { name: 'SVG', extensions: ['svg'] },
  { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }
]

export function ArtworkPanel(): ReactNode {
  const s = useSettings()
  const { artwork, error, busy, load, clear } = useArtwork()
  const { layout, diagnostics, segments, rasterBusy } = usePipeline()
  const u = useUnits()
  const [over, setOver] = useState(false)
  const d = u.unit === 'in' ? 3 : 1

  // A pattern repeats any number of shapes; the other design types take one artwork.
  if (s.variant === 'pattern') return <ShapeList filters={FILTERS} />

  const open = async (): Promise<void> => {
    const file = await platform.openFile({ title: 'Open artwork', filters: FILTERS })
    if (file) await load(file.name, file.bytes)
  }

  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) await load(file.name, new Uint8Array(await file.arrayBuffer()))
  }

  return (
    <>
      <Lead>
        Open the finished drawing.
        {layout && ` It is fitted to the artwork size, ${u.num(layout.designW, d)} × ${u.fmt(layout.designH, d)}.`} Text
        must be converted to outlines first.
      </Lead>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => void onDrop(e)}
        className={`flex flex-col items-center gap-2 rounded-md border border-dashed px-3 py-4 text-center transition-colors ${
          over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-field'
        }`}
      >
        {artwork ? (
          <>
            <div className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-left font-semibold" title={artwork.name}>
                {artwork.name}
              </span>
              <button
                type="button"
                title="Remove artwork"
                onClick={clear}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint hover:bg-raised hover:text-text"
              >
                <X size={14} />
              </button>
            </div>
            <p className="tabular m-0 w-full text-left text-[12px] text-faint">
              {artwork.kind === 'image'
                ? `Image, ${artwork.doc.artboard.width} × ${artwork.doc.artboard.height} px`
                : artwork.generated
                  ? `${artwork.generated.squares} × ${artwork.generated.squares} squares, ${segments} curve segments after distortion`
                  : `${artwork.stats.paths} path${artwork.stats.paths === 1 ? '' : 's'}` +
                    (artwork.stats.images > 0 ? `, ${artwork.stats.images} image${artwork.stats.images === 1 ? '' : 's'}` : '') +
                    `, ${segments} curve segments after distortion`}
              {artwork.repair && ' · with the quick fix of the artwork check'}
              {rasterBusy && ' · warping image…'}
            </p>
            <Button small onClick={() => void open()}>
              {artwork.generated ? 'Open a file instead…' : 'Replace…'}
            </Button>
          </>
        ) : (
          <>
            <FileUp size={20} className="text-faint" />
            <p className="m-0 text-[12px] leading-snug text-muted">
              Drop an SVG, PNG or JPG here.
              <br />
              Until then a test grid is shown.
            </p>
            <Button variant="primary" onClick={() => void open()} disabled={busy}>
              {busy ? 'Opening…' : 'Open artwork…'}
            </Button>
          </>
        )}
      </div>

      <QrPanel />

      {error && <Note tone="bad">{error}</Note>}
      {diagnostics.map((d) => (
        <Note key={d.code} tone="warn">
          {d.message}
          {d.count > 1 ? ` (${d.count}×)` : ''}
        </Note>
      ))}

      {!artwork?.generated && (
        <Field
          label="Fit to artwork size"
          hint={
            s.artworkFit === 'contain'
              ? 'Scaled evenly to fit the artwork rectangle and centred.'
              : 'Stretched to fill the artwork rectangle exactly.'
          }
        >
          <Segmented
            ariaLabel="Fit"
            value={s.artworkFit}
            onChange={(artworkFit) => s.patch({ artworkFit })}
            options={[
              { value: 'contain', label: 'Keep shape' },
              { value: 'stretch', label: 'Stretch' }
            ]}
          />
        </Field>
      )}
      {artwork?.kind === 'svg' && !artwork.generated && (
        <Field
          label="Use"
          hint={
            s.artworkBox === 'artboard'
              ? 'The artboard is placed on the artwork rectangle.'
              : 'Only the drawn shapes are placed; empty artboard space is ignored.'
          }
        >
          <Segmented
            ariaLabel="Use"
            value={s.artworkBox}
            onChange={(artworkBox) => s.patch({ artworkBox })}
            options={[
              { value: 'artboard', label: 'Artboard' },
              { value: 'content', label: 'Drawn shapes' }
            ]}
          />
        </Field>
      )}
    </>
  )
}
