import { ethers } from 'ethers'
import { config } from './config'

export const MULTISIG_ABI = [
  'function submit(address to, uint256 value, bytes data) returns (uint256)',
  'function confirm(uint256 txId)',
  'function revoke(uint256 txId)',
  'function execute(uint256 txId)',
  'function threshold() view returns (uint256)',
  'function getOwners() view returns (address[])',
  'function isOwner(address) view returns (bool)',
  'function transactionCount() view returns (uint256)',
  'function getTransaction(uint256) view returns (address to, uint256 value, bytes data, bool executed, uint256 confirmations)',
  'function confirmedBy(uint256, address) view returns (bool)',
]

export interface MultisigTx {
  id: number
  to: string
  value: string
  data: string
  executed: boolean
  confirmations: number
  confirmedByMe: boolean
  kind: 'finalize' | 'custom'
}

function provider() {
  return new ethers.JsonRpcProvider(config.rpcUrl)
}

export async function getWalletInfo(wallet: string, account?: string) {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, provider())
  const [owners, threshold] = await Promise.all([c.getOwners(), c.threshold()])
  const roster: string[] = (owners as string[]).map((o) => o.toLowerCase())
  return {
    owners: roster,
    threshold: Number(threshold),
    isOwner: account ? roster.includes(account.toLowerCase()) : false,
  }
}

export async function loadTransactions(wallet: string, account?: string): Promise<MultisigTx[]> {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, provider())
  const count = Number(await c.transactionCount())
  const txs: MultisigTx[] = []
  for (let i = 0; i < count; i++) {
    const t = await c.getTransaction(i)
    const confirmedByMe = account ? Boolean(await c.confirmedBy(i, account).catch(() => false)) : false
    const data = t[2] as string
    txs.push({
      id: i,
      to: t[0] as string,
      value: (t[1] as bigint).toString(),
      data,
      executed: t[3] as boolean,
      confirmations: Number(t[4]),
      confirmedByMe,
      // submitResults selector 0x… — detect "finalize poll" transactions.
      kind: data.startsWith(FINALIZE_SELECTOR) ? 'finalize' : 'custom',
    })
  }
  return txs.reverse()
}

const finalizeIface = new ethers.Interface([
  'function submitResults(uint256 yesCount, uint256 noCount, bytes32 merkleRoot, bytes calldata zkProof)',
])
const FINALIZE_SELECTOR = finalizeIface.getFunction('submitResults')!.selector

export function encodeFinalize(yes: number, no: number): string {
  return finalizeIface.encodeFunctionData('submitResults', [yes, no, ethers.ZeroHash, '0x'])
}

export async function submitFinalize(
  signer: ethers.Signer,
  wallet: string,
  pollAddress: string,
  yes: number,
  no: number
) {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, signer)
  await (await c.submit(pollAddress, 0, encodeFinalize(yes, no))).wait()
}

export async function submitCustom(
  signer: ethers.Signer,
  wallet: string,
  to: string,
  valueWei: string,
  data: string
) {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, signer)
  await (await c.submit(to, valueWei, data || '0x')).wait()
}

export async function confirmTx(signer: ethers.Signer, wallet: string, id: number) {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, signer)
  await (await c.confirm(id)).wait()
}

export async function executeTx(signer: ethers.Signer, wallet: string, id: number) {
  const c = new ethers.Contract(wallet, MULTISIG_ABI, signer)
  await (await c.execute(id)).wait()
}
