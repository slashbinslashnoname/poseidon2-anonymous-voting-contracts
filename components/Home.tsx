import WalletConnect from './WalletConnect'

const FEATURES = [
  {
    icon: '🕶️',
    title: 'Private ballots',
    desc: 'Register with a Poseidon commitment and vote without revealing your identity.',
  },
  {
    icon: '🏛️',
    title: 'Real governance',
    desc: 'Choose multisig or a token-weighted DAO with a treasury that executes proposals.',
  },
  {
    icon: '🔒',
    title: 'Tamper-resistant',
    desc: 'Only governance can finalize results — admins can never change an outcome.',
  },
]

export default function Home() {
  return (
    <div className="relative overflow-hidden">
      {/* Ambient glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[-10rem] h-[28rem] w-[48rem] -translate-x-1/2 rounded-full opacity-30 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, rgb(var(--primary)), transparent)' }}
      />

      <div className="relative mx-auto max-w-3xl px-4 py-20 text-center sm:py-28">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-3xl text-primary-fg shadow-lg">
          ▣
        </div>
        <span className="badge bg-primary/10 text-primary">Anonymous Voting DAO</span>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          Private voting,{' '}
          <span className="text-primary">real on-chain governance</span>.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-muted">
          Create polls, register anonymously, and let a multisig or a token-weighted DAO finalize
          the result and run the treasury — all on-chain.
        </p>

        <div className="mt-8 flex flex-col items-center gap-3">
          <div className="w-full max-w-xs">
            <WalletConnect />
          </div>
          <p className="text-xs text-muted">Connect a wallet to enter — Rabby &amp; MetaMask supported.</p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-4 text-left sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-xl">
                {f.icon}
              </div>
              <h3 className="font-semibold text-foreground">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
