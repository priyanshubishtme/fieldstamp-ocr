export function UploadStrip({ upload, demo, template, disabled }: {
  upload: (kind: 'zip' | 'sheet', file: File) => void
  demo: () => void
  template: () => void
  disabled: boolean
}) {
  return <fieldset disabled={disabled} className="card grid gap-4 p-4 md:grid-cols-[1fr_1fr_auto]">
    {(['zip', 'sheet'] as const).map(kind => <label key={kind} className="rounded-lg border border-dashed border-slate-300 p-4">
      {kind === 'zip' ? 'Original Photos ZIP' : 'Correction Excel Sheet'}
      <input type="file" accept={kind === 'zip' ? '.zip' : '.xlsx,.xls,.csv'} className="mt-2 block w-full text-xs file:mr-3 file:rounded-md file:bg-blue-50 file:px-3 file:py-2 file:text-primary"
        onChange={event => { const file = event.target.files?.[0]; if (file) upload(kind, file) }} />
    </label>)}
    <div className="flex flex-col justify-center gap-2 text-sm font-medium">
      <button onClick={template} className="rounded-lg border border-slate-200 px-4 py-2">Download Sample Template</button>
      <button onClick={demo} className="rounded-lg bg-blue-50 px-4 py-2 text-primary">Load Demo Batch (6 Photos)</button>
    </div>
  </fieldset>
}
