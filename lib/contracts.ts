import { ethers } from 'ethers'
import type { GovernanceType } from './config'
import {
  AnonymousVotingArtifact,
  MultiSigGovernanceArtifact,
  GovernanceTokenArtifact,
  TimelockControllerArtifact,
  DAOGovernorArtifact,
} from './artifacts'

// ABI Snippets for contract interaction — kept in sync with contracts/AnonymousVoting.sol
export const VOTING_CONTRACT_ABI = [
  // Voter actions
  'function registerVoter(uint256 commitment) external',
  'function castVote(uint256 voteHash, uint256 voterCommitment) external',
  'function isVoterRegistered(uint256 commitment) external view returns (bool)',
  // Poll info
  'function pollTitle() external view returns (string)',
  'function pollStatus() external view returns (string)',
  'function registrationDeadline() external view returns (uint256)',
  'function votingDeadline() external view returns (uint256)',
  'function totalRegistered() external view returns (uint256)',
  'function totalVotes() external view returns (uint256)',
  'function getResults() external view returns (uint256 yesCount, uint256 noCount, bool finalized)',
  'function getParticipationRate() external view returns (uint256)',
  'function getMargin() external view returns (int256)',
  // Admin / ownership
  'function owner() external view returns (address)',
  'function paused() external view returns (bool)',
  'function pollActive() external view returns (bool)',
  'function pause() external',
  'function unpause() external',
  'function extendVoting(uint256 additionalTime) external',
  'function closePoll() external',
  'function transferOwnership(address newOwner) external',
  'function submitResults(uint256 yesCount, uint256 noCount, bytes32 merkleRoot, bytes calldata zkProof) external',
]

export const GOVERNANCE_ABI_MULTISIG = [
  'function proposeResults(uint256 yesCount, uint256 noCount, bytes32 merkleRoot, bytes calldata zkProof) external',
  'function approveProposal() external',
  'function executeProposal() external',
  'function rejectProposal() external',
  'function getProposalStatus() external view returns (uint256 yesCount, uint256 noCount, uint256 approvals, uint256 required, uint256 timelockRemaining, bool active, bool executed, bool rejected)',
  'function getSigners() external view returns (address[])',
  'function getSignerCount() external view returns (uint256)',
  'function hasApproved(address signer) external view returns (bool)',
  'function requiredSignatures() external view returns (uint256)',
  'function timelockDuration() external view returns (uint256)',
]

export const GOVERNANCE_ABI_VOTING = [
  'function proposeResults(uint256 yesCount, uint256 noCount, bytes32 merkleRoot, bytes calldata zkProof) external',
  'function voteOnGovernance(bytes32 voterCommitment, bool approve) external',
  'function finalizeProposal() external',
  'function getProposalStatus() external view returns (uint256 yesCount, uint256 noCount, uint256 approveVotes, uint256 rejectVotes, uint256 requiredVotes, bool active)',
  'function getApprovalThresholdPercent() external view returns (uint256)',
]

export interface VotingClientOptions {
  votingAddress: string
  governanceAddress: string
  governanceType?: GovernanceType
  /** RPC URL for read-only access when no signer is provided. */
  rpcUrl?: string
  /** Signer for write transactions (from a connected wallet). */
  signer?: ethers.Signer
}

export class VotingClient {
  private votingContract: ethers.Contract
  private governanceContract: ethers.Contract
  private signer: ethers.Signer | null

  constructor(opts: VotingClientOptions) {
    this.signer = opts.signer || null

    // Writes go through the signer; reads can use either the signer's provider
    // or a standalone JSON-RPC provider for read-only mode.
    const runner: ethers.ContractRunner = opts.signer
      ? opts.signer
      : new ethers.JsonRpcProvider(opts.rpcUrl)

    const governanceAbi =
      opts.governanceType === 'VOTING' ? GOVERNANCE_ABI_VOTING : GOVERNANCE_ABI_MULTISIG

    this.votingContract = new ethers.Contract(opts.votingAddress, VOTING_CONTRACT_ABI, runner)
    this.governanceContract = new ethers.Contract(opts.governanceAddress, governanceAbi, runner)
  }

