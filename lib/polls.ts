/**
 * Poll registry — persists the set of deployed polls in localStorage so the UI
 * can list, switch between, and create new polls.
 *
 * The env-configured contracts (config.votingAddress / governanceAddress) act
 * as the bootstrap "Genesis" poll that is always present. Polls created from
 * the Admin panel are appended to the registry.
 */

import { type GovernanceType } from './config'

export interface Poll {
  votingAddress: string
  /** The governance contract that finalizes results: multisig, or the token Governor. */
  governanceAddress: string
  governanceType: GovernanceType
  /** The DAO's name (distinct from the poll question). */
  daoName: string
  /** The poll question. */
  title: string
  /** Unix seconds; 0 for the bootstrap poll. */
  createdAt: number
  /** True for the env-seeded demo poll the user did not create themselves. */
  seeded?: boolean
  /** Token-DAO only: extra deployed addresses. */
  tokenAddress?: string
  timelockAddress?: string
}

const POLLS_KEY = 'voting_polls_v2'
const ACTIVE_KEY = 'voting_active_poll_v2'

function isBrowser(): boolean {
  return typeof window !== 'undefined'
}

/**
 * Bootstrap poll. Disabled — the app no longer seeds a demo "Genesis" poll;
 * polls are created by users from the Polls tab. Kept as a hook in case a
 * seeded poll is reintroduced later.
 */
export function bootstrapPoll(): Poll | null {
  return null
}

function readStored(): Poll[] {
  if (!isBrowser()) return []
  try {
    const raw = window.localStorage.getItem(POLLS_KEY)
    return raw ? (JSON.parse(raw) as Poll[]) : []
  } catch {
    return []
  }
}

/** All known polls: bootstrap first, then user-created (deduped by address). */
export function listPolls(): Poll[] {
  const boot = bootstrapPoll()
  const stored = readStored()
  const seen = new Set<string>()
  const result: Poll[] = []
  for (const p of [...(boot ? [boot] : []), ...stored]) {
    const key = p.votingAddress.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(p)
  }
  return result
}

export function addPoll(poll: Poll): void {
  if (!isBrowser()) return
  const stored = readStored().filter(
    (p) => p.votingAddress.toLowerCase() !== poll.votingAddress.toLowerCase()
  )
  stored.unshift(poll)
  window.localStorage.setItem(POLLS_KEY, JSON.stringify(stored))
}

export function removePoll(votingAddress: string): void {
  if (!isBrowser()) return
  const lc = votingAddress.toLowerCase()
  const stored = readStored().filter((p) => p.votingAddress.toLowerCase() !== lc)
  window.localStorage.setItem(POLLS_KEY, JSON.stringify(stored))
  if (window.localStorage.getItem(ACTIVE_KEY)?.toLowerCase() === lc) {
    window.localStorage.removeItem(ACTIVE_KEY)
  }
}

export function getActivePollAddress(): string | null {
  if (!isBrowser()) return null
  const explicit = window.localStorage.getItem(ACTIVE_KEY)
  if (explicit && listPolls().some((p) => p.votingAddress === explicit)) {
    return explicit
  }
  return listPolls()[0]?.votingAddress ?? null
}

export function setActivePollAddress(votingAddress: string): void {
  if (!isBrowser()) return
  window.localStorage.setItem(ACTIVE_KEY, votingAddress)
}

export function getActivePoll(): Poll | null {
  const addr = getActivePollAddress()
  if (!addr) return null
  return listPolls().find((p) => p.votingAddress === addr) ?? null
}
