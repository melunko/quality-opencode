export interface Settings {
  /** How readily the agent asks before it starts. */
  ask: "off" | "balanced" | "always"
  /** Ask before commands that destroy work. */
  guard: boolean
  plan: boolean
  /** The steps of the work, what happens now and the pictures the agent looks at. */
  live: boolean
  /** Suggestions after a turn: built-in ones are free, "ai" asks the model of the conversation. */
  next: "off" | "simple" | "ai"
  home: boolean
  /** Click a pasted picture to enlarge it, right-click or × to remove it. */
  images: boolean
  /** Text shortcuts as in other Windows programs. */
  typing: boolean
  /** Work, questions and errors on the taskbar button of terminals that support it. */
  taskbar: boolean
  /** "opencode" in the address bar of File Explorer opens in the folder that is shown. */
  explorer: boolean
  /** Dialogs as wide as the window. */
  wide: boolean
  /** The model list also finds a pasted or typed model ID. */
  modelIds: boolean
  /** `/queue` for messages that wait until the agent is done, in place of OpenCode's `/btw`. */
  queue: boolean
  /** Memory, queue, pictures, changed files and helpers in OpenCode's side panel, which grows with the window. */
  panel: boolean
  ui: "auto" | "en" | "pl"
}
export const defaults: Settings = { ask: "balanced", guard: true, plan: true, live: true, next: "simple", home: true, images: true, typing: process.platform === "win32", taskbar: true, explorer: process.platform === "win32", wide: true, modelIds: true, queue: true, panel: true, ui: "auto" }
export function normalize(value: unknown): Settings {
  const input = (value && typeof value === "object" ? value : {}) as Partial<Settings>
  const pick = <T extends string>(item: unknown, allowed: readonly T[], fallback: T) => allowed.includes(item as T) ? item as T : fallback
  const flag = (item: unknown, fallback: boolean) => typeof item === "boolean" ? item : fallback
  return {
    ask: pick(input.ask, ["off", "balanced", "always"], defaults.ask), guard: flag(input.guard, true), plan: flag(input.plan, true), live: flag(input.live, true),
    next: pick(input.next, ["off", "simple", "ai"], defaults.next), home: flag(input.home, true), images: flag(input.images, true), typing: flag(input.typing, defaults.typing), taskbar: flag(input.taskbar, true), explorer: flag(input.explorer, defaults.explorer), wide: flag(input.wide, true), modelIds: flag(input.modelIds, true), queue: flag(input.queue, true), panel: flag(input.panel, true), ui: pick(input.ui, ["auto", "en", "pl"], "auto"),
  }
}
