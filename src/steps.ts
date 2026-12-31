/** The agent's checklist, read from the calls in a conversation. */
import { stepsTool } from "./prompts.ts"

export interface Step { title: string; state: "pending" | "active" | "done" }
interface ToolPart { type: "tool"; name: string; state: { status: string; input: unknown } }
export interface Message { content?: readonly ({ type: string } | ToolPart)[] }
const isTool = (part: { type: string }): part is ToolPart => part.type === "tool"
const text = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : ""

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
export function stepsReply(steps: readonly Step[] | undefined): string {
  if (!steps) return "Nothing to show. Send at least one step with a title."
  if (!steps.length) return "The list is cleared."
  if (steps.every(step => step.state === "done")) return "Shown. All steps are done: finish with a short summary for the user: what changed, what you saw working, and what only they can confirm. Do not call that last part fixed."
  return steps.some(step => step.state === "active") ? "Shown." : "Shown. Mark the step you are working on as in_progress."
}
