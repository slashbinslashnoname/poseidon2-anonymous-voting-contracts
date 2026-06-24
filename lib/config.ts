/**
 * On-chain configuration, read from public env vars.
 * Copy .env.example to .env.local and fill in your deployed addresses.
 */

export type GovernanceType = 'MULTISIG' | 'VOTING' | 'TOKEN'
export type PollStatus = 'registration' | 'voting' | 'results' | 'governance'

export const config = {
  votingAddress: process.env.NEXT_PUBLIC_VOTING_ADDRESS || '',
  governanceAddress: process.env.NEXT_PUBLIC_GOVERNANCE_ADDRESS || '',
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || '',
  chainId: BigInt(process.env.NEXT_PUBLIC_CHAIN_ID || '11155111'),
  governanceType: (process.env.NEXT_PUBLIC_GOVERNANCE_TYPE as GovernanceType) || 'MULTISIG',
  /** On-chain DAO registry — makes every DAO globally browsable. */
  daoRegistry: process.env.NEXT_PUBLIC_DAO_REGISTRY || '',
  /** Pinata JWT for pinning proposal markdown to IPFS (optional). */
  pinataJwt: process.env.NEXT_PUBLIC_PINATA_JWT || '',
  /** IPFS gateway used to read proposal markdown. */
  ipfsGateway: process.env.NEXT_PUBLIC_IPFS_GATEWAY || 'https://ipfs.io/ipfs/',
  /** Platform governance token gating poll creation (ERC20). Empty = ungated. */
  platformToken: process.env.NEXT_PUBLIC_PLATFORM_TOKEN || '',
  /** Minimum whole tokens required to create a poll. */
  createPollTokenThreshold: Number(process.env.NEXT_PUBLIC_CREATE_POLL_MIN_TOKENS || '1'),
}

/** True when contract addresses are configured and on-chain calls can be made. */
export function isConfigured(): boolean {
  return Boolean(config.votingAddress && config.governanceAddress)
}

/** Map the contract's `pollStatus()` string to the UI status union. */
export function mapPollStatus(onChainStatus: string): PollStatus {
  switch (onChainStatus) {
    case 'Registration Open':
      return 'registration'
    case 'Voting Open':
      return 'voting'
    case 'Awaiting Results':
    case 'Completed':
    default:
      return 'results'
  }
}
