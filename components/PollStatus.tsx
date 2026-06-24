import { useVotingStore } from '@/lib/store'
import { Badge, Countdown, Dot, Address, StatTile } from './ui'

const PHASE_LABEL: Record<string, { label: string; tone: any }> = {
  registration: { label: 'Registration open', tone: 'primary' },
  voting: { label: 'Voting open', tone: 'success' },
  results: { label: 'Results', tone: 'neutral' },
  governance: { label: 'Governance', tone: 'warning' },
}

export default function PollStatus() {
  const {
    activeDao,
    activePollAddress,
    pollTitle,
    pollStatus,
    registrationDeadline,
    votingDeadline,
    totalRegistered,
    totalVotes,
    participationRate,
    paused,
    resultsFinalized,
  } = useVotingStore()

  const phase = PHASE_LABEL[pollStatus] ?? PHASE_LABEL.results
  const phaseDeadline = pollStatus === 'registration' ? registrationDeadline : votingDeadline

  return (
    <div className="card space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={phase.tone}><Dot tone={phase.tone} />{phase.label}</Badge>
          {paused && <Badge tone="danger">Paused</Badge>}
          {resultsFinalized && <Badge tone="success">Finalized</Badge>}
        </div>
        {activeDao && (
          <div className="text-xs font-medium uppercase tracking-wide text-muted">{activeDao.name}</div>
        )}
        <h2 className="text-xl font-semibold leading-tight text-foreground">{pollTitle}</h2>
        {activePollAddress && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>Poll</span>
            <Address value={activePollAddress} />
          </div>
        )}
      </div>

      <div className="divider" />

      <div className="space-y-3">
        <TimelineRow label="Registration closes" deadline={registrationDeadline} active={pollStatus === 'registration'} />
        <TimelineRow label="Voting closes" deadline={votingDeadline} active={pollStatus === 'voting'} />
      </div>

      {phaseDeadline > 0 && (
        <div className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-center">
          <div className="label">
            {pollStatus === 'registration' ? 'Time left to register' : pollStatus === 'voting' ? 'Time left to vote' : 'Phase'}
          </div>
          <div className="mt-1 text-2xl font-semibold text-foreground"><Countdown deadline={phaseDeadline} /></div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Registered" value={totalRegistered} />
        <StatTile label="Votes cast" value={totalVotes} />
        <StatTile label="Turnout" value={`${(participationRate / 100).toFixed(participationRate % 100 === 0 ? 0 : 1)}%`} hint="of registered" />
        <StatTile label="Governance" value={activeDao?.govType === 'TOKEN' ? 'Token' : 'Multisig'} />
      </div>
    </div>
  )
}

function TimelineRow({ label, deadline, active }: { label: string; deadline: number; active: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="flex items-center gap-2">
        <Dot tone={active ? 'primary' : 'neutral'} />
        <span className={active ? 'font-medium text-foreground' : 'text-muted'}>{label}</span>
      </span>
      <span className="tabular-nums text-muted"><Countdown deadline={deadline} prefix="in " /></span>
    </div>
  )
}