  // Voting Functions
  async registerVoter(commitment: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      const tx = await this.votingContract.registerVoter(commitment)
      const receipt = await tx.wait()
      return receipt?.hash
    } catch (error: any) {
      throw new Error(`Registration failed: ${error.message}`)
    }
  }

  async castVote(voteHash: string, commitment: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      const tx = await this.votingContract.castVote(voteHash, commitment)
      const receipt = await tx.wait()
      return receipt?.hash
    } catch (error: any) {
      throw new Error(`Vote failed: ${error.message}`)
    }
  }

  async getPollInfo() {
    try {
      const [title, status, regDeadline, votingDeadline] = await Promise.all([
        this.votingContract.pollTitle(),
        this.votingContract.pollStatus(),
        this.votingContract.registrationDeadline(),
        this.votingContract.votingDeadline(),
      ])
      return {
        title: title as string,
        status: status as string, // "Registration Open" | "Voting Open" | "Awaiting Results" | "Completed"
        registrationDeadline: Number(regDeadline),
        votingDeadline: Number(votingDeadline),
      }
    } catch (error: any) {
      throw new Error(`Failed to get poll info: ${error.message}`)
    }
  }

  async isVoterRegistered(commitment: string) {
    try {
      return (await this.votingContract.isVoterRegistered(commitment)) as boolean
    } catch (error: any) {
      throw new Error(`Failed to check registration: ${error.message}`)
    }
  }

  async getResults() {
    try {
      const results = await this.votingContract.getResults()
      return {
        yesCount: Number(results[0]),
        noCount: Number(results[1]),
        finalized: results[2],
      }
    } catch (error: any) {
      throw new Error(`Failed to get results: ${error.message}`)
    }
  }

  async getTotalVotes() {
    try {
      const total = await this.votingContract.totalVotes()
      return Number(total)
    } catch (error: any) {
      throw new Error(`Failed to get total votes: ${error.message}`)
    }
  }

  /** Aggregate read of admin-relevant poll state. */
  async getAdminInfo() {
    try {
      const [owner, paused, pollActive, totalRegistered, participationRate] = await Promise.all([
        this.votingContract.owner(),
        this.votingContract.paused(),
        this.votingContract.pollActive(),
        this.votingContract.totalRegistered(),
        this.votingContract.getParticipationRate(),
      ])
      return {
        owner: (owner as string).toLowerCase(),
        paused: Boolean(paused),
        pollActive: Boolean(pollActive),
        totalRegistered: Number(totalRegistered),
        participationRate: Number(participationRate), // basis points 0..10000
      }
    } catch (error: any) {
      throw new Error(`Failed to get admin info: ${error.message}`)
    }
  }

  // ── Admin (owner-only) write actions ─────────────────────────────────────
  private async sendVoting(method: string, args: any[], label: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      const tx = await this.votingContract[method](...args)
      const receipt = await tx.wait()
      return receipt?.hash as string
    } catch (error: any) {
      throw new Error(`${label} failed: ${shortRevert(error)}`)
    }
  }

  pause() {
    return this.sendVoting('pause', [], 'Pause')
  }
  unpause() {
    return this.sendVoting('unpause', [], 'Unpause')
  }
  extendVoting(additionalSeconds: number) {
    return this.sendVoting('extendVoting', [additionalSeconds], 'Extend voting')
  }
  closePoll() {
    return this.sendVoting('closePoll', [], 'Close poll')
  }
  transferOwnership(newOwner: string) {
    return this.sendVoting('transferOwnership', [newOwner], 'Transfer ownership')
  }
  /** Admin directly finalizes results on the poll (requires owner + voting ended). */
  submitResults(yesCount: number, noCount: number) {
    return this.sendVoting(
      'submitResults',
      [yesCount, noCount, ethers.ZeroHash, '0x'],
      'Submit results'
    )
  }

  // Governance - Multi-Sig
  async proposeResults(yesCount: number, noCount: number, merkleRoot: string, zkProof: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      const tx = await this.governanceContract.proposeResults(yesCount, noCount, merkleRoot, zkProof)
      const receipt = await tx.wait()
      return receipt?.hash
    } catch (error: any) {
      throw new Error(`Proposal failed: ${error.message}`)
    }
  }

  async approveProposal(governanceType: GovernanceType, voterCommitment?: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      let tx
      if (governanceType === 'MULTISIG') {
        tx = await this.governanceContract.approveProposal()
      } else {
        tx = await this.governanceContract.voteOnGovernance(voterCommitment, true)
      }
      const receipt = await tx.wait()
      return receipt?.hash
    } catch (error: any) {
      throw new Error(`Approval failed: ${error.message}`)
    }
  }

  async rejectProposal(governanceType: GovernanceType, voterCommitment?: string) {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      let tx
      if (governanceType === 'MULTISIG') {
        tx = await this.governanceContract.rejectProposal()
      } else {
        tx = await this.governanceContract.voteOnGovernance(voterCommitment, false)
      }
      const receipt = await tx.wait()
      return receipt?.hash
    } catch (error: any) {
      throw new Error(`Rejection failed: ${error.message}`)
    }
  }

  async executeProposal() {
    if (!this.signer) throw new Error('Signer not connected')
    try {
      const tx = await this.governanceContract.executeProposal()
      const receipt = await tx.wait()
      return receipt?.hash as string
    } catch (error: any) {
      throw new Error(`Execution failed: ${shortRevert(error)}`)
    }
  }

  async getGovernanceStatus(governanceType: GovernanceType) {
    try {
      const status = await this.governanceContract.getProposalStatus()
      if (governanceType === 'MULTISIG') {
        // (yesCount, noCount, approvals, required, timelockRemaining, active, executed, rejected)
        return {
          yesCount: Number(status[0]),
          noCount: Number(status[1]),
          approve: Number(status[2]),
          reject: status[7] ? 1 : 0,
          required: Number(status[3]),
          timelockRemaining: Number(status[4]),
          active: Boolean(status[5]),
          executed: Boolean(status[6]),
          rejected: Boolean(status[7]),
        }
      }
      // VOTING: (yesCount, noCount, approveVotes, rejectVotes, requiredVotes, active)
      return {
        yesCount: Number(status[0]),
        noCount: Number(status[1]),
        approve: Number(status[2]),
        reject: Number(status[3]),
        required: Number(status[4]),
        timelockRemaining: 0,
        active: Boolean(status[5]),
        executed: false,
        rejected: false,
      }
    } catch (error: any) {
      throw new Error(`Failed to get governance status: ${error.message}`)
    }
  }

  /** Multisig-only: signer roster and the connected wallet's approval state. */
  async getSignerInfo(account?: string) {
    try {
      const [signers, required, timelock] = await Promise.all([
        this.governanceContract.getSigners(),
        this.governanceContract.requiredSignatures(),
        this.governanceContract.timelockDuration(),
      ])
      const roster: string[] = (signers as string[]).map((s) => s.toLowerCase())
      // Per-signer approval state (small signer sets — fine to fan out).
      const approvals: Record<string, boolean> = {}
      await Promise.all(
        roster.map(async (s) => {
          try {
            approvals[s] = Boolean(await this.governanceContract.hasApproved(s))
          } catch {
            approvals[s] = false
          }
        })
      )
      const lc = account?.toLowerCase()
      return {
        signers: roster,
        approvals,
        required: Number(required),
        timelockDuration: Number(timelock),
        isSigner: lc ? roster.includes(lc) : false,
        hasApproved: lc ? Boolean(approvals[lc]) : false,
      }
    } catch (error: any) {
      throw new Error(`Failed to get signer info: ${error.message}`)
    }
  }
}

