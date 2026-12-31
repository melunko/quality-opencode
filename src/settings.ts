export interface Settings {
  /** Ask beside Build and Plan: an agent that only talks. */
  askMode: boolean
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
  /** The Work tab: everything the agent does, beside the conversation. Off takes its button away as well. */
  work: boolean
  /** What the Work tab shows. */
  workPictures: boolean; workEdits: boolean; workCommands: boolean; workReads: boolean
  /** Whether everything in it starts unfolded. */
  workOpen: boolean
  /** How much of the window it takes. */
  workSize: "third" | "half" | "most"
  /** The pictures the agent looked at, under its answer in the conversation. The app shows them itself unless its timeline is set to text only. */
  chatPictures: boolean
  /** The language of the app, for the texts the server writes. */
  language: "en" | "pl"
}
export const defaults: Settings = { askMode: true, ask: "balanced", guard: true, plan: true, notes: true, live: true, next: "simple", git: true, gear: true, work: true, workPictures: true, workEdits: true, workCommands: true, workReads: true, workOpen: true, workSize: "half", chatPictures: false, language: "en" }
export function normalize(value: unknown): Settings {
  const input = (value && typeof value === "object" ? value : {}) as Partial<Settings>
  const pick = <T extends string>(item: unknown, allowed: readonly T[], fallback: T) => allowed.includes(item as T) ? item as T : fallback
  const flag = (item: unknown, fallback: boolean) => typeof item === "boolean" ? item : fallback
  return {
    askMode: flag(input.askMode, true), ask: pick(input.ask, ["off", "balanced", "always"], defaults.ask), guard: flag(input.guard, true), plan: flag(input.plan, true), notes: flag(input.notes, true), live: flag(input.live, true),
    next: pick(input.next, ["off", "simple", "ai"], defaults.next), git: flag(input.git, true), gear: flag(input.gear, true),
    work: flag(input.work, true), workPictures: flag(input.workPictures, true), workEdits: flag(input.workEdits, true), workCommands: flag(input.workCommands, true), workReads: flag(input.workReads, true),
    workOpen: flag(input.workOpen, true), workSize: pick(input.workSize, ["third", "half", "most"], defaults.workSize), chatPictures: flag(input.chatPictures, false), language: pick(input.language, ["en", "pl"], defaults.language),
  }
}
