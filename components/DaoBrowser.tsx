import { useEffect } from 'react'
import { useVotingStore } from '@/lib/store'
import { Address, Badge, SectionHeader, Spinner } from './ui'

export default function DaoBrowser({ onCreate }: { onCreate: () => void }) {
  const { daos, loadingDaos, selectDao, refreshDaos, walletAddress } = useVotingStore()

  useEffect(() => {
    void refreshDaos()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Explore DAOs</h2>
          <p className="text-sm text-muted">Every DAO ever created, on-chain. Open one to vote on its polls.</p>
        </div>
        <button className="btn-primary" onClick={onCreate}>+ Create DAO</button>
      </div>

      {loadingDaos && daos.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading DAOs…</div>
      ) : daos.length === 0 ? (
        <div className="card text-center">
          <SectionHeader title="No DAOs yet" subtitle="Be the first — set up a multisig or token DAO." />
          <button className="btn-primary" onClick={onCreate}>Create the first DAO</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {daos.map((d) => {
            const mine = walletAddress && d.creator === walletAddress.toLowerCase()
            return (
              <button
                key={d.id}
                onClick={() => selectDao(d)}
                className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 text-left shadow-sm transition-colors hover:bg-surface-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={d.govType === 'TOKEN' ? 'primary' : 'neutral'}>
                    {d.govType === 'TOKEN' ? 'Token DAO' : 'Multisig'}
                  </Badge>
                  {mine && <Badge tone="success">Yours</Badge>}
                </div>
                <h3 className="line-clamp-2 text-lg font-semibold text-foreground">{d.name}</h3>
                <div className="mt-auto space-y-1 text-xs text-muted">
                  <div className="flex items-center justify-between">
                    <span>Governance</span>
                    <Address value={d.governance} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Creator</span>
                    <Address value={d.creator} />
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
