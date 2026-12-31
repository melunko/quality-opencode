/** What the agent is told at the moment it matters, instead of one more rule in every request. */
import { askNote, fileNote, listNote, silenceNote, startNote, stepsTool } from "./prompts.ts"
import type { Settings } from "./settings.ts"
import { parseSteps } from "./steps.ts"

/** A message as it goes to the model. */
export interface Sent { role: string; id?: string; content: readonly { type: string; text?: string; name?: string; input?: unknown }[] }
/** Adds words to a message without a new one, because models such as DeepSeek forget what they thought before each new message of the user. */
export function attach(messages: Sent[], index: number, text: string): void {
  const message = messages[index]!, part = message.content.at(-1) as { result?: { type: string; value: unknown } } | undefined, words = { type: "text", text }
  if (!part?.result) { messages[index] = { ...message, content: [...message.content, words] }; return }
  const { type, value } = part.result
  const result = type === "content" ? { type, value: [...value as object[], words] } : { type: type === "json" ? "text" : type, value: `${typeof value === "string" ? value : JSON.stringify(value)}\n\n${text}` }
  messages[index] = { ...message, content: [...message.content.slice(0, -1), { ...part, result } as never] }
}
/** Files the user attached, as the app writes them into the message. */
const attached = (content: Sent["content"]) => content.flatMap(({ text }) => [...text?.matchAll(/^Attached file: `([^`\n]+)`\s*$/gm) ?? []].map(match => match[1]!))
/** So many steps without a word are long enough for someone who watches. A mute model writes a note with every call, so showing one of them sooner costs nothing. */
const quiet = 5, quietMute = 2
/** The first change of a turn comes within so many steps, or it is a turn that only looks. */
const early = 6

export interface Now {
  /** Messages a person wrote. The program sends some too, such as a reminder, and those start nothing new. */
  people: ReadonlySet<string>
  /** Whether the model can ask. */
  question: boolean
  /** Whether it has the list of steps. */
  steps: boolean
  /** Whether it says nothing beside its calls. */
  mute: boolean
  /** Whether the model works on after the last message. A summary only needs the notes that went out before. */
  working: boolean
}
/**
 * Adds every note of the conversation where the model read it, worked out from the messages alone. A note that was gone
 * from the next request would make Claude lose what it thought since, and Venice forget the discount for the whole
 * conversation. Returns whether the note of the next call is one the user should read.
 */
export function addNotes(messages: Sent[], { ask, notes, live }: Pick<Settings, "ask" | "notes" | "live">, { people, question, steps: listing, mute, working }: Now): boolean {
  let begins = false, open = false, steps = 0, silent = 0, unfinished = false, show = false
  for (const [index, { role, id, content }] of [...messages].entries()) {
    if (role === "assistant") {
      const names = content.map(part => part.type === "tool-call" ? part.name : "")
      if (names.some(name => ["question", "edit", "write", "patch"].includes(name!))) open = false
      silent = names.includes("question") || content.some(part => part.type === "text" && part.text?.trim()) ? 0 : silent + 1
      const list = content.findLast(part => part.type === "tool-call" && part.name === stepsTool.name)
      if (list) unfinished = !!parseSteps(list.input)?.some(step => step.state !== "done")
      steps++
      begins = false
      continue
    }
    if (role === "user") { begins = open = people.has(id!); steps = silent = 0 }
    // The model reads all results of a step at once, so the note belongs to the last of them.
    if (index + 1 < messages.length ? messages[index + 1]!.role !== "assistant" : !working) continue
    // A model that does not listen is asked once more with the next step, and then left in peace for a while.
    const long = notes && (mute ? silent >= quietMute : silent >= quiet && silent % quiet < 2), start = notes && begins, files = start ? attached(content) : []
    const lines = [...open && ask !== "off" && question && steps < early ? [askNote(ask)] : [], ...files.length ? [fileNote(files)] : [], ...live && listing && begins ? [listNote] : [], ...start ? [startNote(mute)] : [], ...long ? [silenceNote(silent, mute, unfinished)] : []]
    // OpenCode tells the models that these are words of the program, not of the user.
    if (lines.length) attach(messages, index, `<system-update>${lines.join(" ")}</system-update>`)
    show = mute && (start || long)
  }
  return show
}
