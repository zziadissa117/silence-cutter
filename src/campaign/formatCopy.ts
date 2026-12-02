// A format's product steps copied for another format - the steps only, never
// its videos (his ask, 2026-12-02: "I just want the steps to be copied, and
// the videos are going to be new ones I'm going to paste ... when I delete
// some videos in the copied format, it deletes the videos in the main format
// too"). Before, "Same product as…" put the new format on the very same steps
// and clips: a clip deleted in one was gone from the other. Now the new
// format gets its own steps - names, words, pictures (copied on the phone),
// caption scripts, rules - empty of clips, ready for his own; the main format
// keeps its steps and clips as they are. A format still sharing steps from
// before can be separated the same way.

import type { BankFile, BatchBank, BatchStep } from './batch'
import { loadBankFile, saveBankFile } from './store'

/** A picture or video put on a step, copied under a new id. */
export type CopyFile = (file: BankFile) => Promise<BankFile>

const has = (id: string) => (x: { formats?: string[] }) => Boolean(x.formats?.includes(id))

/** A bank file's bytes copied on this phone under a new id: a step's
 *  picture, so taking it off one copy never takes it off the other. */
export const copyBankFile: CopyFile = async (file) => {
  const blob = await loadBankFile(file)
  if (!blob) throw new Error(`${file.name} isn't on this phone any more.`)
  const id = crypto.randomUUID()
  await saveBankFile(id, blob)
  return { ...file, id }
}

/** A step for `formatId`: new id, its words, script and rules, its pictures
 *  copied - and no clips: his own go in it. */
async function stepOnly(step: BatchStep, formatId: string, copy: CopyFile): Promise<BatchStep> {
  const overlays = step.overlays ? await Promise.all(step.overlays.map(async (o) => ({ ...o, id: crypto.randomUUID(), file: await copy(o.file) }))) : undefined
  return { ...step, id: crypto.randomUUID(), formats: [formatId], files: [], heard: undefined, ...(overlays ? { overlays } : {}) }
}

/** `toId` gets its own copy of `fromId`'s product steps, without their clips. */
export async function copySteps(bank: BatchBank, fromId: string, toId: string, copy: CopyFile = copyBankFile): Promise<BatchBank> {
  const steps: BatchStep[] = []
  for (const st of (bank.steps ?? []).filter(has(fromId))) steps.push(await stepOnly(st, toId, copy))
  return steps.length > 0 ? { ...bank, steps: [...(bank.steps ?? []), ...steps] } : bank
}

/** The formats `formatId` shares steps or product clips with. */
export function sharedWith(bank: BatchBank, formatId: string): { steps: number; products: number; others: string[] } {
  const shared = (x: { formats?: string[] }) => has(formatId)(x) && (x.formats?.length ?? 0) > 1
  const steps = (bank.steps ?? []).filter(shared)
  const products = bank.products.filter(shared)
  const others = [...new Set([...steps, ...products].flatMap((x) => x.formats ?? []).filter((id) => id !== formatId))]
  return { steps: steps.length, products: products.length, others }
}

/** `formatId` off everything it shares: its own copies of the shared steps,
 *  empty of clips, and none of the shared product clips; the other formats
 *  keep theirs, untouched. */
export async function separate(bank: BatchBank, formatId: string, copy: CopyFile = copyBankFile): Promise<BatchBank> {
  const shared = (x: { formats?: string[] }) => has(formatId)(x) && (x.formats?.length ?? 0) > 1
  const without = <T extends { formats?: string[] }>(x: T): T => (shared(x) ? { ...x, formats: x.formats!.filter((id) => id !== formatId) } : x)
  const own: BatchStep[] = []
  for (const st of (bank.steps ?? []).filter(shared)) own.push(await stepOnly(st, formatId, copy))
  return {
    ...bank,
    products: bank.products.map(without),
    ...(bank.steps ? { steps: [...bank.steps.map(without), ...own] } : {}),
  }
}
