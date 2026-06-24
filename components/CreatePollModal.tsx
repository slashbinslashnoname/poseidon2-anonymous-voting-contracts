import { useState } from 'react'
import { useVotingStore } from '@/lib/store'
import { config } from '@/lib/config'
import { Alert, Badge, Modal, Spinner } from './ui'
import DurationPicker from './DurationPicker'
import ProposalMarkdown from './ProposalMarkdown'

const TEMPLATE = `## Summary

Describe what this poll proposes.

## Motivation

Why should the DAO do this?

## Details

- Point one
- Point two

## Risks

Anything to watch out for.
`

export default function CreatePollModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createPoll, activeDao } = useVotingStore()
  const [title, setTitle] = useState('')
  const [markdown, setMarkdown] = useState(TEMPLATE)
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [regSeconds, setRegSeconds] = useState(3600)
  const [voteSeconds, setVoteSeconds] = useState(86400)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await createPoll({
        title: title.trim() || 'Untitled Poll',
        registrationDuration: Math.max(3600, regSeconds),
        votingDuration: Math.max(3600, voteSeconds),
        markdown,
      })
      setTitle('')
      setMarkdown(TEMPLATE)
      onClose()
    } catch (err: any) {
      setError(err.reason || err.shortMessage || err.message || 'Failed to create poll')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create a poll">
      <div className="space-y-4">
        <Alert kind="info">
          Created inside <span className="font-medium">{activeDao?.name ?? 'this DAO'}</span> and finalized by its governance.
        </Alert>

        <label className="block space-y-1">
          <span className="text-xs text-muted">Poll question</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Should we ship feature X?" className="input-field" />
        </label>

        {/* Proposal markdown → IPFS */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">Proposal (markdown → IPFS)</span>
            <div className="flex items-center gap-2">
              <Badge tone="neutral">{config.pinataJwt ? 'Pinata' : 'Local IPFS'}</Badge>
              <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs">
                <button onClick={() => setTab('write')} className={`rounded px-2 py-1 ${tab === 'write' ? 'bg-surface-2 text-foreground' : 'text-muted'}`}>Write</button>
                <button onClick={() => setTab('preview')} className={`rounded px-2 py-1 ${tab === 'preview' ? 'bg-surface-2 text-foreground' : 'text-muted'}`}>Preview</button>
              </div>
            </div>
          </div>
          {tab === 'write' ? (
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              rows={8}
              className="input-field font-mono text-xs leading-relaxed"
              placeholder="# Proposal…"
            />
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-border bg-surface p-4">
              <ProposalMarkdown content={markdown} />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DurationPicker label="Registration window" seconds={regSeconds} onChange={setRegSeconds} minSeconds={3600} />
          <DurationPicker label="Voting window" seconds={voteSeconds} onChange={setVoteSeconds} minSeconds={3600} />
        </div>

        <p className="text-xs text-muted">
          Minimum 1 hour each. The proposal is pinned to IPFS and its CID stored on-chain with the poll.
        </p>
        {error && <Alert kind="error">{error}</Alert>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={submit} disabled={busy} className="btn-primary">
            {busy ? (<><Spinner /> Publishing…</>) : 'Create poll'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
