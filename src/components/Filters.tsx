import { Boxes, MapPin, Activity, Copy, ScanLine, PencilRuler } from 'lucide-react'
import type { EditSettings, PhotoRecord, Rule } from '../types'

export const rules: Rule[] = ['Remove Left, Keep Right', 'Keep Left, Remove Right', 'Edit Left Only']
export const methods = ['surgical', 'full redraw'] as const
export type Selection = { block: string; site: string; activity: string }
export const emptySelection: Selection = { block: '', site: '', activity: '' }

export function filtered(records: PhotoRecord[], selection: Selection) {
  return records.filter(record => (Object.keys(selection) as (keyof Selection)[])
    .every(key => !selection[key] || record.correction?.[key] === selection[key]))
}

export function Filters({ records, selection, onSelect, settings, onSettings, disabled }: {
  records: PhotoRecord[]
  selection: Selection
  onSelect: (value: Selection) => void
  settings: Pick<EditSettings, 'method' | 'rule'>
  onSettings: (settings: Pick<EditSettings, 'method' | 'rule'>) => void
  disabled: boolean
}) {
  const options = (key: keyof Selection) => {
    const scope = { ...selection, activity: '' }
    if (key !== 'activity') scope.site = ''
    if (key === 'block') scope.block = ''
    return [...new Set(filtered(records, scope).map(r => r.correction?.[key]).filter(Boolean))].sort()
  }
  return <fieldset disabled={disabled} className="card tools">
    {(['block', 'site', 'activity'] as const).map(key => {
      const Icon = {block:Boxes, site:MapPin, activity:Activity}[key]
      return <label key={key}>
        <span>{key}{key === 'activity' && <em> (optional)</em>}</span>
        <div className="select"><Icon/><select value={selection[key]} onChange={event => {
          const next = { ...selection, [key]: event.target.value }
          if (key !== 'activity') next.activity = ''
          if (key === 'block') next.site = ''
          onSelect(next)
        }}>
          <option value="">All {key === 'activity' ? 'activities' : key+'s'}</option>
          {options(key).map(value => <option key={value}>{value}</option>)}
        </select></div>
      </label>
    })}
    <label>Double Watermark Rule
      <div className="select"><Copy/><select value={settings.rule} onChange={e => onSettings({ ...settings, rule: e.target.value as Rule })}>
        {rules.map(rule => <option key={rule}>{rule}</option>)}
      </select></div>
    </label>
    <div role="group" aria-label="Edit Method">Edit Method
      <div className="segments">{methods.map(method => <button key={method} aria-pressed={settings.method === method}
        onClick={() => {if(method !== settings.method) onSettings({...settings,method})}}>
        {method === 'surgical' ? <><ScanLine/>Surgical</> : <><PencilRuler/>Full redraw</>}
      </button>)}</div>
    </div>
  </fieldset>
}
