import { FileUp, X } from 'lucide-react'
import { type DragEvent, type ReactNode, useState } from 'react'
import type { FileFilter } from '../../../../../shared/api'
import { platform } from '../../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select } from '../../../ui/controls'
import { type LoadedArtwork, useArtwork } from '../artwork'
import { usePipeline } from '../pipeline'
import { useSettings } from '../store'
import { useUnits } from '../units'
import { Lead } from './shared'

function describe(item: LoadedArtwork): string {
  if (item.kind === 'image') return `Image, ${item.doc.artboard.width} × ${item.doc.artboard.height} px`
  const { paths, images } = item.stats
  return `${paths} path${paths === 1 ? '' : 's'}` + (images > 0 ? `, ${images} image${images === 1 ? '' : 's'}` : '') + (item.repair ? ', with the quick fix' : '')
}

/** The artwork of a pattern wrap: the list of shapes that are repeated. */
export function ShapeList(props: { filters: FileFilter[] }): ReactNode {
  const s = useSettings()
  const u = useUnits()
  const { items, error, busy, add, remove, setScale } = useArtwork()
  const { layout, diagnostics, segments, rasterBusy } = usePipeline()
  const [over, setOver] = useState(false)
  const d = u.unit === 'in' ? 3 : 1

  const open = async (): Promise<void> => {
    await add(await platform.openFiles({ title: 'Open shapes', filters: props.filters }))
  }

  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    await add(await Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))))
  }

  return (
    <>
      <Lead>
        Open the shapes to repeat. Each file is one shape
        {layout && `, fitted to the shape size of ${u.fmt(layout.designW, d)}`}. Text must be converted to outlines
        first.
      </Lead>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => void onDrop(e)}
        className={`flex flex-col gap-2 rounded-md border border-dashed px-3 py-3 transition-colors ${
          over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-field'
        }`}
      >
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-1 text-center">
            <FileUp size={20} className="text-faint" />
            <p className="m-0 text-[12px] leading-snug text-muted">
              Drop SVG, PNG or JPG files here.
              <br />
              Until then a test shape is repeated.
            </p>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold" title={item.name}>
                    {item.name}
                  </div>
                  <div className="tabular text-[12px] text-faint">{describe(item)}</div>
                </div>
                <NumberInput
                  ariaLabel={`Size of ${item.name}`}
                  value={item.scale}
                  onChange={(scale) => setScale(item.id, scale)}
                  factor={100}
                  unit="%"
                  min={0.1}
                  max={5}
                  decimals={0}
                  step={10}
                  width={76}
                />
                <button
                  type="button"
                  title="Remove shape"
                  onClick={() => remove(item.id)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint hover:bg-raised hover:text-text"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Button variant={items.length === 0 ? 'primary' : 'default'} small={items.length > 0} onClick={() => void open()} disabled={busy}>
          {busy ? 'Opening…' : items.length === 0 ? 'Open shapes…' : 'Add shapes…'}
        </Button>
      </div>
      {items.length > 0 && (
        <p className="tabular m-0 text-[12px] text-faint">
          The percentage is the size of a shape next to the others. {segments} curve segments after distortion
          {rasterBusy ? ' · warping images…' : ''}
        </p>
      )}

      {error && <Note tone="bad">{error}</Note>}
      {diagnostics.map((item) => (
        <Note key={item.code} tone="warn">
          {item.message}
          {item.count > 1 ? ` (${item.count}×)` : ''}
        </Note>
      ))}

      {items.length > 1 && (
        <Field
          label="Order"
          hint={
            s.pattern.order === 'sequence'
              ? 'The shapes take turns, one after the other.'
              : s.pattern.order === 'rows'
                ? 'Every row has one shape; the rows take turns.'
                : 'Each place gets one of the shapes at random. Reshuffle, under Design, changes the draw.'
          }
        >
          <Select
            ariaLabel="Order"
            width={130}
            value={s.pattern.order}
            onChange={(order) => s.patchPattern({ order })}
            options={[
              { value: 'sequence', label: 'In turn' },
              { value: 'rows', label: 'By row' },
              { value: 'random', label: 'Random' }
            ]}
          />
        </Field>
      )}
      {items.some((item) => item.kind === 'svg') && (
        <Field
          label="Use"
          hint={
            s.artworkBox === 'artboard'
              ? 'The artboard of each file is fitted to the shape size.'
              : 'Only the drawn shapes are fitted; empty artboard space is ignored, which gives the tightest spacing.'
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
