import { existsSync } from "node:fs"
import path from "node:path"
import type { Plugin } from "@opencode/plugin"
import { askAgent } from "./ask.ts"
import { openSteps, type Message } from "./steps.ts"
import { looksLikePlan } from "./prompts.ts"
import type { Settings } from "./settings.ts"

type Session = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]["session"]
/** What the window offers after a turn. Steps are keys of its texts; "see" opens the changes. */
export interface Offer { messageID: string; plan: boolean; /** Ask mode, which can carry nothing out. */ talk?: boolean; steps: string[]; asked: string; answered: string; model?: { providerID: string; id: string } }

const versioned = (directory: string): boolean => existsSync(path.join(directory, ".git")) || path.dirname(directory) !== directory && versioned(path.dirname(directory))
const textOf = (message: { content: readonly { type: string }[] }) => message.content.flatMap(part => part.type === "text" ? [(part as unknown as { text: string }).text] : []).join("\n")

/** A finished plan gets buttons, everything else gets next steps. */
export async function offerFor(session: Session, settings: Settings, sessionID: string, failed: boolean): Promise<Offer | undefined> {
  const [info, messages] = await Promise.all([session.get({ sessionID } as never), session.context({ sessionID } as never)])
  const start = messages.findLastIndex(message => message.type === "user"), turn = messages.slice(start + 1).filter(message => message.type === "assistant"), last = turn.at(-1)
  if (info.parentID || start < 0 || !last || (await session.form.list({ sessionID } as never)).length) return
  const answered = textOf(last)
  const base = { messageID: last.id as string, plan: false, asked: (messages[start] as { text?: string }).text ?? "", answered, model: { providerID: last.model.providerID as string, id: last.model.id as string } }
  if (!failed && last.agent === "plan" && settings.plan && looksLikePlan(answered)) return { ...base, plan: true, steps: [] }
  if (settings.next === "off") return
  const edited = turn.some(message => message.content.some(part => part.type === "tool" && ["edit", "write", "patch"].includes(part.name)))
  const works = last.agent !== askAgent
  const unfinished = works && settings.live && openSteps(messages as unknown as Message[]) ? ["finish"] : []
  const question = works && last.agent !== "plan" && (answered.trim().split(/\n\s*\n/).at(-1) ?? "").includes("?")
  return { ...base, ...(works ? {} : { talk: true }), steps: [...unfinished, ...failed ? ["again", "why"] : edited ? ["see", "test", ...versioned(info.location.directory) ? ["commit"] : []] : question ? ["doIt", "simpler"] : ["simpler"]].slice(0, 3) }
}
/** Starts building an approved plan, here or in a new conversation. Undefined when the conversation has moved on since. */
export async function build(session: Session, input: { sessionID: string; messageID: string; fresh: boolean }, texts: { here: string; fresh: string }): Promise<string | undefined> {
  const messages = await session.context({ sessionID: input.sessionID } as never)
  const last = messages.findLast(message => message.type === "user" || message.type === "assistant")
  if (last?.type !== "assistant" || last.id !== input.messageID) return
  if (!input.fresh) {
    await session.switchAgent({ sessionID: input.sessionID, agent: "build" } as never)
    await session.prompt({ sessionID: input.sessionID, text: texts.here } as never)
    return input.sessionID
  }
  const info = await session.get({ sessionID: input.sessionID } as never)
  const next = await session.create({ agent: "build", ...(info.model ? { model: info.model } : {}), location: { directory: info.location.directory } } as never)
  await session.prompt({ sessionID: next.id, text: `${texts.fresh}\n\n${textOf(last)}` } as never)
  return next.id
}
