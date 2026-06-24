import { useEffect, useState } from 'react'
import { useVotingStore } from '@/lib/store'
import { gatewayUrl, isPinned } from '@/lib/ipfs'
import PollStatus from './PollStatus'
import Results from './Results'
import ProposalMarkdown from './ProposalMarkdown'
import { RegisterStep, VoteStep } from './VoteForm'
import { Alert, Badge, Spinner } from './ui'

type Step = 'proposal' | 'register' | 'vote' | 'results'

const STEPS: { id: Step; label: string }[] = [
  { id: 'proposal', label: 'Proposal' },
  { id: 'register', label: 'Register' },
  { id: 'vote', label: 'Vote' },
  { id: 'results', label: 'Results' },
]

/** Right-side panel for the selected poll: proposal + status + register/vote/results. */
export default function PollPanel() {
  const { activePollAddress, walletConnected } = useVotingStore()
  const [step, setStep] = useState<Step>('proposal')

  useEffect(() => {
    setStep('proposal')
  }, [activePollAddress])

  if (!activePollAddress) return null

  return (
    <div className="space-y-5">
      <PollStatus />

      <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-surface p-1">
        {STEPS.map((s) => (
          <button
            key={s.id}
            onClick={() => setStep(s.id)}
            className={`rounded-lg px-2 py-2 text-sm font-medium transition-colors ${step === s.id ? 'bg-surface-2 text-foreground shadow-sm' : 'text-muted hover:text-foreground'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {step === 'proposal' ? (
        <ProposalView />
      ) : !walletConnected && step !== 'results' ? (
        <Alert kind="info">Connect your wallet to {step}.</Alert>
      ) : step === 'register' ? (
        <RegisterStep />
      ) : step === 'vote' ? (
        <VoteStep />
      ) : (
        <Results />
      )}
    </div>
  )
}

function ProposalView() {
  const { proposalCid, proposalMarkdown, loadingProposal } = useVotingStore()
  const url = gatewayUrl(proposalCid)
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-foreground">Proposal</h3>
        {proposalCid &&
          (isPinned(proposalCid) ? (
            <a href={url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
              IPFS ↗
            </a>
          ) : (
            <Badge tone="neutral">Local IPFS</Badge>
          ))}
      </div>
      {loadingProposal ? (
        <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading from IPFS…</div>
      ) : (
        <ProposalMarkdown content={proposalMarkdown} />
      )}
      {proposalCid && (
        <p className="break-all pt-1 font-mono text-[10px] text-muted">CID: {proposalCid}</p>
      )}
    </div>
  )
}
