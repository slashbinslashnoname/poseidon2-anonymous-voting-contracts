import { useEffect, useState } from 'react'
import { useVotingStore } from '@/lib/store'
import { Address, Badge, Chip, Dot, Spinner } from './ui'

type Filter = 'all' | 'present' | 'past'
const PRESENT = new Set(['Registration Open', 'Voting Open'])

function statusTone(status: string): { tone: any; label: string } {
  switch (status) {
    case 'Registration Open':
      return { tone: 'primary', label: 'Registration' }
    case 'Voting Open':
      return { tone: 'success', label: 'Voting open' }
    case 'Awaiting Results':
      return { tone: 'warning', label: 'Awaiting results' }
    case 'Completed':
      return { tone: 'neutral', label: 'Completed' }
    default:
      return { tone: 'neutral', label: status || 'Unavailable' }
  }
}

export default function PollLibrary({
  onSelect,
  onCreate,
}: {
  onSelect: (addr: string) => void
  onCreate: () => void
}) {
  const { daoPolls, loadingPolls, refreshDaoPolls, activePollAddress, isDaoCreator } = useVotingStore()
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    void refreshDaoPolls()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const counts = {
    all: daoPolls.length,
    present: daoPolls.filter((p) => PRESENT.has(p.status)).length,
    past: daoPolls.filter((p) => !PRESENT.has(p.status)).length,
  }
  const visible =
    filter === 'all' ? daoPolls : filter === 'present' ? daoPolls.filter((p) => PRESENT.has(p.status)) : daoPolls.filter((p) => !PRESENT.has(p.status))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All · {counts.all}</Chip>
          <Chip active={filter === 'present'} onClick={() => setFilter('present')}>Present · {counts.present}</Chip>
          <Chip active={filter === 'past'} onClick={() => setFilter('past')}>Past · {counts.past}</Chip>
        </div>
        {isDaoCreator() && <button className="btn-primary" onClick={onCreate}>+ Create poll</button>}
      </div>

      {loadingPolls && daoPolls.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading polls…</div>
      ) : visible.length === 0 ? (
        <div className="card text-center text-sm text-muted">
          {daoPolls.length === 0 ? 'No polls in this DAO yet.' : 'No polls match this filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => {
            const s = statusTone(p.status)
            const active = activePollAddress === p.address
            return (
              <div
                key={p.address}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(p.address)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(p.address)}
                className={`flex cursor-pointer flex-col gap-3 rounded-2xl border bg-surface p-5 text-left shadow-sm transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${active ? 'border-primary/40 ring-1 ring-primary/30' : 'border-border'}`}
              >
                <Badge tone={s.tone}><Dot tone={s.tone} />{s.label}</Badge>
                <h3 className="line-clamp-2 text-base font-semibold text-foreground">{p.title}</h3>
                <div className="mt-auto space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{p.votes} votes</span>
                    <span>{p.registered} registered</span>
                  </div>
                  <Address value={p.address} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
