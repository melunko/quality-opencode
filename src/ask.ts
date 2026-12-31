import type { AgentEditor } from "@opencode/plugin/promise/agent"
import { fenceRule } from "./prompts.ts"

/** The app shows the id in its list, not the name. */
export const askAgent = "ask"
/** The one tool of Ask mode. A list of what is allowed, because every MCP server and mod adds tools of its own. */
export const askTool = "question"
export const askRefusal = "Ask mode only talks. The user can switch to Build for work."
const instructions = `You are in Ask mode: the user wants an answer, not work. Your only tool is ${askTool}, so answer from this conversation and what you know, and say so when that is not enough. Ask when the answer depends on something only the user knows. When they want something looked up in the project, built or changed, tell them to switch to Build. ${fenceRule}`

const description = "Only talks: thinks, answers and asks. Reads, changes and runs nothing."

/** Somebody has an agent called "ask" of their own: the user's configuration is laid over what mods add. */
export const isTheirs = (agent: { description?: string; system?: unknown }) => agent.description !== description || !!agent.system
/** Adds Ask beside Build and Plan. */
export function addAsk(editor: AgentEditor): void {
  editor.update(askAgent, agent => {
    agent.name = "Ask" as typeof agent.name
    agent.description = description
    agent.mode = "primary"
    agent.instructions = instructions
    agent.permissions = [{ action: "*", resource: "*", effect: "deny" }, { action: askTool, resource: "*", effect: "allow" }]
  })
}
