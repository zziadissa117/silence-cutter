// A batch shared by his teacher, for the guide's screenshots
// (campaign.html?demo=1&shared=1): the demo's own Moonbrew batch, packed the
// way a real share is (batchShare.ts) and handed to this phone once, so the
// student's side - the note, the new campaign, its batch ready to fill - can
// be seen. Only in demo mode, only with &shared=1.

import { blobKeys, filesOfPack, packBank, songsOfBank, withoutBlobs, type SharePack } from '../campaign/batchShare'
import { loadBank, loadBankFile, loadBatchBank, loadCampaigns } from '../campaign/store'

const TAKEN = 'demo.shareTaken'
const blobs = new Map<string, Blob>()

function wanted(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('shared') === '1' && sessionStorage.getItem(TAKEN) !== '1'
  } catch {
    return false
  }
}

export async function demoShares(): Promise<{ shareId: string; from: string; at: string; pack: SharePack }[]> {
  if (!wanted()) return []
  const campaigns = await loadCampaigns()
  for (const campaign of campaigns) {
    const bank = await loadBatchBank(campaign.id)
    if (!bank || campaign.general || campaign.trial || campaign.tribe) continue
    const packed = packBank(bank)
    const { value, blobs: found } = withoutBlobs(campaign)
    const pictures = (await loadBank()).filter((p) => p.campaignId === campaign.id)
    const { value: pictureValue } = withoutBlobs(pictures, found)
    for (const [key, blob] of found) blobs.set(key, blob)
    for (const file of filesOfPack(packed)) {
      const blob = await loadBankFile(file)
      if (blob) blobs.set(file.id, blob)
    }
    try {
      sessionStorage.setItem(TAKEN, '1')
    } catch {
      // Shown again next time.
    }
    void blobKeys
    return [{ shareId: 'demoshare0001', from: 'ziad', at: new Date().toISOString(), pack: { campaign: value, pictures: pictureValue, bank: packed, songs: songsOfBank(bank) } }]
  }
  return []
}

export async function demoShareUrls(keys: readonly string[]): Promise<Record<string, string>> {
  return Object.fromEntries(keys.flatMap((key) => (blobs.has(key) ? [[key, URL.createObjectURL(blobs.get(key)!)]] : [])))
}
