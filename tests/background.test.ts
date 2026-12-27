import { afterEach, describe, expect, it } from 'vitest'
import { type Channel, keep, runJob, useChannelForTests } from '../src/renderer/src/background/client'
import type { WorkerRequest, WorkerResponse } from '../src/renderer/src/background/protocol'
import { server } from '../src/renderer/src/background/serve'
import { SHEET_PATTERN_DEFAULTS, makeSheetPattern } from '../src/renderer/src/core/patterns'
import { inlay } from '../src/renderer/src/core/shape/inlay'
import { regionOf } from '../src/renderer/src/core/shape/region'
import { placeBridges, stencil, stencilFile, stencilPreview } from '../src/renderer/src/core/shape/stencil'
import { rectPath } from '../src/renderer/src/core/svg/shapes'

/** A worker that answers in this thread, and remembers what it was sent. */
function fakeWorker(): { sent: WorkerRequest[]; make: () => Channel } {
  const sent: WorkerRequest[] = []
  const make = (): Channel => {
    const serve = server()
    const channel: Channel = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(msg) {
        // a copy, as a real worker gets
        const copy = structuredClone(msg)
        sent.push(copy)
        void serve(copy).then((answer: WorkerResponse | null) => answer && channel.onmessage?.({ data: structuredClone(answer) } as MessageEvent<WorkerResponse>))
      }
    }
    return channel
  }
  return { sent, make }
}

afterEach(() => useChannelForTests(() => fakeWorker().make()))

describe('background jobs', () => {
  it('makes the same pattern as the window would', async () => {
    useChannelForTests(fakeWorker().make)
    const input = { kind: 'honeycomb' as const, width: 120, height: 60, output: 'fill' as const, even: false, ...SHEET_PATTERN_DEFAULTS.honeycomb }
    const made = await runJob('pattern', { input, tumbler: null })
    expect(made).toEqual(makeSheetPattern(input))
  })

  it('sends a kept value once, and lets the oldest go when it holds too many', async () => {
    const worker = fakeWorker()
    useChannelForTests(worker.make)
    const colours = [{ color: '#ff0000', region: regionOf(rectPath(0, 0, 20, 10)) }]
    const options = { baseKerf: 0.2, kerfs: [0.1], radius: 0, fit: 0, minWidth: 0 }
    const job = { colours: keep(colours), options, files: { mirror: false, numbers: 'none' as const, pocket: 'cut' as const }, numbers: false }
    const first = await runJob('inlay', job)
    await runJob('inlay', { ...job, options: { ...options, fit: 0.05 } })
    expect(worker.sent.filter((m) => m.type === 'keep')).toHaveLength(1)
    expect(first.made).toEqual(inlay(colours, options))

    // a dozen other values push the first one out; it is sent again when it is wanted again
    const others = Array.from({ length: 12 }, (_, i) => [{ color: '#0000ff', region: regionOf(rectPath(0, 0, 10 + i, 10)) }])
    for (const other of others) await runJob('inlay', { ...job, colours: keep(other) })
    expect(worker.sent.filter((m) => m.type === 'forget')).toHaveLength(1)
    await runJob('inlay', job)
    expect(worker.sent.filter((m) => m.type === 'keep')).toHaveLength(14)
  })

  it('makes the same stencil as the window would, and says in words when there is nothing to cut', async () => {
    useChannelForTests(fakeWorker().make)
    // a ring: its middle is an island, held by two bridges
    const design = regionOf([...rectPath(0, 0, 40, 40), ...rectPath(10, 10, 20, 20)], 'evenodd')
    const bridges = placeBridges(design, 2, 1.5)
    const options = { width: 1.5, kerf: 0.1, minWidth: 1, border: { margin: 8, radius: 2 } }
    const answer = await runJob('stencil', { design: keep(design), bridges, options, pad: 0 })
    const made = stencil(design, bridges, options)
    expect(answer).toEqual({ made, file: stencilFile(made), preview: stencilPreview(made, 0), view: made.bounds })
    expect(made.islands).toBe(1)
    expect(made.bridges).toBe(2)
    expect(await runJob('stencil', { design: keep([]), bridges: [], options, pad: 0 })).toEqual({ error: 'There is nothing to cut out.' })
  })

  it('passes on what went wrong', async () => {
    useChannelForTests(fakeWorker().make)
    const colours = keep([{ color: '#ff0000', region: regionOf(rectPath(0, 0, 20, 10)) }])
    await expect(
      runJob('inlay', { colours, options: { baseKerf: 0.2, kerfs: [null], radius: 0, fit: 0, minWidth: 0 }, files: { mirror: false, numbers: 'none', pocket: 'cut' }, numbers: false })
    ).rejects.toThrow('No colour is set to be inlaid')
  })
})
