/** What the agent is doing, read from the messages of the conversation. Nothing here knows about the screen. */
import { stepsReminder, stepsTool, updateReminder } from "./prompts.ts"

export interface Step { title: string; state: "pending" | "active" | "done" }
export type Verb = "look" | "read" | "find" | "search" | "change" | "write" | "run" | "page" | "web" | "ask" | "skill" | "delegate" | "draw" | "browser" | "tool"
export interface Action { id: string; verb: Verb; what: string; state: "running" | "done" | "failed" }
/** The terminal keeps messages without their pictures; message, part and index say where to fetch one. */
export interface Picture { id: string; name: string; path: string; message: string; part: string; index: number }
export interface Turn { actions: Action[]; pictures: Picture[]; steps?: Step[]; mood?: "thinking" | "writing" }

type Input = Record<string, unknown>
interface ToolPart { type: "tool"; id: string; name: string; state: { status: string; input: unknown; content?: readonly { type: string; uri?: string; mime?: string; name?: string | null }[] } }
export interface Message { id: string; type: string; time: { created: number; completed?: number }; content?: readonly ({ type: string } | ToolPart)[]; /** What the user attached. */ files?: readonly { data: string; mime: string; name?: string }[] }
const isTool = (part: { type: string }): part is ToolPart => part.type === "tool"

