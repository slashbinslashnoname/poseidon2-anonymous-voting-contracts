import { ethers } from 'ethers'
import { config } from './config'

/** Minimal OZ Governor ABI for the proposal lifecycle. */
export const GOVERNOR_ABI = [
  'function propose(address[] targets, uint256[] values, bytes[] calldatas, string description) returns (uint256)',
  'function castVote(uint256 proposalId, uint8 support) returns (uint256)',
  'function queue(address[] targets, uint256[] values, bytes[] calldatas, bytes32 descriptionHash) returns (uint256)',
  'function execute(address[] targets, uint256[] values, bytes[] calldatas, bytes32 descriptionHash) payable returns (uint256)',
  'function state(uint256 proposalId) view returns (uint8)',
  'function proposalVotes(uint256 proposalId) view returns (uint256 against, uint256 forVotes, uint256 abstain)',
  'function proposalSnapshot(uint256 proposalId) view returns (uint256)',
  'function proposalDeadline(uint256 proposalId) view returns (uint256)',
  'function hashProposal(address[] targets, uint256[] values, bytes[] calldatas, bytes32 descriptionHash) pure returns (uint256)',
  'function quorum(uint256 timepoint) view returns (uint256)',
  'function hasVoted(uint256 proposalId, address account) view returns (bool)',
  'function clock() view returns (uint48)',
]

export const PROPOSAL_STATES = [
  'Pending',
  'Active',
  'Canceled',
  'Defeated',
  'Succeeded',
  'Queued',
  'Expired',
  'Executed',
] as const

export type ProposalAction = {
  target: string
  value: string // wei as string
  calldata: string
}

export interface StoredProposal {
  id: string // proposalId as decimal string
  description: string
  targets: string[]
  values: string[]
  calldatas: string[]
  descriptionHash: string
  createdAt: number
  kind: 'finalize' | 'custom'
}

function key(governor: string) {
  return `dao_proposals_${governor.toLowerCase()}`
}

export function loadProposals(governor: string): StoredProposal[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(window.localStorage.getItem(key(governor)) || '[]')
  } catch {
    return []
  }
}

export function saveProposal(governor: string, p: StoredProposal) {
  if (typeof window === 'undefined') return
  const all = loadProposals(governor).filter((x) => x.id !== p.id)
  all.unshift(p)
  window.localStorage.setItem(key(governor), JSON.stringify(all))
}

function readProvider() {
  return new ethers.JsonRpcProvider(config.rpcUrl)
}

/** Build the calldata to finalize a poll result via submitResults. */
export function encodeFinalizePoll(yes: number, no: number): string {
  const iface = new ethers.Interface([
    'function submitResults(uint256 yesCount, uint256 noCount, bytes32 merkleRoot, bytes calldata zkProof)',
  ])
  return iface.encodeFunctionData('submitResults', [yes, no, ethers.ZeroHash, '0x'])
}

export async function proposalState(governor: string, id: string): Promise<number> {
  const c = new ethers.Contract(governor, GOVERNOR_ABI, readProvider())
  return Number(await c.state(id))
}

export async function proposalInfo(governor: string, id: string, account?: string) {
  const provider = readProvider()
  const c = new ethers.Contract(governor, GOVERNOR_ABI, provider)
  const [state, votes, deadline, hasVoted] = await Promise.all([
    c.state(id).then(Number),
    c.proposalVotes(id),
    c.proposalDeadline(id).then(Number),
    account ? c.hasVoted(id, account).catch(() => false) : Promise.resolve(false),
  ])
  return {
    state,
    against: Number(votes[0] / 10n ** 18n),
    forVotes: Number(votes[1] / 10n ** 18n),
    abstain: Number(votes[2] / 10n ** 18n),
    deadlineBlock: deadline,
    hasVoted: Boolean(hasVoted),
  }
}

/** Current block number (Governor uses block.number as its clock by default). */
export async function currentBlock(): Promise<number> {
  return await readProvider().getBlockNumber()
}

export async function createProposal(
  signer: ethers.Signer,
  governor: string,
  actions: ProposalAction[],
  description: string,
  kind: 'finalize' | 'custom'
): Promise<StoredProposal> {
  const c = new ethers.Contract(governor, GOVERNOR_ABI, signer)
  const targets = actions.map((a) => a.target)
  const values = actions.map((a) => a.value)
  const calldatas = actions.map((a) => a.calldata)
  const tx = await c.propose(targets, values, calldatas, description)
  await tx.wait()
  const descriptionHash = ethers.id(description)
  const id: bigint = await c.hashProposal(targets, values, calldatas, descriptionHash)
  const proposal: StoredProposal = {
    id: id.toString(),
    description,
    targets,
    values,
    calldatas,
    descriptionHash,
    createdAt: 0,
    kind,
  }
  saveProposal(governor, proposal)
  return proposal
}

export async function castVote(
  signer: ethers.Signer,
  governor: string,
  id: string,
  support: 0 | 1 | 2
) {
  const c = new ethers.Contract(governor, GOVERNOR_ABI, signer)
  await (await c.castVote(id, support)).wait()
}

export async function queueProposal(signer: ethers.Signer, governor: string, p: StoredProposal) {
  const c = new ethers.Contract(governor, GOVERNOR_ABI, signer)
  await (await c.queue(p.targets, p.values, p.calldatas, p.descriptionHash)).wait()
}

export async function executeProposal(signer: ethers.Signer, governor: string, p: StoredProposal) {
  const c = new ethers.Contract(governor, GOVERNOR_ABI, signer)
  await (await c.execute(p.targets, p.values, p.calldatas, p.descriptionHash)).wait()
}
