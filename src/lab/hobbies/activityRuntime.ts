import { basketballGame } from './basketballGame'
import type { ClimbState, Hand } from './climbing'
import type { CurlState } from './curl'

/** Per-frame state of the hobby games, read by their HUDs without React re-renders. */
export const activityRuntime = {
  climb: null as ClimbState | null,
  curl: null as CurlState | null,
  /** Basketball: how charged the current shot is, 0…1. Read-only here; the game in basketballGame.ts owns it. */
  get ballCharge(): number {
    return basketballGame.charge
  },
  /** Basketball: consecutive made shots. Read-only here, like ballCharge. */
  get streak(): number {
    return basketballGame.streak
  },
  /** A hand pressed on the touch climbing buttons, consumed by the climbing system. */
  touchHand: null as Hand | null,
}
