import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { fields, type Box, type EditSettings, type PhotoRecord } from '../types'
import { photoBytes, prepare, selected } from '../utils/edit'
import { localOCR, aiOCR, renderInWorker } from '../worker/ocr'
import { useImage } from './Gallery'
import { methods, rules } from './Filters'

const modes = ['Side-by-Side', 'Split Slider', 'After Only'] as const
const labels = { update: 'Update', 'matched-unchanged': 'Matched', 'missing-in-excel': 'Skipped', 'issue-preserved': 'Kept' }

function Overlay({ box, remove, change }: { box: Box; remove?: boolean; change: (value: Box) => void }) {
  const drag = useRef<{ x: number; y: number; box: Box; resize: boolean }>()
  const limit = (value: number, max: number) => Math.max(0, Math.min(max, value))
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { x, y, box: start, resize } = drag.current
    const frame = event.currentTarget.parentElement!.getBoundingClientRect()
    const dx = (event.clientX - x) / frame.width, dy = (event.clientY - y) / frame.height
    change(resize ? { ...start, width: Math.max(0.02, limit(start.width + dx, 1 - start.x)),
      height: Math.max(0.02, limit(start.height + dy, 1 - start.y)) } :
      { ...start, x: limit(start.x + dx, 1 - start.width), y: limit(start.y + dy, 1 - start.height) })
  }
  return <div className={'absolute touch-none cursor-move border-2 ' + (remove ? 'border-dashed border-red-500' : 'border-blue-500')}
    style={{ left: box.x * 100 + '%', top: box.y * 100 + '%', width: box.width * 100 + '%', height: box.height * 100 + '%' }}
    onPointerDown={event => {
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { x: event.clientX, y: event.clientY, box, resize: event.target !== event.currentTarget }
    }}
    onPointerMove={move} onLostPointerCapture={() => { drag.current = undefined }}>
    <span className={'pointer-events-none absolute bottom-full whitespace-nowrap px-1 text-xs text-white ' + (remove ? 'bg-red-600' : 'bg-primary')}>
      {remove ? 'Remove WM' : 'New Stamp'}
    </span>
    <span className="absolute -bottom-1 -right-1 h-3 w-3 cursor-nwse-resize rounded-sm bg-white ring-2 ring-current" />
  </div>
}

