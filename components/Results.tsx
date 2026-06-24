import React from 'react'
import { useVotingStore } from '@/lib/store'
import { Badge, SectionHeader } from './ui'

export default function Results() {
  const { yesVotes, noVotes, totalVotes, resultsFinalized } = useVotingStore()

  const yesPct = totalVotes > 0 ? (yesVotes / totalVotes) * 100 : 0
  const noPct = totalVotes > 0 ? (noVotes / totalVotes) * 100 : 0
  const leading = yesVotes === noVotes ? 'Tie' : yesVotes > noVotes ? '👍 Yes' : '👎 No'

  return (
    <div className="card space-y-6">
      <SectionHeader
        title="Results"
        subtitle={resultsFinalized ? 'Final, on-chain tally.' : 'Live tally — not yet finalized.'}
        right={
          resultsFinalized ? (
            <Badge tone="success">Finalized ✓</Badge>
          ) : (
            <Badge tone="warning">Pending</Badge>
          )
        }
      />

      <div className="space-y-5">
        <ResultBar icon="👍" label="Yes" count={yesVotes} pct={yesPct} color="bg-green-500" />
        <ResultBar icon="👎" label="No" count={noVotes} pct={noPct} color="bg-red-500" />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Mini label="Total" value={totalVotes} />
        <Mini label="Leading" value={leading} />
        <Mini label="Margin" value={Math.abs(yesVotes - noVotes)} />
      </div>

      {resultsFinalized ? (
        <Note kind="success" title="Results finalized">
          The tally has been finalized on-chain and can no longer change.
        </Note>
      ) : (
        <Note kind="warning" title="Awaiting finalization">
          An admin can finalize directly, or route the tally through governance for approval.
        </Note>
      )}
    </div>
  )
}

function ResultBar({
  icon,
  label,
  count,
  pct,
  color,
}: {
  icon: string
  label: string
  count: number
  pct: number
  color: string
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-2 font-medium text-foreground">
          <span className="text-xl">{icon}</span>
          {label}
        </span>
        <span className="text-sm text-muted">
          <span className="text-base font-semibold text-foreground">{count}</span> ·{' '}
          {pct.toFixed(1)}%
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

function Mini({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="stat text-center">
      <div className="label">{label}</div>
      <div className="mt-1 text-lg font-semibold text-foreground">{value}</div>
    </div>
  )
}

function Note({
  kind,
  title,
  children,
}: {
  kind: 'success' | 'warning'
  title: string
  children: React.ReactNode
}) {
  const styles =
    kind === 'success'
      ? 'border-green-500/20 bg-green-500/10 text-green-700 dark:text-green-300'
      : 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return (
    <div className={`rounded-lg border px-4 py-3 ${styles}`}>
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-0.5 text-sm opacity-90">{children}</p>
    </div>
  )
}
