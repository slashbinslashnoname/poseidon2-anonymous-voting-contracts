import { useCallback, useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { useVotingStore } from '@/lib/store'
import { config } from '@/lib/config'
import {
  PROPOSAL_STATES,
  type StoredProposal,
  loadProposals,
  createProposal,
  castVote,
  queueProposal,
  executeProposal,
  proposalInfo,
  encodeFinalizePoll,
} from '@/lib/governor'
import { Alert, Badge, Dot, SectionHeader, Spinner } from './ui'

const stateTone = (s: number): any =>
  s === 7 ? 'success' : s === 3 || s === 2 || s === 6 ? 'danger' : s === 1 ? 'warning' : 'primary'

type Live = Record<string, Awaited<ReturnType<typeof proposalInfo>>>

export default function ProposalConsole() {
  const { activeDao, activePollAddress, walletAddress, signer, totalVotes, devMineBlocks, devAdvanceTime } =
    useVotingStore()
  const governor = activeDao?.governance
  const [proposals, setProposals] = useState<StoredProposal[]>([])
  const [live, setLive] = useState<Live>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const isLocal = config.chainId === 31337n

  const refresh = useCallback(async () => {
    if (!governor) return
    const list = loadProposals(governor)
    setProposals(list)
    const infos = await Promise.all(
      list.map((p) => proposalInfo(governor, p.id, walletAddress ?? undefined).catch(() => null))
    )
    const map: Live = {}
    list.forEach((p, i) => {
      if (infos[i]) map[p.id] = infos[i]!
    })
    setLive(map)
  }, [governor, walletAddress])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k)
    setError(null)
    try {
      await fn()
      await refresh()
    } catch (err: any) {
      setError(err.reason || err.shortMessage || err.message || 'Transaction failed')
    } finally {
      setBusy(null)
    }
  }

  if (!governor || !signer) return null

  return (
    <div className="card space-y-4">
      <SectionHeader
        title="Proposals"
        subtitle="Token-weighted proposals execute through the timelock treasury."
        right={
          <button className="btn-secondary" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? 'Close' : '+ New proposal'}
          </button>
        }
      />

      {error && <Alert kind="error">{error}</Alert>}

      {showCreate && (
        <CreateProposal
          totalVotes={totalVotes}
          pollAddress={activePollAddress ?? ''}
          busy={busy === 'create'}
          onCreate={(actions, description, kind) =>
            run('create', async () => {
              await createProposal(signer, governor, actions, description, kind)
              setShowCreate(false)
            })
          }
        />
      )}

      {isLocal && (
        <div className="flex flex-wrap gap-2 rounded-lg border border-dashed border-border p-2">
          <span className="self-center text-xs text-muted">Dev:</span>
          <button className="btn-ghost text-xs" disabled={busy !== null} onClick={() => run('mine', () => devMineBlocks(2))}>
            ⛏ Mine 2 (activate)
          </button>
          <button className="btn-ghost text-xs" disabled={busy !== null} onClick={() => run('mine', () => devMineBlocks(51))}>
            ⛏ Mine 51 (end vote)
          </button>
          <button className="btn-ghost text-xs" disabled={busy !== null} onClick={() => run('time', () => devAdvanceTime(60))}>
            ⏩ +60s (timelock)
          </button>
        </div>
      )}

      {proposals.length === 0 ? (
        <p className="text-sm text-muted">No proposals yet.</p>
      ) : (
        <div className="space-y-3">
          {proposals.map((p) => {
            const info = live[p.id]
            const state = info?.state ?? 0
            return (
              <div key={p.id} className="rounded-xl border border-border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone={stateTone(state)}>
                        <Dot tone={stateTone(state)} />
                        {PROPOSAL_STATES[state] ?? '—'}
                      </Badge>
                      {p.kind === 'finalize' && <Badge tone="neutral">Finalize poll</Badge>}
                    </div>
                    <p className="mt-2 text-sm text-foreground">{p.description}</p>
                  </div>
                </div>

                {info && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <VoteStat label="For" value={info.forVotes} tone="text-green-600 dark:text-green-400" />
                    <VoteStat label="Against" value={info.against} tone="text-red-600 dark:text-red-400" />
                    <VoteStat label="Abstain" value={info.abstain} tone="text-muted" />
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {state === 1 && !info?.hasVoted && (
                    <>
                      <button className="btn-primary" disabled={busy !== null} onClick={() => run('v' + p.id, () => castVote(signer, governor, p.id, 1))}>
                        Vote For
                      </button>
                      <button className="btn-secondary" disabled={busy !== null} onClick={() => run('a' + p.id, () => castVote(signer, governor, p.id, 0))}>
                        Against
                      </button>
                      <button className="btn-ghost" disabled={busy !== null} onClick={() => run('ab' + p.id, () => castVote(signer, governor, p.id, 2))}>
                        Abstain
                      </button>
                    </>
                  )}
                  {state === 1 && info?.hasVoted && <Badge tone="success">You voted</Badge>}
                  {state === 4 && (
                    <button className="btn-primary" disabled={busy !== null} onClick={() => run('q' + p.id, () => queueProposal(signer, governor, p))}>
                      {busy === 'q' + p.id ? <Spinner /> : null} Queue
                    </button>
                  )}
                  {state === 5 && (
                    <button className="btn-primary" disabled={busy !== null} onClick={() => run('e' + p.id, () => executeProposal(signer, governor, p))}>
                      {busy === 'e' + p.id ? <Spinner /> : null} Execute
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function VoteStat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg bg-surface-2 py-2">
      <div className={`text-base font-semibold ${tone}`}>{value.toLocaleString()}</div>
      <div className="text-muted">{label}</div>
    </div>
  )
}

function CreateProposal({
  totalVotes,
  pollAddress,
  busy,
  onCreate,
}: {
  totalVotes: number
  pollAddress: string
  busy: boolean
  onCreate: (
    actions: { target: string; value: string; calldata: string }[],
    description: string,
    kind: 'finalize' | 'custom'
  ) => void
}) {
  const [kind, setKind] = useState<'finalize' | 'custom'>('finalize')
  const [description, setDescription] = useState('')
  const [yes, setYes] = useState(totalVotes)
  const [no, setNo] = useState(0)
  const [target, setTarget] = useState('')
  const [valueEth, setValueEth] = useState('0')
  const [calldata, setCalldata] = useState('0x')

  const submit = () => {
    if (kind === 'finalize') {
      const actions = [{ target: pollAddress, value: '0', calldata: encodeFinalizePoll(yes, no) }]
      onCreate(actions, description || `Finalize poll: ${yes} yes / ${no} no`, 'finalize')
    } else {
      let wei = '0'
      try {
        wei = ethers.parseEther(valueEth || '0').toString()
      } catch {
        /* ignore */
      }
      const actions = [{ target, value: wei, calldata: calldata || '0x' }]
      onCreate(actions, description || 'Treasury action', 'custom')
    }
  }

  const finalizeValid = yes + no === totalVotes && totalVotes > 0
  const customValid = ethers.isAddress(target)

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          className={`rounded-lg border p-2 text-sm ${kind === 'finalize' ? 'border-primary/50 bg-primary/5 text-foreground' : 'border-border text-muted'}`}
          onClick={() => setKind('finalize')}
        >
          Finalize poll result
        </button>
        <button
          className={`rounded-lg border p-2 text-sm ${kind === 'custom' ? 'border-primary/50 bg-primary/5 text-foreground' : 'border-border text-muted'}`}
          onClick={() => setKind('custom')}
        >
          Treasury action
        </button>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-muted">Description</span>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className="input-field" placeholder="What does this proposal do?" />
      </label>

      {kind === 'finalize' ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs text-muted">Yes</span>
              <input type="number" min={0} value={yes} onChange={(e) => setYes(Math.max(0, Number(e.target.value)))} className="input-field" />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">No</span>
              <input type="number" min={0} value={no} onChange={(e) => setNo(Math.max(0, Number(e.target.value)))} className="input-field" />
            </label>
          </div>
          {!finalizeValid && (
            <p className="text-xs text-amber-600 dark:text-amber-400">Yes + No must equal the {totalVotes} on-chain votes.</p>
          )}
        </>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Target address</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} className="input-field" placeholder="0x…" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs text-muted">Value (ETH)</span>
              <input value={valueEth} onChange={(e) => setValueEth(e.target.value)} className="input-field" />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">Calldata</span>
              <input value={calldata} onChange={(e) => setCalldata(e.target.value)} className="input-field font-mono" placeholder="0x" />
            </label>
          </div>
        </>
      )}

      <button
        className="btn-primary w-full"
        disabled={busy || (kind === 'finalize' ? !finalizeValid : !customValid)}
        onClick={submit}
      >
        {busy ? <Spinner /> : null} Create proposal
      </button>
    </div>
  )
}
