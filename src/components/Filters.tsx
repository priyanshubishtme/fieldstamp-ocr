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
  return <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
    {(['block', 'site', 'activity'] as const).map(key => <label key={key}>
      {key === 'activity' ? 'Activity (optional)' : key === 'site' ? 'Site' : 'Block'}
      <select value={selection[key]} onChange={event => {
        const next = { ...selection, [key]: event.target.value }
        if (key !== 'activity') next.activity = ''
        if (key === 'block') next.site = ''
        onSelect(next)
      }}>
        <option value="">All</option>
        {options(key).map(value => <option key={value}>{value}</option>)}
      </select>
    </label>)}
    <label>Double Watermark Rule
      <select value={settings.rule} onChange={e => onSettings({ ...settings, rule: e.target.value as Rule })}>
        {rules.map(rule => <option key={rule}>{rule}</option>)}
      </select>
    </label>
    <label>Edit Method
      <select value={settings.method} onChange={e => onSettings({ ...settings, method: e.target.value as EditSettings['method'] })}>
        {methods.map(method => <option key={method}>{method}</option>)}
      </select>
    </label>
  </fieldset>
}