const patchedPaths = (patch: unknown) => typeof patch === "string" ? [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(match => match[1]!.trim()) : []
const text = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : ""
export const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
const file = (input: Input) => fileName(text(input.path ?? input.filePath))
/** A one-line script says little to a reader, so only the program that runs it is named. */
const program = (command: string) => command.replace(/^(?:\w+=\S+\s+)+/, "").replace(/\s+(?:-c|-e|-Command|--eval)\s+["'].*$/i, "").replace(/\s*<<-?\s*['"]?\w+.*$/, "")
const isPicture = (path: string) => /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(path)
function describe(name: string, input: Input): { verb: Verb; what: string } {
  switch (name) {
    case "read": return { verb: isPicture(file(input)) ? "look" : "read", what: file(input) }
    case "glob": return { verb: "find", what: text(input.pattern) }
    case "grep": return { verb: "search", what: text(input.pattern) }
    case "edit": return { verb: "change", what: file(input) }
    case "patch": return { verb: "change", what: patchedPaths(input.patchText).map(fileName).join(", ") }
    case "write": return { verb: "write", what: file(input) }
    case "shell": return { verb: "run", what: text(input.description) || program(text(input.command)) }
    case "webfetch": return { verb: "page", what: text(input.url).replace(/^https?:\/\/(www\.)?/, "").replace(/[/?#].*$/, "") }
    case "websearch": return { verb: "web", what: text(input.query) }
    case "question": return { verb: "ask", what: "" }
    case "skill": return { verb: "skill", what: text(input.id) }
    case "subagent": return { verb: "delegate", what: text(input.description) || text(input.agent) }
    case "generate_image": return { verb: "draw", what: "" }
    default: return name.startsWith("browser") ? { verb: "browser", what: "" } : { verb: "tool", what: name.replaceAll("_", " ") }
  }
}
export function parseSteps(input: unknown): Step[] | undefined {
  const list = (input as { todos?: unknown } | null)?.todos
  if (!Array.isArray(list)) return
  const steps = list.flatMap((item: { content?: unknown; status?: unknown } | null): Step[] => {
    const title = text(item?.content)
    return title && item!.status !== "cancelled" ? [{ title, state: item!.status === "completed" ? "done" : item!.status === "in_progress" ? "active" : "pending" }] : []
  })
  // A dropped plan is an empty list, which replaces the old one; nonsense is no list at all.
  return steps.length || (list.length && list.every(item => item?.status === "cancelled")) ? steps : undefined
}
const stepsOf = (part: { type: string }) => isTool(part) && part.name === stepsTool.name && part.state.status !== "error" ? parseSteps(part.state.input) : undefined
/** The newest list in a conversation, if some of it is still open. */
export function openSteps(messages: readonly Message[]): Step[] | undefined {
  for (let index = messages.length - 1; index >= 0; index--) for (const part of [...messages[index]!.content ?? []].reverse()) {
    const steps = stepsOf(part)
    if (steps) return steps.some(step => step.state !== "done") ? steps : undefined
  }
}
function picturesOf(message: string, part: ToolPart): Picture[] {
  return (part.state.content ?? []).flatMap((item, index) => {
    if (item.type !== "file" || !item.mime?.startsWith("image/")) return []
    const path = item.name || text((part.state.input as Input | null)?.path)
    return [{ id: `${message}/${part.id}/${index}`, name: fileName(path), path, message, part: part.id, index }]
  })
}
/** The newest pictures of a conversation, whether the user sent them or the agent looked at them. The same file counts once. */
export function recentPictures(messages: readonly Message[], count: number): Picture[] {
  const found: Picture[] = []
  for (const message of [...messages].reverse()) {
    const attached = (message.files ?? []).flatMap((file, index) => file.mime.startsWith("image/") ? [{ id: `${message.id}//${index}`, name: fileName(file.name ?? ""), path: file.name ?? "", message: message.id, part: "", index }] : [])
    const seen = (message.content ?? []).flatMap(part => isTool(part) ? picturesOf(message.id, part) : [])
    for (const picture of [...attached, ...seen].reverse()) if (!picture.path || !found.some(other => other.path === picture.path)) found.push(picture)
    if (found.length >= count) break
  }
  return found.slice(0, count).reverse()
}
/** Files the agent edited, newest first, relative to the folder of the conversation. */
export function changedPaths(messages: readonly Message[], directory: string): string[] {
  const slashes = (path: string) => path.replaceAll("\\", "/"), base = `${slashes(directory).replace(/\/$/, "")}/`
  const paths = messages.flatMap(message => (message.content ?? []).flatMap(part => {
    if (!isTool(part) || part.state.status !== "completed") return []
    const input = (part.state.input ?? {}) as Input
    const found = part.name === "patch" ? patchedPaths(input.patchText) : part.name === "edit" || part.name === "write" ? [text(input.path ?? input.filePath)] : []
    return found.filter(Boolean).map(path => { const plain = slashes(path); return plain.toLowerCase().startsWith(base.toLowerCase()) ? plain.slice(base.length) : plain })
  }))
  return [...new Set(paths.reverse())]
}
/** Everything since the user's last message. */
export function readTurn(messages: readonly Message[], running: boolean): Turn {
  const turn: Turn = { actions: [], pictures: [] }
  for (const message of messages) for (const part of message.content ?? []) {
    if (!isTool(part)) continue
    if (part.name === stepsTool.name) { turn.steps = stepsOf(part) ?? turn.steps; continue }
    const { status, input } = part.state
    // Until the model has written a whole call, OpenCode only tells which tool it is for.
    const known = (typeof input === "object" && input || {}) as Input
    turn.actions.push({ id: part.id, ...describe(part.name, known), state: status === "completed" ? "done" : status === "error" || !running ? "failed" : "running" })
    turn.pictures.push(...picturesOf(message.id, part))
  }
  const last = messages.findLast(message => message.type === "assistant")
  if (running && !turn.actions.some(action => action.state === "running")) turn.mood = last && !last.time.completed && (last.content?.at(-1) as { type: string; text?: string } | undefined)?.text?.trim() && last.content?.at(-1)?.type === "text" ? "writing" : "thinking"
  return turn
}
export interface Line { verb: Verb; what: string[]; state: Action["state"] }
/** The last few things in order, with neighbours of the same kind on one line: "Read a.ts, b.ts". */
export function trail(actions: readonly Action[], count: number): Line[] {
  const lines: Line[] = []
  for (const { verb, what, state } of actions) {
    const last = lines.at(-1)
    if (last && last.verb === verb && last.state === state && state !== "running") { if (what && !last.what.includes(what)) last.what.push(what) }
    else lines.push({ verb, what: what ? [what] : [], state })
  }
  return lines.slice(-count)
}
/** Keeps the active step in view when the list is longer than the space for it. */
export function visibleSteps(steps: readonly Step[], room: number): { before: number; shown: readonly Step[]; after: number } {
  if (steps.length <= room) return { before: 0, shown: steps, after: 0 }
  const active = steps.findIndex(step => step.state !== "done")
  const size = Math.max(1, room - 2) // a line above and below says how many are hidden
  const before = Math.max(0, Math.min(active < 0 ? steps.length : active - 1, steps.length - size))
  return { before, shown: steps.slice(before, before + size), after: steps.length - before - size }
}
/** The bytes of a picture inside a complete message. */
export function pictureBytes(message: Message, picture: Picture): Uint8Array | undefined {
  const part = message.content?.find((part): part is ToolPart => isTool(part) && part.id === picture.part)
  const data = !picture.part ? message.files?.[picture.index]?.data : part?.state.content?.[picture.index]?.uri?.replace(/^data:[^,]*,/, "")
  return data ? new Uint8Array(Buffer.from(data, "base64")) : undefined
}
/** Cuts at the end with an ellipsis, so a long command never pushes the rest off the screen. */
export const clip = (value: string, width: number) => { const letters = [...value]; return letters.length <= width ? value : `${letters.slice(0, Math.max(0, width - 1)).join("")}…` }
/** Cuts at the beginning, because the end of a path says which file it is. */
export const clipStart = (value: string, width: number) => { const letters = [...value]; return letters.length <= width ? value : `…${letters.slice(letters.length - Math.max(0, width - 1)).join("")}` }
export function elapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}
/** Calls since the model last sent its list, and the number at which it is reminded. */
export interface Pace { calls: number; remindAt: number }
/** What to add to the result of a call, so that the list the user sees stays true. */
export function remind(pace: Map<string, Pace>, sessionID: string, tool: string): string | undefined {
  if (tool === stepsTool.name) { pace.set(sessionID, { calls: 0, remindAt: 3 }); return }
  const changes = tool === "edit" || tool === "write" || tool === "patch"
  const known = pace.get(sessionID)
  if (!known) {
    if (!changes) return
    pace.set(sessionID, { calls: 0, remindAt: Infinity })
    return stepsReminder
  }
  // OpenCode prints what a command returns, but not what these return.
  if (++known.calls < known.remindAt || !(changes || tool === "read" || tool === "glob" || tool === "grep")) return
  known.remindAt = known.calls * 3
  return updateReminder
}
/** What the model hears back after it updates the list. */
export function stepsReply(steps: readonly Step[] | undefined): string {
  if (!steps) return "Nothing to show. Send at least one step with a title."
  if (!steps.length) return "The list is cleared."
  if (steps.every(step => step.state === "done")) return "Shown. All steps are done: finish with a short summary for the user, what changed and how to check it."
  return steps.some(step => step.state === "active") ? "Shown." : "Shown. Mark the step you are working on as in_progress."
}
/** OpenCode's side panel always has 42 columns. This one takes three tenths of a wider window, and the conversation the rest. */
export const panelWidth = (terminal: number) => Math.max(42, Math.min(80, Math.round(terminal * 0.3)))
/** 9,440 → "9.4", 128,000 → "128". */
export const thousands = (tokens: number, language: string) => (tokens / 1000).toLocaleString(language, { maximumFractionDigits: tokens < 99_950 ? 1 : 0, useGrouping: false })
