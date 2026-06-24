// Injected EIP-1193 provider (MetaMask et al.)
interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] | object }) => Promise<any>
  on?: (event: string, handler: (...args: any[]) => void) => void
  removeListener?: (event: string, handler: (...args: any[]) => void) => void
}

interface Window {
  ethereum?: EthereumProvider
}
