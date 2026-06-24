import { useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { useVotingStore } from '@/lib/store'
import { config } from '@/lib/config'
import { Address, Alert, Badge, SectionHeader, Spinner, StatTile } from './ui'
import ProposalConsole from './ProposalConsole'
import MultisigConsole from './MultisigConsole'

const TOKEN_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function getVotes(address) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function delegates(address) view returns (address)',
  'function delegate(address)',
  'function symbol() view returns (string)',
]

export default function Governance() {
  const { activeDao } = useVotingStore()
  if (!activeDao) return null
  return activeDao.govType === 'TOKEN' ? <TokenGovernance /> : <MultisigConsole />
}

function TokenGovernance() {
  const { activeDao, walletAddress, signer } = useVotingStore()
  const tokenAddress = activeDao?.token
  const [info, setInfo] = useState<{ symbol: string; balance: number; votes: number; supply: number; delegatee: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!tokenAddress || !walletAddress) return
    try {
      const provider = new ethers.JsonRpcProvider(config.rpcUrl)
      const t = new ethers.Contract(tokenAddress, TOKEN_ABI, provider)
      const [symbol, balance, votes, supply, delegatee] = await Promise.all([
        t.symbol(), t.balanceOf(walletAddress), t.getVotes(walletAddress), t.totalSupply(), t.delegates(walletAddress),
      ])
      setInfo({ symbol, balance: Number(balance / 10n ** 18n), votes: Number(votes / 10n ** 18n), supply: Number(supply / 10n ** 18n), delegatee })
    } catch {
      setInfo(null)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenAddress, walletAddress])

  const activate = async () => {
    if (!signer || !tokenAddress || !walletAddress) return
    setBusy(true)
    try {
      const t = new ethers.Contract(tokenAddress, TOKEN_ABI, signer)
      await (await t.delegate(walletAddress)).wait()
      await load()
    } finally {
      setBusy(false)
    }
  }

  const delegated = info && info.delegatee !== ethers.ZeroAddress

  return (
    <div className="space-y-5">
      <div className="card space-y-5">
        <SectionHeader title="Token-weighted governance" subtitle="Vote weight from your token balance; proposals execute via the timelock treasury." right={<Badge tone="primary">Token DAO</Badge>} />
        {!info ? (
          <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading token…</div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <StatTile label={`Balance (${info.symbol})`} value={info.balance.toLocaleString()} />
              <StatTile label="Voting power" value={info.votes.toLocaleString()} hint={info.supply ? `${((info.votes / info.supply) * 100).toFixed(1)}% of supply` : ''} />
            </div>
            {!delegated && <Alert kind="info">Your tokens aren&apos;t delegated yet — activate voting power below.</Alert>}
            {info.balance > 0 && !delegated && (
              <button className="btn-primary w-full" onClick={activate} disabled={busy}>{busy ? <Spinner /> : null} Activate voting power (self-delegate)</button>
            )}
          </>
        )}
        <div className="space-y-2 rounded-xl border border-border bg-surface-2 p-4 text-sm">
          <Row label="Token" value={tokenAddress} />
          <Row label="Governor" value={activeDao?.governance} />
          <Row label="Treasury (timelock)" value={activeDao?.executor} />
        </div>
      </div>

      <ProposalConsole />
    </div>
  )
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      {value && <Address value={value} />}
    </div>
  )
}
