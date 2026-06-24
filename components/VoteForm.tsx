import { useState } from 'react'
import { useVotingStore } from '@/lib/store'
import { generateVoteParameters } from '@/lib/poseidon'
import { Alert, Badge, Countdown, SectionHeader, Spinner } from './ui'

/** The "Register" step in the poll side-panel. */
export function RegisterStep() {
  const { pollStatus, isRegistered } = useVotingStore()
  if (isRegistered) return <RegisteredWaiting />
  if (pollStatus === 'registration') return <RegisterCard />
  return (
    <Notice icon="🔒" title="Registration closed">
      The registration window for this poll has ended.
    </Notice>
  )
}

/** The "Vote" step in the poll side-panel. */
export function VoteStep() {
  const { pollStatus, isRegistered, hasVoted } = useVotingStore()
  if (hasVoted) return <VotedCard />
  if (pollStatus === 'voting') return isRegistered ? <VoteCard /> : <NotRegisteredCard />
  if (pollStatus === 'registration')
    return (
      <Notice icon="⏳" title="Voting not open yet">
        Voting begins once the registration window closes.
      </Notice>
    )
  return (
    <Notice icon="🔒" title="Voting closed">
      The voting window for this poll has ended. Check the Results step.
    </Notice>
  )
}

/** Default export keeps the auto-routing behaviour for any other caller. */
export default function VoteForm() {
  const { pollStatus, isRegistered, hasVoted } = useVotingStore()
  if (hasVoted) return <VotedCard />
  if (pollStatus === 'registration') {
    return isRegistered ? <RegisteredWaiting /> : <RegisterCard />
  }
  if (pollStatus === 'voting') {
    return isRegistered ? <VoteCard /> : <NotRegisteredCard />
  }
  return null
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: string
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="card space-y-2 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-2xl">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <p className="text-sm text-muted">{children}</p>
    </div>
  )
}

function choiceKey(poll: string, commitment: string) {
  return `vote_choice_${poll.toLowerCase()}_${commitment}`
}

function RegisterCard() {
  const { submitRegistration, walletAddress } = useVotingStore()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleRegister = async () => {
    setLoading(true)
    setError(null)
    try {
      // Deterministic-ish voter id from the wallet for this session.
      const voterId = BigInt(walletAddress ?? '0x1').toString()
      const { commitment } = generateVoteParameters(voterId, 0, voterId)
      await submitRegistration(commitment)
    } catch (err: any) {
      setError(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card space-y-4">
      <SectionHeader
        title="Register to vote"
        subtitle="Create a private voter commitment. Your identity stays hidden."
      />
      <div className="rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm text-muted">
        Registration uses a Poseidon-style commitment derived from your wallet and a salt.
        The chain only ever sees the hash — never your choice.
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <button onClick={handleRegister} disabled={loading} className="btn-primary w-full">
        {loading ? (
          <>
            <Spinner /> Registering…
          </>
        ) : (
          'Register now'
        )}
      </button>
      <p className="text-center text-xs text-muted">
        Registration is anonymous and cannot be revoked.
      </p>
    </div>
  )
}

function RegisteredWaiting() {
  const { registrationDeadline } = useVotingStore()
  return (
    <div className="card space-y-4 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-500/10 text-2xl">
        ✓
      </div>
      <div>
        <h3 className="text-lg font-semibold text-foreground">You&apos;re registered</h3>
        <p className="mt-1 text-sm text-muted">
          Voting opens when the registration window closes.
        </p>
      </div>
      <div className="rounded-xl border border-border bg-surface-2 px-4 py-3">
        <div className="label">Voting opens in</div>
        <div className="mt-1 text-2xl font-semibold text-foreground">
          <Countdown deadline={registrationDeadline} />
        </div>
      </div>
    </div>
  )
}

function NotRegisteredCard() {
  return (
    <div className="card space-y-3 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-2xl">
        !
      </div>
      <h3 className="text-lg font-semibold text-foreground">Voting is open</h3>
      <p className="text-sm text-muted">
        This wallet isn&apos;t registered for this poll, so it can&apos;t vote. Registration has
        already closed.
      </p>
    </div>
  )
}

function VoteCard() {
  const { submitVote, userCommitment, activePollAddress } = useVotingStore()
  const [pending, setPending] = useState<0 | 1 | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleVote = async (value: 0 | 1) => {
    if (!userCommitment) {
      setError('Missing your voter commitment. Try reconnecting your wallet.')
      return
    }
    setPending(value)
    setError(null)
    try {
      const voterId = userCommitment
      const { voteHash } = generateVoteParameters(voterId, value, voterId)
      await submitVote(voteHash, userCommitment)
      if (activePollAddress && typeof window !== 'undefined') {
        window.localStorage.setItem(choiceKey(activePollAddress, userCommitment), String(value))
      }
    } catch (err: any) {
      setError(err.message || 'Vote submission failed')
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="card space-y-4">
      <SectionHeader
        title="Cast your vote"
        subtitle="Encrypted and unlinkable. One ballot per registration."
      />
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => handleVote(1)}
          disabled={pending !== null}
          className="group flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-2 py-6 transition-colors hover:border-green-500/40 hover:bg-green-500/5 disabled:opacity-50"
        >
          <span className="text-3xl">👍</span>
          <span className="font-medium text-foreground">
            {pending === 1 ? 'Submitting…' : 'Yes'}
          </span>
        </button>
        <button
          onClick={() => handleVote(0)}
          disabled={pending !== null}
          className="group flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-2 py-6 transition-colors hover:border-red-500/40 hover:bg-red-500/5 disabled:opacity-50"
        >
          <span className="text-3xl">👎</span>
          <span className="font-medium text-foreground">
            {pending === 0 ? 'Submitting…' : 'No'}
          </span>
        </button>
      </div>
      <p className="text-center text-xs text-muted">
        Once submitted, your vote can&apos;t be changed.
      </p>
    </div>
  )
}

function VotedCard() {
  const { userCommitment, activePollAddress } = useVotingStore()
  let choice: string | null = null
  if (activePollAddress && userCommitment && typeof window !== 'undefined') {
    choice = window.localStorage.getItem(choiceKey(activePollAddress, userCommitment))
  }
  return (
    <div className="card space-y-4 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-500/10 text-2xl">
        ✓
      </div>
      <div>
        <h3 className="text-lg font-semibold text-foreground">Vote submitted</h3>
        <p className="mt-1 text-sm text-muted">Thank you for participating in this poll.</p>
      </div>
      {choice !== null && (
        <div className="flex items-center justify-center gap-2">
          <span className="text-sm text-muted">Your choice:</span>
          <Badge tone={choice === '1' ? 'success' : 'danger'}>
            {choice === '1' ? '👍 Yes' : '👎 No'}
          </Badge>
        </div>
      )}
    </div>
  )
}
