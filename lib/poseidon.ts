/**
 * Poseidon2 Hash Utilities
 * 
 * Note: In production, use circomlib or proper Poseidon2 implementation
 * This is a simplified version for demonstration
 */

import { ethers } from 'ethers'

/**
 * Field modulus used by the AnonymousVoting contract (2^64 - 59).
 * Commitments must satisfy 0 < commitment < FIELD_MODULUS, so the raw 256-bit
 * Keccak digest has to be reduced into this field.
 */
export const FIELD_MODULUS = 18446744073709551557n // 2^64 - 59

/**
 * Reduce an arbitrary value into the contract's field as a non-zero element.
 * Returns a 0x-prefixed hex string. A zero result is mapped to 1 so it always
 * passes the contract's `> 0` check.
 */
function toFieldElement(value: bigint): string {
  const reduced = ((value % FIELD_MODULUS) + FIELD_MODULUS) % FIELD_MODULUS
  return '0x' + (reduced === 0n ? 1n : reduced).toString(16)
}

/**
 * Mock Poseidon2 hash (uses Keccak256 for demo)
 * Replace with actual Poseidon2 implementation in production
 *
 * The digest is reduced modulo FIELD_MODULUS so the result is a valid field
 * element accepted by the contract.
 */
export function poseidon2Hash(a: bigint | string, b: bigint | string): string {
  // Convert to BigInt if needed
  const aBigInt = typeof a === 'string' ? BigInt(a) : a
  const bBigInt = typeof b === 'string' ? BigInt(b) : b

  // In production, use actual Poseidon2 from circomlib
  // For now, use Keccak256 as placeholder, reduced into the contract's field.
  const digest = ethers.solidityPackedKeccak256(
    ['uint256', 'uint256'],
    [aBigInt.toString(), bBigInt.toString()]
  )
  return toFieldElement(BigInt(digest))
}

/**
 * Generate voter commitment
 * commitment = Poseidon2(voterId, salt)
 */
export function generateVoterCommitment(voterId: string | bigint, salt: string | bigint): string {
  return poseidon2Hash(voterId, salt)
}

/**
 * Generate vote hash (encrypted)
 * voteHash = Poseidon2(encryptedVote, salt)
 */
export function generateVoteHash(encryptedVote: string, salt: string | bigint): string {
  return poseidon2Hash(BigInt(encryptedVote), salt)
}

/**
 * Generate random salt for anonymity
 */
export function generateRandomSalt(): string {
  return '0x' + Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Encrypt vote value (0 or 1) using simple XOR with random key
 * In production, use proper AES-256-GCM
 */
export function encryptVote(vote: 0 | 1, encryptionKey: string): string {
  const keyNum = BigInt(encryptionKey)
  const encrypted = BigInt(vote) ^ keyNum
  return encrypted.toString()
}

/**
 * Decrypt vote (for verification only, not used in smart contracts)
 */
export function decryptVote(encrypted: string, encryptionKey: string): 0 | 1 {
  const keyNum = BigInt(encryptionKey)
  const decrypted = BigInt(encrypted) ^ keyNum
  return (Number(decrypted) % 2) as 0 | 1
}

/**
 * Validate vote value
 */
export function isValidVote(vote: any): vote is 0 | 1 {
  return vote === 0 || vote === 1
}

/**
 * Generate all required hashes for a vote submission
 */
export function generateVoteParameters(
  voterId: string | bigint,
  vote: 0 | 1,
  encryptionKey: string
): {
  commitment: string
  voteHash: string
  salt: string
  encryptedVote: string
} {
  const salt = generateRandomSalt()
  const commitment = generateVoterCommitment(voterId, salt)
  const encryptedVote = encryptVote(vote, encryptionKey)
  const voteHash = generateVoteHash(encryptedVote, salt)

  return {
    commitment,
    voteHash,
    salt,
    encryptedVote,
  }
}
