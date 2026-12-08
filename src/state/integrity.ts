/**
 * This visit's anti-cheat verdict. The lab's referee (src/lab/anticheat) calls markTampered when it sees something the
 * game can't produce on its own, such as movement faster than the running shoes allow or a clock running fast. From
 * then until the page reloads, records aren't saved and timed runs don't count. It lives in src/state, free of the
 * lab's modules, so the store can check it before saving a record.
 */

export type TamperReason = 'speed' | 'flight' | 'teleport' | 'time' | 'state'

export type TamperDetails = Readonly<Record<string, number | string | boolean>>

interface Tamper {
  reason: TamperReason
  details: TamperDetails
}

let tamper: Tamper | null = null
const listeners = new Set<(reason: TamperReason) => void>()

/** Records the first sign of cheating; later ones are left to the caller to log. */
export function markTampered(reason: TamperReason, details: TamperDetails): void {
  if (tamper !== null) {
    return
  }
  tamper = { reason, details }
  console.warn('lab.anticheat.tampered', { reason, ...details })
  for (const listener of listeners) {
    listener(reason)
  }
}

export function isTampered(): boolean {
  return tamper !== null
}

export function tamperReason(): TamperReason | null {
  return tamper?.reason ?? null
}

/** Calls `listener` once, when the visit is first marked as tampered. */
export function onTampered(listener: (reason: TamperReason) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Unit tests share one module instance, so each starts from a clean visit. */
export function resetIntegrityForTests(): void {
  tamper = null
  listeners.clear()
}
