import { ethers } from 'ethers'
import { config } from './config'
import {
  deployPoll,
  deployTokenDAO,
  transferPollOwnership,
} from './contracts'
import { MultisigWalletArtifact } from './artifacts'
import { uploadProposal } from './ipfs'

export interface DaoPollRef {
  address: string
  cid: string
}

export type DaoGovType = 'MULTISIG' | 'TOKEN'

export interface Dao {
  id: number
  name: string
  govType: DaoGovType
  governance: string // multisig wallet OR token Governor
  executor: string // owns polls & runs actions: multisig wallet OR timelock
  token: string // zero address for multisig
  creator: string
  createdAt: number
}

const REGISTRY_ABI = [
  'function registerDAO(string name, uint8 govType, address governance, address executor, address token) returns (uint256)',
  'function registerPoll(uint256 daoId, address poll, string proposalCid)',
  'function daoCount() view returns (uint256)',
  'function getAllDAOs() view returns (tuple(string name, uint8 govType, address governance, address executor, address token, address creator, uint64 createdAt)[])',
  'function getPolls(uint256 daoId) view returns (address[])',
  'function pollProposalCid(address poll) view returns (string)',
  'function nameAvailable(string name) view returns (bool)',
  'function idByName(string name) view returns (uint256)',
]

/** Check whether a DAO name/handle is still available (unique, case-insensitive). */
export async function isNameAvailable(name: string): Promise<boolean> {
  if (!config.daoRegistry || !name.trim()) return false
  try {
    return await registryContract(readProvider()).nameAvailable(name)
  } catch {
    return false
  }
}

function readProvider() {
  return new ethers.JsonRpcProvider(config.rpcUrl)
}

function registryContract(runner: ethers.ContractRunner) {
  return new ethers.Contract(config.daoRegistry, REGISTRY_ABI, runner)
}

/** Read every DAO registered on-chain (globally browsable). */
export async function loadDaos(): Promise<Dao[]> {
  if (!config.daoRegistry) return []
  const reg = registryContract(readProvider())
  const raw = await reg.getAllDAOs()
  return (raw as any[]).map((d, i) => ({
    id: i,
    name: d.name as string,
    govType: Number(d.govType) === 1 ? 'TOKEN' : 'MULTISIG',
    governance: (d.governance as string).toLowerCase(),
    executor: (d.executor as string).toLowerCase(),
    token: (d.token as string).toLowerCase(),
    creator: (d.creator as string).toLowerCase(),
    createdAt: Number(d.createdAt),
  }))
}

/** Read the poll addresses created under a DAO. */
export async function loadDaoPolls(daoId: number): Promise<string[]> {
  if (!config.daoRegistry) return []
  const reg = registryContract(readProvider())
  const polls: string[] = await reg.getPolls(daoId)
  return polls.map((p) => p.toLowerCase())
}

async function registerDao(
  signer: ethers.Signer,
  name: string,
  govType: DaoGovType,
  governance: string,
  executor: string,
  token: string
): Promise<number> {
  const reg = registryContract(signer)
  const before: bigint = await reg.daoCount()
  await (await reg.registerDAO(name, govType === 'TOKEN' ? 1 : 0, governance, executor, token)).wait()
  return Number(before) // new id == previous count
}

/** Deploy a multisig DAO: a Safe-like wallet that owns the DAO's polls. */
export async function createMultisigDao(
  signer: ethers.Signer,
  params: { name: string; owners: string[]; threshold: number }
): Promise<number> {
  const factory = new ethers.ContractFactory(
    MultisigWalletArtifact.abi,
    MultisigWalletArtifact.bytecode,
    signer
  )
  const threshold = Math.min(Math.max(1, params.threshold), params.owners.length)
  const wallet = await factory.deploy(params.owners, threshold)
  await wallet.waitForDeployment()
  const addr = await wallet.getAddress()
  // governance == executor == the wallet itself
  return await registerDao(signer, params.name, 'MULTISIG', addr, addr, ethers.ZeroAddress)
}

/** Deploy a token-weighted DAO: token + timelock (executor) + governor. */
export async function createTokenDao(
  signer: ethers.Signer,
  creator: string,
  params: {
    name: string
    tokenName: string
    tokenSymbol: string
    initialSupply: number
    quorumPercent: number
    votingPeriodBlocks: number
    timelockDelaySeconds: number
  }
): Promise<number> {
  const dao = await deployTokenDAO(signer, {
    name: params.tokenName || `${params.name} Token`,
    symbol: params.tokenSymbol || 'GOV',
    creator,
    initialSupply: BigInt(params.initialSupply),
    votingDelayBlocks: 1,
    votingPeriodBlocks: params.votingPeriodBlocks,
    quorumPercent: params.quorumPercent,
    timelockDelaySeconds: params.timelockDelaySeconds,
  })
  // governance == governor, executor == timelock (owns polls)
  return await registerDao(signer, params.name, 'TOKEN', dao.governor, dao.timelock, dao.token)
}

/** Read the proposal markdown CID registered for a poll. */
export async function getPollCid(poll: string): Promise<string> {
  if (!config.daoRegistry) return ''
  try {
    return await registryContract(readProvider()).pollProposalCid(poll)
  } catch {
    return ''
  }
}

/** All polls of a DAO with their proposal CIDs. */
export async function loadDaoPollRefs(daoId: number): Promise<DaoPollRef[]> {
  if (!config.daoRegistry) return []
  const reg = registryContract(readProvider())
  const polls: string[] = await reg.getPolls(daoId)
  return await Promise.all(
    polls.map(async (p) => ({
      address: p.toLowerCase(),
      cid: await reg.pollProposalCid(p).catch(() => ''),
    }))
  )
}

/**
 * Create a poll inside a DAO: upload its proposal markdown to IPFS, deploy the
 * poll, hand ownership to the DAO executor, and register it with its CID.
 */
export async function createPollInDao(
  signer: ethers.Signer,
  dao: Dao,
  creator: string,
  params: {
    title: string
    registrationDuration: number
    votingDuration: number
    markdown?: string
  }
): Promise<string> {
  // Pin the proposal markdown first (empty string if none).
  const cid = await uploadProposal(params.markdown ?? '')

  const votingAddress = await deployPoll(signer, {
    title: params.title,
    registrationDuration: params.registrationDuration,
    votingDuration: params.votingDuration,
    poseidonAddress: creator, // placeholder; never called on-chain
  })
  // The DAO's executor owns the poll → only governance can finalize it.
  await transferPollOwnership(signer, votingAddress, dao.executor)
  const reg = registryContract(signer)
  await (await reg.registerPoll(dao.id, votingAddress, cid)).wait()
  return votingAddress.toLowerCase()
}
