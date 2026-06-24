import { useEffect, useState } from 'react'
import { useVotingStore } from '@/lib/store'
import WalletConnect from './WalletConnect'
import ThemeToggle from './ThemeToggle'
import Home from './Home'
import DaoBrowser from './DaoBrowser'
import DaoView from './DaoView'
import PollPanel from './PollPanel'
import CreateDaoModal from './CreateDaoModal'
import CreatePollModal from './CreatePollModal'
import { Drawer } from './ui'

export default function AppLayout() {
  const { init, walletConnected, activeDao, activePollAddress, selectPoll, closePoll } = useVotingStore()
  const [mounted, setMounted] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [daoModal, setDaoModal] = useState(false)
  const [pollModal, setPollModal] = useState(false)

  useEffect(() => {
    init()
    setMounted(true)
  }, [init])

  const openPoll = async (addr: string) => {
    await selectPoll(addr)
    setDrawerOpen(true)
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-lg text-primary-fg">▣</div>
            <div className="leading-tight">
              <div className="font-semibold">Anonymous Voting DAO</div>
              <div className="text-xs text-muted">Private, on-chain governance</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <WalletConnect />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {!mounted ? (
          <div className="py-24 text-center text-muted">Loading…</div>
        ) : !walletConnected ? (
          <Home />
        ) : activeDao ? (
          <DaoView onSelectPoll={openPoll} onCreatePoll={() => setPollModal(true)} />
        ) : (
          <DaoBrowser onCreate={() => setDaoModal(true)} />
        )}
      </main>

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false)
          closePoll()
        }}
      >
        <PollPanel />
      </Drawer>

      <CreateDaoModal open={daoModal} onClose={() => setDaoModal(false)} />
      <CreatePollModal open={pollModal} onClose={() => setPollModal(false)} />

      <footer className="mx-auto max-w-7xl px-4 py-10 text-center text-xs text-muted sm:px-6">
        Secure · Anonymous · Transparent — Poseidon commitments &amp; on-chain governance
      </footer>

      {activeDao && activePollAddress && !drawerOpen && (
        <button onClick={() => setDrawerOpen(true)} className="btn-primary fixed bottom-6 right-6 z-20 shadow-lg">
          Reopen poll
        </button>
      )}
    </div>
  )
}