export function EditorModal({ record, aiConfigured, close, save }: {
  record: PhotoRecord
  aiConfigured: boolean
  close: () => void
  save: (record: PhotoRecord) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [input, setInput] = useState(record)
  const [settings, setSettings] = useState(record.settings)
  const [preview, setPreview] = useState(record)
  const [mode, setMode] = useState<typeof modes[number]>('Side-by-Side')
  const [split, setSplit] = useState(50)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const before = useImage(record.original)
  const after = useImage(preview.output)
  const { stamp, duplicate } = selected(input.clusters, settings)
  const draft = prepare(input, settings)
  const update = (change: Partial<EditSettings>) => setSettings(current => ({ ...current, ...change }))
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      renderInWorker(input, settings).then(result => {
        if (active) setPreview(result)
      }).catch(() => { if (active) setError('Preview failed') })
    }, 180)
    return () => { active = false; clearTimeout(timer) }
  }, [input, settings])

  async function scan(source: 'local' | 'ai') {
    setBusy(true)
    setError('')
    try {
      const bytes = await photoBytes(input.original)
      const clusters = source === 'ai' ? await aiOCR(bytes, input.clusters) :
        await localOCR(bytes)
      if (clusters === input.clusters) return
      const remove = clusters.length > 1 && clusters.every(cluster =>
        cluster.words.length && Object.keys(cluster.localValues ?? cluster.values).length)
      const engine = source === 'ai' ? 'AI OCR' :
        clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback'
      setInput({ ...input, clusters, engine })
      setSettings(current => ({ ...current, remove: !!current.duplicate || remove }))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'OCR unavailable')
    } finally { setBusy(false) }
  }
  const paired = mode === 'Side-by-Side'
  const slider = mode === 'Split Slider'
  return <dialog aria-label="Edit and compare" ref={dialog} onCancel={close} className="m-auto max-h-[96vh] w-[96vw] max-w-[1500px] rounded-xl bg-slate-50 backdrop:bg-slate-900/50">
    <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white p-4">
      <b className="truncate">{record.path}</b>
      <div className="flex gap-3 text-sm">
        <button onClick={close}>Cancel</button>
        <button disabled={busy || preview.settings !== settings || preview.clusters !== input.clusters}
          onClick={() => save(preview)} className="btn primary">Save</button>
      </div>
    </div>
    <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="min-w-0 space-y-4">
        <div className="segments w-full max-w-sm">
          {modes.map(item => <button key={item} onClick={() => setMode(item)} aria-pressed={item === mode}
            >{item}</button>)}
        </div>
        <div className={'grid gap-3 ' + (paired ? 'grid-cols-2' : '')}>
          {paired && <div>
            <div className="mb-2 truncate text-sm font-semibold">Before</div>
            <div className="relative">
              <img src={before || undefined} alt="Before" className="w-full rounded-md" />
              {stamp && <Overlay box={stamp} change={box => update({ stamp: box, method: 'full redraw' })} />}
              {duplicate && <Overlay remove box={duplicate} change={box => update({ duplicate: box })} />}
            </div>
          </div>}
          <div>
            <div className="mb-2 truncate text-sm font-semibold">{slider ? 'Before / After' : 'After'}</div>
            <div className="relative">
              <img src={after || undefined} alt="After" className="w-full rounded-md" />
              {slider && <span className="absolute inset-y-0 z-10 w-0.5 bg-white shadow" style={{left:split+'%'}}/>}
              {slider && <img src={before || undefined} alt="Before" className="absolute inset-0 w-full rounded-md"
                style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }} />}
            </div>
            {slider && <input aria-label="Split Slider" className="w-full" type="range" value={split} onChange={e => setSplit(+e.target.value)} />}
          </div>
        </div>
        <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-900">EXIF tags written · {preview.updatedTags.join(', ') || 'None'}</div>
        <div className="card overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead><tr><th>Field</th><th>Original</th><th>Excel</th><th>Action</th></tr></thead>
            <tbody>{fields.map(key => <tr key={key}>
              <td className="capitalize">{key}</td><td className="measurement">{draft.before[key] || '—'}</td>
              <td className="measurement">{input.correction?.values[key] || '—'}</td><td className={draft.actions[key] === "update" ? "text-primary font-semibold" : "text-slate-500"}>{labels[draft.actions[key]]}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>
      <aside className="card space-y-3 p-4 text-sm">
        <h2 className="text-base">Watermark settings</h2>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" disabled={busy} onClick={() => scan("local")}>Local OCR</button>
          <button className="btn" disabled={busy || !aiConfigured} title={aiConfigured ? "Uses Gemini" : "Set GEMINI_API_KEY on the server to enable"} onClick={() => scan("ai")}>AI OCR</button>
        </div>
        {!stamp && input.correction && <button className="w-full rounded-md border border-blue-200 p-2 text-primary"
          onClick={() => { setMode('Side-by-Side'); update({ stamp: { x: 0.04, y: 0.7, width: 0.42, height: 0.24 }, method: 'full redraw' }) }}>
          Place stamp box
        </button>}
        {(error || preview.error) && <p role="alert" className="text-red-600">{error || preview.error}</p>}
        <label><input type="checkbox" checked={settings.phone} onChange={e => update({ phone: e.target.checked })} /> Keep Original (Phone Storage)</label>
        <label><input type="checkbox" checked={settings.remove} onChange={e => update({
          remove: e.target.checked, duplicate: input.clusters.length > 1 ? undefined : { x: 0.02, y: 0.72, width: 0.44, height: 0.24 },
        })} /> Remove Second Watermark</label>
        <select aria-label="Side rule" value={settings.rule} onChange={e => update({ rule: e.target.value as EditSettings['rule'], stamp: undefined, duplicate: undefined })}>
          {rules.map(rule => <option key={rule}>{rule}</option>)}
        </select>
        <button className="w-full rounded-md border border-blue-200 p-2 text-primary" onClick={() => update({ values: input.correction?.values ?? {} })}>Sync from Excel</button>
        <div className="grid grid-cols-2 gap-3"><label className="col-span-2">Label<input value={settings.label} onChange={e => update({ label: e.target.value, method: 'full redraw' })} /></label>
        {fields.map(field => <label key={field} className={field === "note" ? "col-span-2 capitalize" : "capitalize"}>{field}
          <input className="measurement" value={settings.values[field] ?? ''} onChange={e => update({ values: { ...settings.values, [field]: e.target.value } })} />
        </label>)}</div>
        <label>Edit Method<select value={settings.method} onChange={e => update({ method: e.target.value as EditSettings['method'] })}>
          {methods.map(method => <option key={method}>{method}</option>)}
        </select></label>
        <label>Background &amp; Style<select value={settings.style} onChange={e => update({ style: e.target.value as EditSettings['style'], method: 'full redraw' })}>
          {['auto', 'transparent', 'semi-transparent', 'solid', 'clean-only'].map(style => <option key={style}>{style}</option>)}
        </select></label>
        <label>Text Size <span className="measurement float-right">{Math.round(settings.scale * 100)}%</span><input type="range" min="0.5" max="1.5" step="0.05" value={settings.scale} onChange={e => update({ scale: +e.target.value })} /></label>
        <label>Box Opacity <span className="measurement float-right">{Math.round(settings.opacity * 100)}%</span><input type="range" min="0" max="1" step="0.05" value={settings.opacity} onChange={e => update({ opacity: +e.target.value, method: 'full redraw' })} /></label>
      </aside>
    </div>
  </dialog>
}
