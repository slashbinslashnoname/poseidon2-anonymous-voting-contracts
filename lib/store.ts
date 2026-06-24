import { create } from 'zustand'
import { ethers } from 'ethers'
import { VotingClient } from './contracts'
import { config, mapPollStatus, type PollStatus } from './config'
import {
  type Dao,
  loadDaos,
  loadDaoPollRefs,
  createMultisigDao,
  createTokenDao,
  createPollInDao,
} from './dao'
import { fetchProposal } from './ipfs'

/** localStorage key for the commitment a wallet used on a given poll. */
function commitmentKey(poll: string, wallet: string): string {
  return `vote_commitment_${poll.toLowerCase()}_${wallet.toLowerCase()}`
}
function votedKey(poll: string, commitment: string): string {
  return `vote_cast_${poll.toLowerCase()}_${commitment}`
}

export interface PollSummary {
  address: string
  title: string
  status: string // raw on-chain status string
  votes: number
  registered: number
  cid: string
}

export interface VotingState {
  // Wallet
  walletConnected: boolean
  walletAddress: string | null
  signer: ethers.Signer | null

  // DAOs (from the on-chain registry)
  daos: Dao[]
  activeDao: Dao | null
  daoPolls: PollSummary[]
  loadingDaos: boolean
  loadingPolls: boolean

  // Active poll (selected for register/vote/results)
  client: VotingClient | null
  activePollAddress: string | null
  pollTitle: string
  pollStatus: PollStatus
  registrationDeadline: number
  votingDeadline: number
  yesVotes: number
  noVotes: number
  totalVotes: number
  resultsFinalized: boolean
  ownerAddress: string | null
  paused: boolean
  totalRegistered: number
  participationRate: number
  isRegistered: boolean
  hasVoted: boolean
  userCommitment: string | null
  proposalCid: string
  proposalMarkdown: string
  loadingProposal: boolean

  // Derived
  isDaoCreator: () => boolean

  // Lifecycle
  init: () => void
  connectClient: (signer: ethers.Signer, address: string) => Promise<void>
  autoReconnect: () => Promise<void>
  disconnect: () => void

  // DAOs
  refreshDaos: () => Promise<void>
  selectDao: (dao: Dao | null) => Promise<void>
  refreshDaoPolls: () => Promise<void>
  createDao: (params: CreateDaoParams) => Promise<Dao>

  // Polls
  createPoll: (params: { title: string; registrationDuration: number; votingDuration: number; markdown?: string }) => Promise<void>
  selectPoll: (address: string) => Promise<void>
  closePoll: () => void
  refreshPoll: () => Promise<void>
  refreshResults: () => Promise<void>
  refreshUser: () => Promise<void>
  submitRegistration: (commitment: string) => Promise<string | undefined>
  submitVote: (voteHash: string, commitment: string) => Promise<string | undefined>

  // Local dev (anvil)
  devAdvanceTime: (seconds: number) => Promise<void>
  devMineBlocks: (count: number) => Promise<void>
}

export interface CreateDaoParams {
  name: string
  govType: 'MULTISIG' | 'TOKEN'
  // multisig
  owners?: string[]
  threshold?: number
  // token
  tokenName?: string
  tokenSymbol?: string
  initialSupply?: number
  quorumPercent?: number
  votingPeriodBlocks?: number
  timelockSeconds?: number
}

function buildPollClient(address: string, dao: Dao | null, signer: ethers.Signer | null): VotingClient {
  return new VotingClient({
    votingAddress: address,
    governanceAddress: dao?.governance ?? ethers.ZeroAddress,
    governanceType: dao?.govType ?? 'MULTISIG',
    rpcUrl: config.rpcUrl,
    signer: signer ?? undefined,
  })
}

const POLL_RESET = {
  client: null,
  activePollAddress: null,
  pollTitle: 'Loading…',
  pollStatus: 'registration' as PollStatus,
  registrationDeadline: 0,
  votingDeadline: 0,
  yesVotes: 0,
  noVotes: 0,
  totalVotes: 0,
  resultsFinalized: false,
  ownerAddress: null,
  paused: false,
  totalRegistered: 0,
  participationRate: 0,
  isRegistered: false,
  hasVoted: false,
  userCommitment: null,
  proposalCid: '',
  proposalMarkdown: '',
  loadingProposal: false,
}

