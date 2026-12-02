import type { MoveIntent } from '../physics/playerController'

/**
 * Everything the visitor is pressing, from the keyboard, the mouse and the touch controls, gathered in one place so
 * the game loop reads a single, device-independent picture each frame.
 */
export const input = {
  /** Keyboard keys held down, by KeyboardEvent.code. */
  keys: new Set<string>(),
  /** The touch joystick, −1…1 on each axis (y up is forward), and whether it is pushed far enough to sprint. */
  joystick: { x: 0, y: 0, sprint: false },
  /** Look movement accumulated since the last frame, in pixels (mouse) or pixel-equivalents (touch). */
  look: { x: 0, y: 0 },
  /** Set by a press, cleared by the game loop when it acts on it. */
  jumpRequested: false,
  /** Whether the "use" control (E, the mouse button, or the Use button) is held, for charged actions. */
  useHeld: false,
  /** During an activity (climbing, curls): the action control was pressed (E, Space, a click or a tap). */
  actionRequested: false,
  /** During an activity: the visitor asked to stop (Q, or the Leave button). */
  exitRequested: false,
}

const FORWARD_KEYS = ['KeyW', 'ArrowUp']
const BACK_KEYS = ['KeyS', 'ArrowDown']
const LEFT_KEYS = ['KeyA', 'ArrowLeft']
const RIGHT_KEYS = ['KeyD', 'ArrowRight']
const SPRINT_KEYS = ['ShiftLeft', 'ShiftRight']

function anyHeld(codes: readonly string[]): boolean {
  return codes.some((code) => input.keys.has(code))
}

/** The movement the visitor is asking for this frame, combining the keyboard and the joystick. */
export function readMoveIntent(): MoveIntent {
  const keyboardForward = (anyHeld(FORWARD_KEYS) ? 1 : 0) - (anyHeld(BACK_KEYS) ? 1 : 0)
  const keyboardStrafe = (anyHeld(RIGHT_KEYS) ? 1 : 0) - (anyHeld(LEFT_KEYS) ? 1 : 0)
  return {
    forward: clampUnit(keyboardForward + input.joystick.y),
    strafe: clampUnit(keyboardStrafe + input.joystick.x),
    sprint: anyHeld(SPRINT_KEYS) || input.joystick.sprint,
  }
}

export const STILL: MoveIntent = { forward: 0, strafe: 0, sprint: false }

/** Takes the look movement gathered since the last frame. */
export function consumeLook(): { x: number; y: number } {
  const look = { x: input.look.x, y: input.look.y }
  input.look.x = 0
  input.look.y = 0
  return look
}

export function consumeAction(): boolean {
  const requested = input.actionRequested
  input.actionRequested = false
  return requested
}

export function consumeExit(): boolean {
  const requested = input.exitRequested
  input.exitRequested = false
  return requested
}

export function consumeJump(): boolean {
  const requested = input.jumpRequested
  input.jumpRequested = false
  return requested
}

/** Forgets everything held, for when the page loses focus or an overlay opens. */
export function releaseAll(): void {
  input.keys.clear()
  input.joystick.x = 0
  input.joystick.y = 0
  input.joystick.sprint = false
  input.look.x = 0
  input.look.y = 0
  input.jumpRequested = false
  input.useHeld = false
  input.actionRequested = false
  input.exitRequested = false
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value))
}