/** Extract a concise human-readable revert reason from an ethers error. */
export function shortRevert(error: any): string {
  return (
    error?.reason ||
    error?.shortMessage ||
    error?.info?.error?.message ||
    error?.message ||
    'transaction reverted'
  )
}

export interface DeployPollParams {
  title: string
  registrationDuration: number // seconds (>= 3600)
  votingDuration: number // seconds (>= 3600)
  /** Placeholder poseidon address — only stored, never called on-chain. */
  poseidonAddress: string
}

/** Deploy a fresh AnonymousVoting poll from the connected wallet. */
export async function deployPoll(
  signer: ethers.Signer,
  params: DeployPollParams
): Promise<string> {
  const factory = new ethers.ContractFactory(
    AnonymousVotingArtifact.abi,
    AnonymousVotingArtifact.bytecode,
    signer
  )
  const contract = await factory.deploy(
    params.poseidonAddress,
    ethers.ZeroAddress, // zkVerifier disabled (results finalized without a proof)
    params.title,
    params.registrationDuration,
    params.votingDuration
  )
  await contract.waitForDeployment()
  return await contract.getAddress()
}

export interface TokenDAOAddresses {
  token: string
  timelock: string
  governor: string
}

/**
 * Deploy a full token-weighted DAO from the connected wallet:
 * GovernanceToken → TimelockController (treasury/executor) → DAOGovernor,
 * wires timelock roles, mints the initial supply to the creator, and
 * self-delegates so the creator has immediate voting power.
 */
