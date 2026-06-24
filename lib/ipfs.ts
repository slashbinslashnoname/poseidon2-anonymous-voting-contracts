import { config } from './config'

/**
 * Proposal markdown storage on IPFS.
 *
 * - With a Pinata JWT configured (NEXT_PUBLIC_PINATA_JWT) the markdown is pinned
 *   to IPFS and addressed by a real CID, readable from any gateway.
 * - Without one, it falls back to a content-addressed local store (so the demo
 *   still works offline). These CIDs are prefixed `local-` and resolve from
 *   localStorage only.
 */

const LOCAL_PREFIX = 'local-'

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Upload proposal markdown to IPFS; returns the CID (empty string if no content). */
export async function uploadProposal(markdown: string): Promise<string> {
  const content = markdown.trim()
  if (!content) return ''

  if (config.pinataJwt) {
    const res = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.pinataJwt}`,
      },
      body: JSON.stringify({
        pinataContent: { markdown: content },
        pinataMetadata: { name: 'proposal.md' },
      }),
    })
    if (!res.ok) throw new Error(`Pinata upload failed (${res.status})`)
    const json = await res.json()
    return json.IpfsHash as string
  }

  // Local fallback — content addressed, stored in the browser.
  const cid = LOCAL_PREFIX + (await sha256Hex(content)).slice(0, 46)
  if (typeof window !== 'undefined') window.localStorage.setItem('ipfs_' + cid, content)
  return cid
}

/** Fetch proposal markdown for a CID. */
export async function fetchProposal(cid: string): Promise<string> {
  if (!cid) return ''
  if (cid.startsWith(LOCAL_PREFIX)) {
    if (typeof window === 'undefined') return ''
    return window.localStorage.getItem('ipfs_' + cid) || ''
  }
  const res = await fetch(config.ipfsGateway + cid)
  if (!res.ok) throw new Error(`IPFS fetch failed (${res.status})`)
  const text = await res.text()
  try {
    const json = JSON.parse(text)
    return (json.markdown as string) ?? text
  } catch {
    return text
  }
}

/** Public gateway URL for a CID (empty for local fallback CIDs). */
export function gatewayUrl(cid: string): string {
  return cid && !cid.startsWith(LOCAL_PREFIX) ? config.ipfsGateway + cid : ''
}

export function isPinned(cid: string): boolean {
  return Boolean(cid) && !cid.startsWith(LOCAL_PREFIX)
}
