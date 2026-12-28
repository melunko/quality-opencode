import { Plugin } from "@opencode/plugin"
import { danger } from "./guard.ts"
import { locale, translator } from "./i18n.ts"
import { askInstruction, improvePrompt, nextPrompt, recapPrompt } from "./prompts.ts"
import { QuestionImages, type ImageInput } from "./questions/images.ts"
import { QualityRPC } from "./rpc.ts"
import { normalize, type Settings } from "./settings.ts"

type Model = { providerID: string; id: string; variant?: string }
export default Plugin.define({
  id: "quality-opencode",
  async setup(ctx) {
    let settings: Settings = normalize(await ctx.storage.get("settings"))
    const answer = (request: { error: (code: "operation_failed", message: string, data: {}) => any }, run: () => Promise<{ text: string }>) =>
      run().then(({ text }) => ({ text: text.trim() }), error => request.error("operation_failed", error?.message || "Failed", {}))

    // Subagents get their task from another agent and cannot be answered by the user.
    const subagents = new Map<string, boolean>()
    await ctx.session.hook("context", async event => {
      const instruction = askInstruction(settings.ask)
      if (!instruction || !event.tools || !("question" in event.tools)) return
      const agent = event.agent
      if (!subagents.has(agent)) subagents.set(agent, await ctx.agent.get({ agentID: agent }).then(reply => reply.data.mode === "subagent", () => false))
      if (!subagents.get(agent)) event.system.push({ type: "text", text: instruction })
    })
    // Only ever turns "allow" into a question. Rules that ask or deny stay as the user wrote them.
    await ctx.permission.hook("evaluate", event => {
      if (!settings.guard || event.effect !== "allow" || event.action !== "shell") return
      const found = event.resources.map(danger).find(Boolean)
      if (!found) return
      event.effect = "ask"
      event.message = translator(locale(settings.ui))(`danger.${found}`)
    })
    // Pictures attached to an answer wait in memory and join the result of that one question.
    const pictures = new QuestionImages()
    const closing = new AbortController()
    void (async () => {
      for await (const event of ctx.event.subscribe({ signal: closing.signal })) {
        if (event.type === "form.created") pictures.register(event.data.form)
        if (event.type === "form.replied") pictures.settle({ sessionID: event.data.sessionID, formID: event.data.id })
        if (event.type === "form.cancelled") pictures.cancel({ sessionID: event.data.sessionID, formID: event.data.id })
        if (event.type === "session.execution.interrupted" || event.type === "session.deleted") pictures.endSession(event.data.sessionID)
      }
    })().catch(() => pictures.clear())
    // Hooks leave permission checks and the form itself to OpenCode's own question tool.
    await ctx.tool.hook("execute.before", event => { if (event.tool === "question") pictures.begin(event) })
    await ctx.tool.hook("execute.after", event => {
      if (event.tool !== "question") return
      try { if (event.status === "completed") event.result = pictures.finish(event, event.result) } finally { pictures.end(event) }
    })
    type Target = { sessionID: string; formID: string }
    const picture = async (request: { error: (code: "operation_failed", message: string, data: {}) => any }, run: () => unknown) => {
      try { return run() as any } catch (error) { return request.error("operation_failed", error instanceof Error ? error.message : "Failed", {}) }
    }
    await ctx.rpc.register(QualityRPC, {
      pictureList: (value, request) => picture(request, () => pictures.list(pictures.find(value as Target))),
      pictureAdd: (value, request) => picture(request, () => pictures.add(pictures.find(value as Target), (value as { image: ImageInput }).image)),
      pictureRemove: (value, request) => picture(request, () => pictures.remove(pictures.find(value as Target), (value as { id: string }).id)),
      settings: async (value, request) => {
        const { change } = value as { change?: Partial<Settings> }
        try {
          if (change) { settings = normalize({ ...settings, ...change }); await ctx.storage.set("settings", { ...settings }) }
          return { settings: { ...settings } }
        } catch (error) { return request.error("operation_failed", error instanceof Error ? error.message : "Failed", {}) }
      },
      improve: (value, request) => { const { text, model } = value as { text: string; model?: Model }; return answer(request, () => ctx.experimental.generate.text({ prompt: improvePrompt(text), model }, { signal: request.signal })) },
      next: (value, request) => { const { asked, answered, model } = value as { asked: string; answered: string; model?: Model }; return answer(request, () => ctx.experimental.generate.text({ prompt: nextPrompt(asked, answered), model }, { signal: request.signal })) },
      recap: (value, request) => { const { sessionID } = value as { sessionID: string }; return answer(request, () => ctx.session.generate({ sessionID, prompt: recapPrompt }, { signal: request.signal })) },
    })
    return () => { closing.abort(); pictures.clear() }
  },
})
