/** One thing the agent did, with all of what came of it. */
export interface Step { id: string; message: string; kind: "command" | "read" | "folder" | "search" | "edit" | "picture" | "other"; name: string; text: string; /** The text is longer than what is sent at first. */ cut?: boolean; command?: string; add?: number; del?: number; state: "running" | "done" | "failed"; /** The size of a picture's data. */ size?: number; /** How many places a search found. */ found?: number }
/** What was said, by the person or by the agent, and everything done until the next words. */
export interface Part { id: string; who: "you" | "agent"; text: string; steps: Step[] }

type Item = { type: string; mime?: string; uri?: string; text?: string }
type Content = { type: string; id?: string; name?: string; text?: string; state?: { status: string; input?: Record<string, unknown>; content?: readonly Item[]; error?: { message?: string }; metadata?: { exit?: number; files?: readonly { file?: string; patch?: string; additions?: number; deletions?: number }[] } } }
export interface Message { id: string; type: string; text?: string; content?: readonly Content[] }

/** The app keeps only so much text of a mod in memory: a step starts with this much, the whole of it is brought when asked for. */
export const START = 6000
const pictureOf = (part: Content) => part.state?.content?.find(item => item.type === "file" && item.mime?.startsWith("image/") && item.uri)
const said = (value: unknown) => typeof value === "string" ? value : ""

/** Paths inside the project without the way to it. */
export function shorten(text: string, folder: string) {
  const plain = folder.replace(/[\\/]+$/, ""); if (!plain) return text
  return [plain.replaceAll("/", "\\") + "\\", plain.replaceAll("\\", "/") + "/"].reduce((left, start) => left.replaceAll(start, ""), text)
}
function step(message: string, part: Content, folder: string, whole: boolean): Step {
  const { state, name = "" } = part, input = state?.input ?? {}, file = state?.metadata?.files?.[0], picture = pictureOf(part), exit = state?.metadata?.exit
  const base = { id: said(part.id), message, state: state?.status === "error" || exit ? "failed" as const : state?.status === "completed" ? "done" as const : "running" as const }
  const answer = shorten((state?.content ?? []).flatMap(item => item.type === "text" && item.text ? [item.text] : []).join("\n") || state?.error?.message || "", folder).trimEnd()
  const long = (text: string) => whole || text.length <= START ? { text } : { text: text.slice(0, START), cut: true }
  const path = shorten(said(input.path) || said(input.filePath), folder).replaceAll("\\", "/")
  if (picture) return { ...base, kind: "picture", name: path || said(name), text: "", size: picture.uri!.length }
  if (file?.patch) return { ...base, kind: "edit", name: shorten(said(file.file) || path, folder).replaceAll("\\", "/"), ...long(file.patch), add: file.additions ?? 0, del: file.deletions ?? 0 }
  if (name === "shell") return { ...base, kind: "command", name: "", command: said(input.command), ...long(answer) }
  if (name === "read") { const listing = /^Read directory /.test(answer); return { ...base, kind: listing ? "folder" : "read", name: listing ? path.split("/").filter(Boolean).at(-1) ?? path : path, ...long(answer.replace(/^Read (file|directory) .*\n?/, "").split("\n").map(line => line.replace(/^\d+: ?/, "")).join("\n")) } }
  if (name === "grep" || name === "glob") {
    const list = /^No (files|matches) found/.test(answer) ? "" : answer.replace(/^Found \d+ .*\n/, "").replace(/\n\s*\n/g, "\n")
    return { ...base, kind: "search", name: said(input.pattern), ...long(list), found: +(/^Found (\d+) /.exec(answer)?.[1] ?? (list ? list.split("\n").length : 0)) }
  }
  return { ...base, kind: "other", name: [name, path || said(input.query) || said(input.url) || said(input.description)].filter(Boolean).join(" "), ...long(answer) }
}
/** The conversation from the last `turns` questions on. The list of steps and questions have a place of their own in the app. */
export function workOf(messages: readonly Message[], folder: string, turns: number): { parts: Part[]; more: boolean } {
  const starts = messages.flatMap((message, index) => message.type === "user" ? [index] : []), from = starts.length > turns ? starts.at(-turns)! : 0, parts: Part[] = []
  for (const message of messages.slice(from)) {
    if (message.type === "user") parts.push({ id: message.id, who: "you", text: message.text ?? "", steps: [] })
    if (message.type !== "assistant") continue
    for (const [index, part] of (message.content ?? []).entries()) {
      if (part.type === "text" && part.text?.trim()) parts.push({ id: `${message.id}:${index}`, who: "agent", text: part.text.trim(), steps: [] })
      if (part.type !== "tool" || part.name === "todowrite" || part.name === "question") continue
      if (!parts.length) parts.push({ id: `${message.id}:start`, who: "agent", text: "", steps: [] })
      parts.at(-1)!.steps.push(step(message.id, part, folder, false))
    }
  }
  return { parts, more: from > 0 }
}
/** All of one step: its text, or its picture. */
export function detailOf(messages: readonly Message[], folder: string, message: string, id: string): { text: string; picture?: string } | undefined {
  const part = messages.find(item => item.id === message)?.content?.find(item => item.type === "tool" && item.id === id)
  if (!part) return
  const picture = pictureOf(part)?.uri
  return picture ? { text: "", picture } : { text: step(message, part, folder, true).text }
}
