interface LogTerminalProps {
  entries: readonly string[]
}

export function LogTerminal({ entries }: LogTerminalProps) {
  return (
    <details className="rounded-xl bg-terminal px-5 text-slate-100">
      <summary className="cursor-pointer py-4 text-sm font-medium">
        Processing log
        <span className="ml-2 font-mono tabular-nums text-slate-400">{entries.length}</span>
      </summary>
      <div role="log" className="max-h-64 overflow-y-auto pb-4 font-mono text-xs leading-6">
        {entries.length === 0 ? 'Waiting for a batch.' : entries.map((entry, index) => (
          <div key={index} className="whitespace-pre-wrap break-words">{entry}</div>
        ))}
      </div>
    </details>
  )
}
