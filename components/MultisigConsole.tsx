import { useCallback, useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { useVotingStore } from '@/lib/store'
import {
  type MultisigTx,
  getWalletInfo,
  loadTransactions,
  submitFinalize,
  submitCustom,
  confirmTx,
  executeTx,
} from '@/lib/multisig'
import { Address, Alert, Badge, Dot, SectionHeader, Spinner } from './ui'

export default function MultisigConsole() {
  const { activeDao, activePollAddress, totalVotes, signer, walletAddress } = useVotingStore()
  const wallet = activeDao?.governance
  const [info, setInfo] = useState<{ owners: string[]; threshold: number; isOwner: boolean } | null>(null)
  const [txs, setTxs] = useState<MultisigTx[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)

  const refresh = useCallback(async () => {
    if (!wallet) return
    const [i, t] = await Promise.all([
      getWalletInfo(wallet, walletAddress ?? undefined),
      loadTransactions(wallet, walletAddress ?? undefined),
    ])
    setInfo(i)
    setTxs(t)
  }, [wallet, walletAddress])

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

  if (!wallet || !info) {
    return (
      <div className="card">
        <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading multisig…</div>
      </div>
    )
  }

  return (
    <div className="card space-y-4">
      <SectionHeader
        title="Multisig governance"
        subtitle={`${info.threshold}-of-${info.owners.length} owners confirm to execute.`}
        right={info.isOwner ? <button className="btn-secondary" onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Close' : '+ New transaction'}</button> : <Badge tone="neutral">View only</Badge>}
      />

      {error && <Alert kind="error">{error}</Alert>}

      {showCreate && info.isOwner && signer && (
        <CreateTx
          totalVotes={totalVotes}
          pollAddress={activePollAddress}
          busy={busy === 'create'}
          onFinalize={(yes, no) => run('create', async () => { await submitFinalize(signer, wallet, activePollAddress!, yes, no); setShowCreate(false) })}
          onCustom={(to, valueWei, data) => run('create', async () => { await submitCustom(signer, wallet, to, valueWei, data); setShowCreate(false) })}
        />
      )}

      {/* Owners */}
      <div className="space-y-1.5">
        <div className="label">Owners</div>
        {info.owners.map((o) => (
          <div key={o} className="flex items-center justify-between rounded-lg border border-border px-3 py-1.5 text-sm">
            <Address value={o} />
            {walletAddress && o === walletAddress.toLowerCase() && <Badge tone="primary">You</Badge>}
          </div>
        ))}
      </div>

      {/* Transactions */}
      <div className="space-y-3">
        <div className="label">Transactions</div>
        {txs.length === 0 ? (
          <p className="text-sm text-muted">No transactions yet.</p>
        ) : (
          txs.map((t) => {
            const ready = t.confirmations >= info.threshold
            const tone = t.executed ? 'success' : ready ? 'primary' : 'warning'
            return (
              <div key={t.id} className="rounded-xl border border-border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={tone}><Dot tone={tone} />{t.executed ? 'Executed' : ready ? 'Ready' : 'Pending'}</Badge>
                    {t.kind === 'finalize' && <Badge tone="neutral">Finalize poll</Badge>}
                  </div>
                  <span className="text-xs text-muted">{t.confirmations}/{info.threshold}</span>
                </div>
                <div className="mt-2 flex items-center gap-2 text-xs text-muted">
                  <span>To</span><Address value={t.to} />
                  {t.value !== '0' && <span>· {ethers.formatEther(t.value)} ETH</span>}
                </div>
                {!t.executed && info.isOwner && (
                  <div className="mt-3 flex gap-2">
                    {!t.confirmedByMe && (
                      <button className="btn-secondary" disabled={busy !== null} onClick={() => run('c' + t.id, () => confirmTx(signer!, wallet, t.id))}>
                        {busy === 'c' + t.id ? <Spinner /> : null} Confirm
                      </button>
                    )}
                    {t.confirmedByMe && <Badge tone="success">You confirmed</Badge>}
                    <button className="btn-primary" disabled={busy !== null || !ready} onClick={() => run('e' + t.id, () => executeTx(signer!, wallet, t.id))}>
                      {busy === 'e' + t.id ? <Spinner /> : null} Execute
                    </button>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function CreateTx({
  totalVotes,
  pollAddress,
  busy,
  onFinalize,
  onCustom,
}: {
  totalVotes: number
  pollAddress: string | null
  busy: boolean
  onFinalize: (yes: number, no: number) => void
  onCustom: (to: string, valueWei: string, data: string) => void
}) {
  const [kind, setKind] = useState<'finalize' | 'custom'>('finalize')
  const [yes, setYes] = useState(totalVotes)
  const [no, setNo] = useState(0)
  const [to, setTo] = useState('')
  const [valueEth, setValueEth] = useState('0')
  const [data, setData] = useState('0x')

  const finalizeValid = pollAddress != null && yes + no === totalVotes && totalVotes > 0
  const customValid = ethers.isAddress(to)

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-4">
      <div className="grid grid-cols-2 gap-2">
        <button className={`rounded-lg border p-2 text-sm ${kind === 'finalize' ? 'border-primary/50 bg-primary/5 text-foreground' : 'border-border text-muted'}`} onClick={() => setKind('finalize')}>Finalize poll</button>
        <button className={`rounded-lg border p-2 text-sm ${kind === 'custom' ? 'border-primary/50 bg-primary/5 text-foreground' : 'border-border text-muted'}`} onClick={() => setKind('custom')}>Custom transaction</button>
      </div>

      {kind === 'finalize' ? (
        <>
          {!pollAddress && <Alert kind="info">Open a poll first to finalize it.</Alert>}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span className="text-xs text-muted">Yes</span><input type="number" min={0} value={yes} onChange={(e) => setYes(Math.max(0, Number(e.target.value)))} className="input-field" /></label>
            <label className="space-y-1"><span className="text-xs text-muted">No</span><input type="number" min={0} value={no} onChange={(e) => setNo(Math.max(0, Number(e.target.value)))} className="input-field" /></label>
          </div>
          {pollAddress && !finalizeValid && <p className="text-xs text-amber-600 dark:text-amber-400">Yes + No must equal the {totalVotes} on-chain votes.</p>}
          <button className="btn-primary w-full" disabled={busy || !finalizeValid} onClick={() => onFinalize(yes, no)}>{busy ? <Spinner /> : null} Submit</button>
        </>
      ) : (
        <>
          <label className="block space-y-1"><span className="text-xs text-muted">To</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" className="input-field" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span className="text-xs text-muted">Value (ETH)</span><input value={valueEth} onChange={(e) => setValueEth(e.target.value)} className="input-field" /></label>
            <label className="space-y-1"><span className="text-xs text-muted">Calldata</span><input value={data} onChange={(e) => setData(e.target.value)} className="input-field font-mono" placeholder="0x" /></label>
          </div>
          <button className="btn-primary w-full" disabled={busy || !customValid} onClick={() => { let wei = '0'; try { wei = ethers.parseEther(valueEth || '0').toString() } catch {}; onCustom(to, wei, data) }}>{busy ? <Spinner /> : null} Submit</button>
        </>
      )}
    </div>
  )
}
