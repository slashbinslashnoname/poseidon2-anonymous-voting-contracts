import { useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { useVotingStore } from '@/lib/store'
import { isNameAvailable } from '@/lib/dao'
import { Alert, Modal, Spinner } from './ui'

export default function CreateDaoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createDao, walletConnected } = useVotingStore()
  const [name, setName] = useState('')
  const [govType, setGovType] = useState<'MULTISIG' | 'TOKEN'>('MULTISIG')
  // multisig
  const [ownersText, setOwnersText] = useState('')
  const [threshold, setThreshold] = useState(1)
  // token
  const [tokenName, setTokenName] = useState('')
  const [tokenSymbol, setTokenSymbol] = useState('GOV')
  const [initialSupply, setInitialSupply] = useState(1_000_000)
  const [quorumPercent, setQuorumPercent] = useState(4)
  const [votingPeriodBlocks, setVotingPeriodBlocks] = useState(50)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nameState, setNameState] = useState<'idle' | 'checking' | 'free' | 'taken'>('idle')

  // Debounced handle-availability check (names are reserved, case-insensitive).
  useEffect(() => {
    const handle = name.trim()
    if (!handle) {
      setNameState('idle')
      return
    }
    setNameState('checking')
    const id = setTimeout(async () => {
      const free = await isNameAvailable(handle)
      setNameState(free ? 'free' : 'taken')
    }, 350)
    return () => clearTimeout(id)
  }, [name])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const owners = ownersText
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => ethers.isAddress(s))
      await createDao({
        name: name.trim() || 'Untitled DAO',
        govType,
        owners: owners.length ? owners : undefined,
        threshold,
        tokenName,
        tokenSymbol,
        initialSupply,
        quorumPercent,
        votingPeriodBlocks,
        timelockSeconds: 0,
      })
      reset()
      onClose()
    } catch (err: any) {
      setError(err.reason || err.shortMessage || err.message || 'Failed to create DAO')
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setName('')
    setOwnersText('')
    setThreshold(1)
  }

  return (
    <Modal open={open} onClose={onClose} title="Set up a DAO">
      <div className="space-y-4">
        {!walletConnected && <Alert kind="info">Connect a wallet to create a DAO.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}

        <label className="block space-y-1">
          <span className="flex items-center justify-between text-xs">
            <span className="text-muted">DAO name (unique handle)</span>
            {nameState === 'checking' && <span className="text-muted">checking…</span>}
            {nameState === 'free' && <span className="text-green-600 dark:text-green-400">available ✓</span>}
            {nameState === 'taken' && <span className="text-red-600 dark:text-red-400">already taken</span>}
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Collective" className="input-field" />
        </label>

        <div className="space-y-1">
          <span className="text-xs text-muted">Governance</span>
          <div className="grid grid-cols-2 gap-2">
            <GovCard active={govType === 'MULTISIG'} onClick={() => setGovType('MULTISIG')} title="Multisig" desc="A Safe-style M-of-N wallet owns the DAO and finalizes polls." />
            <GovCard active={govType === 'TOKEN'} onClick={() => setGovType('TOKEN')} title="Token-gated" desc="ERC20 holders vote by weight; a timelock treasury executes." />
          </div>
        </div>

        {govType === 'MULTISIG' ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
            <label className="block space-y-1">
              <span className="text-xs text-muted">Owners — one address per line (defaults to you)</span>
              <textarea value={ownersText} onChange={(e) => setOwnersText(e.target.value)} rows={2} placeholder="0xabc…&#10;0xdef…" className="input-field font-mono text-xs" />
            </label>
            <label className="block space-y-1 sm:w-1/2">
              <span className="text-xs text-muted">Required confirmations</span>
              <input type="number" min={1} value={threshold} onChange={(e) => setThreshold(Math.max(1, Number(e.target.value)))} className="input-field" />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-2 p-3 sm:grid-cols-3">
            <Field label="Token name"><input value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder={`${(name || 'DAO').trim()} Token`} className="input-field" /></Field>
            <Field label="Symbol"><input value={tokenSymbol} onChange={(e) => setTokenSymbol(e.target.value.toUpperCase().slice(0, 6))} className="input-field" /></Field>
            <Field label="Initial supply"><input type="number" min={1} value={initialSupply} onChange={(e) => setInitialSupply(Math.max(1, Number(e.target.value)))} className="input-field" /></Field>
            <Field label="Quorum %"><input type="number" min={1} max={100} value={quorumPercent} onChange={(e) => setQuorumPercent(Math.min(100, Math.max(1, Number(e.target.value))))} className="input-field" /></Field>
            <Field label="Voting period (blocks)"><input type="number" min={1} value={votingPeriodBlocks} onChange={(e) => setVotingPeriodBlocks(Math.max(1, Number(e.target.value)))} className="input-field" /></Field>
          </div>
        )}

        <p className="text-xs text-muted">
          {govType === 'TOKEN'
            ? 'Deploys an ERC20 token, a timelock treasury, and a Governor (several transactions).'
            : 'Deploys a multisig wallet that owns and governs the DAO.'}
        </p>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={submit} disabled={!walletConnected || busy || nameState === 'taken'} className="btn-primary">
            {busy ? (<><Spinner /> Deploying…</>) : 'Create DAO'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="space-y-1">
      <span className="text-xs text-muted">{label}</span>
      {children}
    </label>
  )
}

function GovCard({ active, onClick, title, desc }: { active: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-xl border p-3 text-left transition-colors ${active ? 'border-primary/50 bg-primary/5' : 'border-border bg-surface hover:bg-surface-2'}`}>
      <div className="flex items-center gap-2">
        <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${active ? 'border-primary' : 'border-muted'}`}>
          {active && <span className="h-2 w-2 rounded-full bg-primary" />}
        </span>
        <span className="text-sm font-medium text-foreground">{title}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{desc}</p>
    </button>
  )
}
