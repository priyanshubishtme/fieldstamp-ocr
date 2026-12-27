import { ChevronDown, Terminal } from 'lucide-react'

export function LogTerminal({ entries }: { entries: readonly string[] }) {
  return <details className="log">
    <summary><Terminal size={18}/>Processing log <span>{entries.length}</span><ChevronDown className="ml-auto" size={18}/></summary>
    <div role="log">
      {entries.length ? entries.map((entry, i) => <div key={i}><b>{String(i+1).padStart(2,'0')}</b> {entry}</div>) : 'Waiting for a batch.'}
    </div>
  </details>
}
