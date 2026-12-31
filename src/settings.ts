export interface Settings {
  /** How readily the agent asks before it starts. */
  ask: "off" | "balanced" | "always"
  /** Ask before commands that destroy work. */
  guard: boolean
  /** Buttons for a finished plan. */
  plan: boolean
  /** The agent says every few steps what it found and what comes next. */
  notes: boolean
  /** The agent publishes its steps and keeps them up to date. */
  live: boolean
  /** Suggestions after a turn: built-in ones are free, "ai" asks the model of the conversation. */
  next: "off" | "simple" | "ai"
  /** A panel with the git history as a tree, and the simplest things to do with it. */
  git: boolean
  /** A button in the title bar that opens the settings of the app. */
  gear: boolean
  /** The language of the app, for the texts the server writes. */
  language: "en" | "pl"
}
export const defaults: Settings = { ask: "balanced", guard: true, plan: true, notes: true, live: true, next: "simple", git: true, gear: true, language: "en" }
export function normalize(value: unknown): Settings {
  const input = (value && typeof value === "object" ? value : {}) as Partial<Settings>
  const pick = <T extends string>(item: unknown, allowed: readonly T[], fallback: T) => allowed.includes(item as T) ? item as T : fallback
  const flag = (item: unknown, fallback: boolean) => typeof item === "boolean" ? item : fallback
  return {
    ask: pick(input.ask, ["off", "balanced", "always"], defaults.ask), guard: flag(input.guard, true), plan: flag(input.plan, true), notes: flag(input.notes, true), live: flag(input.live, true),
    next: pick(input.next, ["off", "simple", "ai"], defaults.next), git: flag(input.git, true), gear: flag(input.gear, true), language: pick(input.language, ["en", "pl"], defaults.language),
  }
}