export async function deployTokenDAO(
  signer: ethers.Signer,
  params: {
    name: string
    symbol: string
    creator: string
    initialSupply: bigint // whole tokens (will be scaled to 1e18)
    votingDelayBlocks: number
    votingPeriodBlocks: number
    quorumPercent: number
    timelockDelaySeconds: number
  }
): Promise<TokenDAOAddresses> {
  const tokenFactory = new ethers.ContractFactory(
    GovernanceTokenArtifact.abi,
    GovernanceTokenArtifact.bytecode,
    signer
  )
  const token = await tokenFactory.deploy(params.name, params.symbol, params.creator)
  await token.waitForDeployment()
  const tokenAddr = await token.getAddress()

  const tlFactory = new ethers.ContractFactory(
    TimelockControllerArtifact.abi,
    TimelockControllerArtifact.bytecode,
    signer
  )
  const timelock = await tlFactory.deploy(params.timelockDelaySeconds, [], [], params.creator)
  await timelock.waitForDeployment()
  const timelockAddr = await timelock.getAddress()

  const govFactory = new ethers.ContractFactory(
    DAOGovernorArtifact.abi,
    DAOGovernorArtifact.bytecode,
    signer
  )
  const governor = await govFactory.deploy(
    tokenAddr,
    timelockAddr,
    params.votingDelayBlocks,
    params.votingPeriodBlocks,
    0, // proposalThreshold
    params.quorumPercent
  )
  await governor.waitForDeployment()
  const governorAddr = await governor.getAddress()

  // Wire timelock roles: governor proposes/cancels; anyone executes.
  const tl = new ethers.Contract(timelockAddr, TimelockControllerArtifact.abi, signer)
  const [proposerRole, executorRole, cancellerRole] = await Promise.all([
    tl.PROPOSER_ROLE(),
    tl.EXECUTOR_ROLE(),
    tl.CANCELLER_ROLE(),
  ])
  await (await tl.grantRole(proposerRole, governorAddr)).wait()
  await (await tl.grantRole(cancellerRole, governorAddr)).wait()
  await (await tl.grantRole(executorRole, ethers.ZeroAddress)).wait()

  // Mint initial supply to the creator and self-delegate for voting power.
  const tk = new ethers.Contract(tokenAddr, GovernanceTokenArtifact.abi, signer)
  if (params.initialSupply > 0n) {
    await (await tk.mint(params.creator, params.initialSupply * 10n ** 18n)).wait()
  }
  await (await tk.delegate(params.creator)).wait()

  return { token: tokenAddr, timelock: timelockAddr, governor: governorAddr }
}

/** Transfer AnonymousVoting ownership (used to hand finalization to governance). */
export async function transferPollOwnership(
  signer: ethers.Signer,
  votingAddress: string,
  newOwner: string
): Promise<void> {
  const poll = new ethers.Contract(votingAddress, VOTING_CONTRACT_ABI, signer)
  await (await poll.transferOwnership(newOwner)).wait()
}

/** Deploy a MultiSigGovernance bound to a poll, from the connected wallet. */
export async function deployGovernance(
  signer: ethers.Signer,
  votingAddress: string,
  signers: string[],
  requiredSignatures: number,
  timelockSeconds: number
): Promise<string> {
  const factory = new ethers.ContractFactory(
    MultiSigGovernanceArtifact.abi,
    MultiSigGovernanceArtifact.bytecode,
    signer
  )
  const contract = await factory.deploy(
    votingAddress,
    signers,
    requiredSignatures,
    timelockSeconds
  )
  await contract.waitForDeployment()
  return await contract.getAddress()
}
