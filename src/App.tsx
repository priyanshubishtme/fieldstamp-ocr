import { useState } from 'react'
import { LogTerminal } from './components/LogTerminal'

const tabs = ['Workspace', 'Flags', 'Excel'] as const
type Tab = typeof tabs[number]

interface AppProps {
  hasBatch?: boolean
  onLoadDemo?: () => void
  onDownload?: () => void
  log?: readonly string[]
}

export function App({ hasBatch = false, onLoadDemo, onDownload, log = [] }: AppProps) {
  const [active, setActive] = useState<Tab>('Workspace')
  const action = hasBatch ? onDownload : onLoadDemo

  return (
    <>
      <header className="sticky top-0 z-10 overflow-x-auto border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 w-max min-w-full items-center gap-6 whitespace-nowrap px-4 sm:px-6">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="rounded-lg bg-primary p-2 text-white" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6" />
                <circle cx="12" cy="12" r="4" />
              </svg>
            </span>
            FieldStamp <span className="font-medium text-slate-500">Batch Studio</span>
          </div>
          <nav aria-label="Studio" className="flex h-full gap-2">
            {tabs.map(tab => (
              <button
                key={tab}
                aria-current={active === tab ? 'page' : undefined}
                onClick={() => setActive(tab)}
                className="border-b-2 border-transparent px-3 text-sm font-medium text-slate-600 hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
              >
                {tab}
              </button>
            ))}
          </nav>
          <button
            className={`ml-auto rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed ${hasBatch ? 'bg-export' : 'bg-primary'}`}
            onClick={action}
            disabled={!action}
          >
            {hasBatch ? 'Download ZIP' : 'Load Demo Batch'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        <section className="card p-6" aria-label={active}>
          {active === 'Workspace' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-dashed border-slate-300 p-6 font-medium">
                Original Photos ZIP
              </div>
              <div className="rounded-lg border border-dashed border-slate-300 p-6 font-medium">
                Correction Excel Sheet
              </div>
            </div>
          )}
          {active === 'Flags' && <p className="text-sm text-slate-500">No flags to review.</p>}
          {active === 'Excel' && <p className="text-sm text-slate-500">No correction sheet loaded.</p>}
        </section>
        <LogTerminal entries={log} />
      </main>
    </>
  )
}
