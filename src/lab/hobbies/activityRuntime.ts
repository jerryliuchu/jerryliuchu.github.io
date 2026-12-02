import type { ClimbState, Hand } from './climbing'
import type { CurlState } from './curl'

/** Per-frame state of the hobby games, read by their HUDs without React re-renders. */
export const activityRuntime = {
  climb: null as ClimbState | null,
  curl: null as CurlState | null,
  /** Basketball: how charged the current shot is, 0…1, and whether it is charging. */
  ballCharge: 0,
  charging: false,
  /** Consecutive made shots. */
  streak: 0,
  /** A hand pressed on the touch climbing buttons, consumed by the climbing system. */
  touchHand: null as Hand | null,
}
