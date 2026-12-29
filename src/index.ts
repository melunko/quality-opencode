import { Plugin } from "@opencode/plugin"
import { build, offerFor } from "./after.ts"
import { danger, type Danger } from "./guard.ts"
import { translator } from "./i18n.ts"
import { parseSteps, remind, stepsReply, type Pace } from "./steps.ts"
import { askInstruction, improvePrompt, liveInstruction, nextPrompt, parseNext, recapPrompt, stepsTool } from "./prompts.ts"
import { QualityRPC } from "./rpc.ts"
import { normalize, type Settings } from "./settings.ts"

type Model = { providerID: string; id: string; variant?: string }
export default Plugin.define({
  id: "quality-opencode",
  async setup(ctx) {
    let settings: Settings
    // Every open folder has its own instance of this plugin and all share one storage, so read before deciding anything.
    const load = async () => { settings = normalize(await ctx.storage.get("settings")) }
    await load()
    const answer = (request: { error: (code: "operation_failed", message: string, data: {}) => any }, run: () => Promise<{ text: string }>) =>
      run().then(({ text }) => ({ text: text.trim() }), error => request.error("operation_failed", error?.message || "Failed", {}))

    // Subagents get their task from another agent and cannot be answered by the user.
    const subagents = new Map<string, boolean>()
    /** Conversations whose model was told to publish its steps. */
    const guided = new Set<string>()
    await ctx.session.hook("context", async event => {
      await load()
      const agent = event.agent
      if (!subagents.has(agent)) subagents.set(agent, await ctx.agent.get({ agentID: agent }).then(reply => reply.data.mode === "subagent", () => false))
      const direct = !subagents.get(agent)
      const instruction = askInstruction(settings.ask)
      if (direct && instruction && "question" in event.tools) event.system.push({ type: "text", text: instruction })
      // A plan is the result of planning, so the planner needs no list of its own.
      if (direct && settings.live && agent !== "plan" && stepsTool.name in event.tools) {
        guided.add(event.sessionID)
        event.system.push({ type: "text", text: liveInstruction })
      } else {
        guided.delete(event.sessionID)
        if (ours) delete event.tools[stepsTool.name]
      }
    })
    let ours = false
    const pace = new Map<string, Pace>()
    await ctx.session.hook("prompt", event => { pace.delete(event.sessionID) })
    // The list lives in the conversation itself: OpenCode draws it from the call, so there is nothing to store.
    // OpenCode has the same tool behind experimental.todo; whoever switched that on keeps the original.
    await ctx.tool.transform(editor => {
      ours = !editor.get(stepsTool.name)
      if (ours) editor.add({ ...stepsTool, options: { codemode: false }, execute: async input => ({ content: stepsReply(parseSteps(input)) }) })
    })
    // Turns "allow" into a question. A rule that denies stays, one that asks anyway gets the reason added.
    // OpenCode asks about each part of a pipeline by itself, so the whole line is judged when the call begins.
    const risky = new Map<string, Danger>()
    await ctx.permission.hook("evaluate", async event => {
      if (event.effect === "deny" || event.action !== "shell") return
      const found = (event.source && risky.get(event.source.id)) ?? event.resources.map(resource => danger(resource)).find(Boolean)
      if (!found) return
      await load()
      if (!settings.guard) return
      event.effect = "ask"
      event.message ??= translator(settings.language)(`danger.${found}`)
    })
    await ctx.tool.hook("execute.before", event => {
      const line = event.tool === "shell" && (event.input as { command?: unknown } | null)?.command
      const found = typeof line === "string" && danger(line)
      if (found) risky.set(event.id, found)
    })
    await ctx.tool.hook("execute.after", event => {
      risky.delete(event.id)
      if (guided.has(event.sessionID) && event.status === "completed") {
        const note = remind(pace, event.sessionID, event.tool)
        const { content } = event.result
        if (note) event.result = { ...event.result, content: [...typeof content === "string" ? [{ type: "text" as const, text: content }] : content ?? [], { type: "text", text: note }] }
      }
    })
    await ctx.rpc.register(QualityRPC, {
      settings: async (value, request) => {
        const { change } = value as { change?: Partial<Settings> }
        try {
          await load()
          if (change) { settings = normalize({ ...settings, ...change }); await ctx.storage.set("settings", { ...settings }) }
          return { settings: { ...settings } }
        } catch (error) { return request.error("operation_failed", error instanceof Error ? error.message : "Failed", {}) }
      },
      offer: async (value, request) => {
        const { sessionID, failed } = value as { sessionID: string; failed?: boolean }
        try { await load(); const offer = await offerFor(ctx.session, settings, sessionID, !!failed); return offer ? { offer: { ...offer } } : {} }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      build: async (value, request) => {
        const t = translator(settings.language)
        try { const sessionID = await build(ctx.session, value as { sessionID: string; messageID: string; fresh: boolean }, { here: t("buildText"), fresh: t("buildFreshText") }); return sessionID ? { sessionID } : {} }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      improve: (value, request) => { const { text, model } = value as { text: string; model?: Model }; return answer(request, () => ctx.experimental.generate.text({ prompt: improvePrompt(text), model }, { signal: request.signal })) },
      next: async (value, request) => {
        const { asked, answered, model } = value as { asked: string; answered: string; model?: Model }
        try { return { ideas: parseNext((await ctx.experimental.generate.text({ prompt: nextPrompt(asked, answered), model }, { signal: request.signal })).text) } }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      recap: (value, request) => { const { sessionID } = value as { sessionID: string }; return answer(request, () => ctx.session.generate({ sessionID, prompt: recapPrompt }, { signal: request.signal })) },
    })
  },
})
