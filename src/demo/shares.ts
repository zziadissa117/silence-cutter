// Formats his teacher shared, for the guide's screenshots
// (campaign.html?demo=1): the demo's own first format, packed the way a real
// share is (batchShare.ts) and kept on the list (Settings, Shared formats)
// until "Stop sharing". Only in demo mode.

import { packFormat, filesOfPack, type SharedFormat } from '../campaign/batchShare'
import { formatsOf } from '../campaign/batch'
import { loadBankFile, loadBatchBank, loadCampaigns } from '../campaign/store'

const blobs = new Map<string, Blob>()
let list: SharedFormat[] | null = null

let making: Promise<SharedFormat[]> | null = null

export async function demoFormats(): Promise<SharedFormat[]> {
  if (list?.length) return list
  making ??= packAll().finally(() => {
    making = null
  })
  return making
}

async function packAll(): Promise<SharedFormat[]> {
  list = []
  for (const campaign of await loadCampaigns()) {
    const bank = await loadBatchBank(campaign.id)
    if (!bank || campaign.general || campaign.trial || campaign.tribe) continue
    for (const format of formatsOf(bank)) {
      const pack = packFormat(bank, format, campaign.name)
      for (const file of filesOfPack(pack)) {
        const blob = await loadBankFile(file)
        if (blob) blobs.set(file.id, blob)
      }
      list.push({ id: `demoshare${list.length + 1}000`, from: 'ziad', at: new Date(Date.now() - list.length * 86_400_000).toISOString(), pack })
    }
    if (list.length > 0) break
  }
  return list
}

export function demoUnshare(id: string): void {
  list = (list ?? []).filter((f) => f.id !== id)
}

export function demoPublish(id: string, pack: SharedFormat['pack'], replaces?: string): void {
  list = [{ id, from: 'ziad', at: new Date().toISOString(), pack }, ...(list ?? []).filter((f) => f.id !== replaces)]
}

export async function demoShareUrls(keys: readonly string[]): Promise<Record<string, string>> {
  return Object.fromEntries(keys.flatMap((key) => (blobs.has(key) ? [[key, URL.createObjectURL(blobs.get(key)!)]] : [])))
}
