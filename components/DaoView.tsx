import { useState } from 'react'
import { useVotingStore } from '@/lib/store'
import { config } from '@/lib/config'
import PollLibrary from './PollLibrary'
import Governance from './Governance'
import { Address, Badge, Spinner } from './ui'

type Tab = 'polls' | 'governance' | 'tools'

export default function DaoView({
  onSelectPoll,
  onCreatePoll,
}: {
  onSelectPoll: (addr: string) => void
  onCreatePoll: () => void
}) {
  const { activeDao, selectDao } = useVotingStore()
  const [tab, setTab] = useState<Tab>('polls')
  const isLocal = config.chainId === 31337n

  if (!activeDao) return null

  const TABS: { id: Tab; label: string }[] = [
    { id: 'polls', label: 'Polls' },
    { id: 'governance', label: 'Governance' },
    ...(isLocal ? [{ id: 'tools' as Tab, label: 'Dev tools' }] : []),
  ]

  return (
    <div className="space-y-6">
      {/* DAO header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button onClick={() => selectDao(null)} className="mb-1 text-sm text-muted hover:text-foreground">
            ← All DAOs
          </button>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">{activeDao.name}</h1>
            <Badge tone={activeDao.govType === 'TOKEN' ? 'primary' : 'neutral'}>
              {activeDao.govType === 'TOKEN' ? 'Token DAO' : 'Multisig'}
            </Badge>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span>Governance</span>
            <Address value={activeDao.governance} />
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <nav className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`relative px-4 py-2.5 text-sm font-medium transition-colors ${tab === t.id ? 'text-foreground' : 'text-muted hover:text-foreground'}`}
          >
            {t.label}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </nav>

      {tab === 'polls' && <PollLibrary onSelect={onSelectPoll} onCreate={onCreatePoll} />}
      {tab === 'governance' && <Governance />}
      {tab === 'tools' && <DevTools />}
    </div>
  )
}

function DevTools() {
  const { devAdvanceTime, devMineBlocks } = useVotingStore()
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k)
    try {
      await fn()
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="card space-y-3 border-dashed">
      <div>
        <h3 className="font-semibold">Local dev tools</h3>
        <p className="text-sm text-muted">Anvil only — move polls and proposals through their phases.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" disabled={busy !== null} onClick={() => run('h', () => devAdvanceTime(3600 + 5))}>{busy === 'h' ? <Spinner /> : null} ⏩ +1 hour</button>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => run('d', () => devAdvanceTime(86400 + 5))}>{busy === 'd' ? <Spinner /> : null} ⏩ +1 day</button>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => run('m', () => devMineBlocks(51))}>{busy === 'm' ? <Spinner /> : null} ⛏ Mine 51 blocks</button>
      </div>
    </div>
  )
}
