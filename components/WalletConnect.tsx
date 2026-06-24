import { useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { useVotingStore } from '@/lib/store'
import { config } from '@/lib/config'

/** Human-friendly name for the configured chain (used in errors and add-network). */
function networkName(chainId: bigint): string {
  switch (chainId) {
    case 1n:
      return 'Ethereum Mainnet'
    case 11155111n:
      return 'Sepolia testnet'
    case 31337n:
      return 'Anvil (localhost)'
    default:
      return `chain ${chainId}`
  }
}

/**
 * Ensure MetaMask is on the configured chain. Attempts to switch, and for an
 * unknown chain (e.g. local Anvil) falls back to adding it from the RPC config.
 */
async function ensureChain(): Promise<void> {
  const eth = window.ethereum
  if (!eth) throw new Error('No wallet provider found')
  const target = config.chainId
  const hexChainId = '0x' + target.toString(16)
  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: hexChainId }],
    })
  } catch (err: any) {
    // 4902 = chain not added to the wallet yet. Add it using the RPC config.
    if (err.code === 4902 && config.rpcUrl) {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: hexChainId,
            chainName: networkName(target),
            rpcUrls: [config.rpcUrl],
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          },
        ],
      })
    } else {
      throw err
    }
  }
}

export default function WalletConnect() {
  const { walletConnected, walletAddress, connectClient, disconnect } = useVotingStore()
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const connectWallet = async () => {
    setConnecting(true)
    setError(null)

    try {
      // Check if MetaMask is installed
      if (!window.ethereum) {
        throw new Error('MetaMask not installed. Please install MetaMask to continue.')
      }

      // Request account access
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts',
      })

      if (accounts.length === 0) {
        throw new Error('No accounts found')
      }

      // Make sure the wallet is on the configured network (switch/add if needed)
      await ensureChain()

      const provider = new ethers.BrowserProvider(window.ethereum)
      const signer = await provider.getSigner()
      const address = await signer.getAddress()

      // Verify we ended up on the configured chain
      const network = await provider.getNetwork()
      if (network.chainId !== config.chainId) {
        throw new Error(`Please switch to ${networkName(config.chainId)} in MetaMask`)
      }

      // Remember the session so we silently reconnect after a reload (CTRL+R).
      window.localStorage.setItem('wallet_connected', '1')

      // Instantiate the on-chain client and load poll state from the contracts.
      await connectClient(signer, address)
    } catch (err: any) {
      const message = err.message || 'Failed to connect wallet'
      setError(message)
      console.error('Wallet connection error:', err)
    } finally {
      setConnecting(false)
    }
  }

  const disconnectWallet = () => {
    disconnect()
    setError(null)
  }

  // React to wallet account / network changes from the injected provider.
  useEffect(() => {
    const eth = typeof window !== 'undefined' ? window.ethereum : undefined
    if (!eth?.on) return
    const onAccounts = async (accounts: string[]) => {
      if (!accounts || accounts.length === 0) {
        disconnect()
      } else if (window.localStorage.getItem('wallet_connected') === '1') {
        try {
          const provider = new ethers.BrowserProvider(window.ethereum!)
          const signer = await provider.getSigner()
          await connectClient(signer, await signer.getAddress())
        } catch {
          /* ignore */
        }
      }
    }
    const onChain = () => window.location.reload()
    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)
    return () => {
      eth.removeListener?.('accountsChanged', onAccounts)
      eth.removeListener?.('chainChanged', onChain)
    }
  }, [connectClient, disconnect])

  if (walletConnected && walletAddress) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
          <span className="font-mono text-sm text-foreground">
            {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
          </span>
        </div>
        <button onClick={disconnectWallet} className="btn-ghost">
          Disconnect
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-stretch gap-2">
      <button onClick={connectWallet} disabled={connecting} className="btn-primary">
        {connecting ? 'Connecting…' : 'Connect Wallet'}
      </button>
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
    </div>
  )
}