export const useVotingStore = create<VotingState>((set, get) => ({
  walletConnected: false,
  walletAddress: null,
  signer: null,

  daos: [],
  activeDao: null,
  daoPolls: [],
  loadingDaos: false,
  loadingPolls: false,

  ...POLL_RESET,

  isDaoCreator: () => {
    const { activeDao, walletAddress } = get()
    return Boolean(activeDao && walletAddress && activeDao.creator === walletAddress.toLowerCase())
  },

  init: () => {
    void get().refreshDaos()
    void get().autoReconnect()
  },

  connectClient: async (signer, address) => {
    set({ signer, walletConnected: true, walletAddress: address })
    await get().refreshDaos()
    // Re-resolve registration on the active poll for the new account.
    if (get().activePollAddress) await get().refreshUser()
  },

  autoReconnect: async () => {
    if (typeof window === 'undefined' || !window.ethereum) return
    if (window.localStorage.getItem('wallet_connected') !== '1') return
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      const accounts: string[] = await provider.send('eth_accounts', [])
      if (!accounts || accounts.length === 0) return
      const signer = await provider.getSigner()
      await get().connectClient(signer, await signer.getAddress())
    } catch {
      /* stay disconnected */
    }
  },

  disconnect: () => {
    if (typeof window !== 'undefined') window.localStorage.removeItem('wallet_connected')
    set({ signer: null, walletConnected: false, walletAddress: null, isRegistered: false, hasVoted: false, userCommitment: null })
  },

  // ── DAOs ───────────────────────────────────────────────────────────────
  refreshDaos: async () => {
    set({ loadingDaos: true })
    try {
      const daos = await loadDaos()
      set({ daos })
      // keep activeDao reference fresh
      const active = get().activeDao
      if (active) {
        const updated = daos.find((d) => d.id === active.id)
        if (updated) set({ activeDao: updated })
      }
    } catch {
      /* registry unreachable */
    } finally {
      set({ loadingDaos: false })
    }
  },

  selectDao: async (dao) => {
    set({ activeDao: dao, daoPolls: [], ...POLL_RESET })
    if (dao) await get().refreshDaoPolls()
  },

  refreshDaoPolls: async () => {
    const dao = get().activeDao
    if (!dao) return
    set({ loadingPolls: true })
    try {
      const refs = await loadDaoPollRefs(dao.id)
      const summaries = await Promise.all(
        refs.map(async ({ address, cid }) => {
          try {
            const c = buildPollClient(address, dao, null)
            const [info, total, admin] = await Promise.all([
              c.getPollInfo(),
              c.getTotalVotes(),
              c.getAdminInfo(),
            ])
            return { address, cid, title: info.title, status: info.status, votes: total, registered: admin.totalRegistered }
          } catch {
            return { address, cid, title: 'Unavailable', status: '', votes: 0, registered: 0 }
          }
        })
      )
      set({ daoPolls: summaries })
    } catch {
      set({ daoPolls: [] })
    } finally {
      set({ loadingPolls: false })
    }
  },

  createDao: async (params) => {
    const { signer, walletAddress } = get()
    if (!signer || !walletAddress) throw new Error('Connect a wallet first')

    let newId: number
    if (params.govType === 'MULTISIG') {
      const owners = params.owners && params.owners.length ? params.owners : [walletAddress]
      newId = await createMultisigDao(signer, {
        name: params.name,
        owners,
        threshold: params.threshold ?? 1,
      })
    } else {
      newId = await createTokenDao(signer, walletAddress, {
        name: params.name,
        tokenName: params.tokenName ?? '',
        tokenSymbol: params.tokenSymbol ?? 'GOV',
        initialSupply: params.initialSupply ?? 1_000_000,
        quorumPercent: params.quorumPercent ?? 4,
        votingPeriodBlocks: params.votingPeriodBlocks ?? 50,
        timelockDelaySeconds: params.timelockSeconds ?? 0,
      })
    }
    await get().refreshDaos()
    const dao = get().daos.find((d) => d.id === newId) ?? null
    await get().selectDao(dao)
    if (!dao) throw new Error('DAO created but not found in registry')
    return dao
  },

  // ── Polls ──────────────────────────────────────────────────────────────
  createPoll: async ({ title, registrationDuration, votingDuration, markdown }) => {
    const { signer, walletAddress, activeDao } = get()
    if (!signer || !walletAddress) throw new Error('Connect a wallet first')
    if (!activeDao) throw new Error('Select a DAO first')
    await createPollInDao(signer, activeDao, walletAddress, {
      title,
      registrationDuration,
      votingDuration,
      markdown,
    })
    await get().refreshDaoPolls()
  },

  selectPoll: async (address) => {
    const { activeDao, signer, daoPolls } = get()
    const cid = daoPolls.find((p) => p.address === address)?.cid ?? ''
    set({ ...POLL_RESET, activePollAddress: address, proposalCid: cid, client: buildPollClient(address, activeDao, signer) })
    // Fetch the proposal markdown in the background.
    if (cid) {
      set({ loadingProposal: true })
      fetchProposal(cid)
        .then((md) => set({ proposalMarkdown: md }))
        .catch(() => {})
        .finally(() => set({ loadingProposal: false }))
    }
    await Promise.all([get().refreshPoll(), get().refreshResults(), get().refreshUser()])
  },

  closePoll: () => set({ ...POLL_RESET }),

  refreshPoll: async () => {
    const { client } = get()
    if (!client) return
    try {
      const [info, admin] = await Promise.all([client.getPollInfo(), client.getAdminInfo()])
      set({
        pollTitle: info.title,
        pollStatus: mapPollStatus(info.status),
        registrationDeadline: info.registrationDeadline,
        votingDeadline: info.votingDeadline,
        ownerAddress: admin.owner,
        paused: admin.paused,
        totalRegistered: admin.totalRegistered,
        participationRate: admin.participationRate,
      })
    } catch {
      /* unreachable */
    }
  },

  refreshResults: async () => {
    const { client } = get()
    if (!client) return
    try {
      const [results, total] = await Promise.all([client.getResults(), client.getTotalVotes()])
      set({ yesVotes: results.yesCount, noVotes: results.noCount, totalVotes: total, resultsFinalized: results.finalized })
    } catch {
      /* unreachable */
    }
  },

  refreshUser: async () => {
    const { client, activePollAddress, walletAddress } = get()
    if (!client || !activePollAddress || !walletAddress || typeof window === 'undefined') return
    const commitment = window.localStorage.getItem(commitmentKey(activePollAddress, walletAddress))
    if (!commitment) {
      set({ isRegistered: false, hasVoted: false, userCommitment: null })
      return
    }
    try {
      const registered = await client.isVoterRegistered(commitment)
      const voted = Boolean(window.localStorage.getItem(votedKey(activePollAddress, commitment)))
      set({ isRegistered: registered, hasVoted: voted, userCommitment: commitment })
    } catch {
      set({ userCommitment: commitment })
    }
  },

  submitRegistration: async (commitment) => {
    const { client, activePollAddress, walletAddress } = get()
    if (!client) throw new Error('Wallet not connected')
    const hash = await client.registerVoter(commitment)
    if (activePollAddress && walletAddress && typeof window !== 'undefined') {
      window.localStorage.setItem(commitmentKey(activePollAddress, walletAddress), commitment)
    }
    set({ isRegistered: true, userCommitment: commitment })
    await get().refreshPoll()
    return hash
  },

  submitVote: async (voteHash, commitment) => {
    const { client, activePollAddress } = get()
    if (!client) throw new Error('Wallet not connected')
    const hash = await client.castVote(voteHash, commitment)
    if (activePollAddress && typeof window !== 'undefined') {
      window.localStorage.setItem(votedKey(activePollAddress, commitment), '1')
    }
    set({ hasVoted: true })
    await get().refreshResults()
    return hash
  },

  devAdvanceTime: async (seconds) => {
    const provider = new ethers.JsonRpcProvider(config.rpcUrl)
    await provider.send('evm_increaseTime', [seconds])
    await provider.send('evm_mine', [])
    await Promise.all([get().refreshPoll(), get().refreshResults(), get().refreshDaoPolls()])
  },

  devMineBlocks: async (count) => {
    const provider = new ethers.JsonRpcProvider(config.rpcUrl)
    await provider.send('anvil_mine', ['0x' + Math.max(1, count).toString(16)])
  },
}))
