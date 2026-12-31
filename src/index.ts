import { Plugin } from "@opencode/plugin"
import type { SessionContext } from "@opencode/plugin/promise/session"
import { build, offerFor } from "./after.ts"
import { addField, aloud } from "./aloud.ts"
import { addAsk, isTheirs, askAgent, askRefusal, askTool } from "./ask.ts"
import { findGit, GitProblem, repository, type Action } from "./git.ts"
import { danger, type Danger } from "./guard.ts"
import { translator } from "./i18n.ts"
import { addNotes, type Sent } from "./notes.ts"
import { improvePrompt, nextPrompt, parseNext, recapPrompt, stepsTool, talkInstruction } from "./prompts.ts"
import { QualityRPC } from "./rpc.ts"
import { normalize, type Settings } from "./settings.ts"
import { parseSteps, stepsReply } from "./steps.ts"
import { whole } from "./whole.ts"
import { detailOf, workOf, type Message } from "./work.ts"

type Model = { providerID: string; id: string; variant?: string }
export default Plugin.define({
  id: "quality-opencode",
  async setup(ctx) {
    let settings: Settings
    // Every open folder has its own instance of this plugin and all share one storage, so read before deciding anything.
    const load = async () => { settings = normalize(await ctx.storage.get("settings")) }
    await load()
    let askMode = settings!.askMode, theirs = false
    await ctx.agent.transform(editor => { if (askMode) addAsk(editor) })
    /** The list of agents is made once, so it has to be made again after the switch, also when that happened in another folder. */
    const refresh = async () => {
      await load()
      // Their own agent only shows after the start, and then stays as they made it.
      if (askMode && !theirs) theirs = await ctx.agent.get({ agentID: askAgent }).then(({ data }) => isTheirs(data), () => false)
      const wanted = settings.askMode && !theirs
      if (askMode === wanted) return
      askMode = wanted
      await ctx.agent.reload()
    }
    await ctx.session.hook("prompt", refresh)
    const answer = (request: { error: (code: "operation_failed", message: string, data: {}) => any }, run: () => Promise<{ text: string }>) =>
      run().then(({ text }) => ({ text: text.trim() }), error => request.error("operation_failed", error?.message || "Failed", {}))

    // Subagents get their task from another agent and cannot be answered by the user.
    const subagents = new Map<string, boolean>()
    const full = (model: Model) => `${model.providerID}/${model.id}`
    /** Models whose answers do not come as chat completions, the only format a note can be read out of. */
    const unreadable = new Set<string>()
    /** DeepSeek says nothing beside its calls, however often it is asked. It is known by its name: another silent model, Nemotron 3 Ultra, ignored the field for a note as well. */
    const isMute = (model: Model) => /deepseek/i.test(model.id) && !unreadable.has(full(model))
    /** What every request about a conversation has in common. It is the same for planning, building and the summary, or the model would read the whole conversation again at full price. */
    const prepare = async (event: SessionContext, working = false): Promise<void> => {
      const { agent } = event
      // Without tools there is no work to talk about, so the rest does not concern it. The user's configuration may allow it more than ask.ts does.
      if (askMode && agent === askAgent) { for (const name of Object.keys(event.tools)) if (name !== askTool) delete event.tools[name]; return }
      await load()
      if (!subagents.has(agent)) subagents.set(agent, await ctx.agent.get({ agentID: agent }).then(reply => reply.data.mode === "subagent", () => false))
      const direct = !subagents.get(agent)
      if (ours && !(direct && settings.live)) delete event.tools[stepsTool.name]
      if (!direct) return
      const mute = isMute(event.model)
      const instruction = talkInstruction(settings, { question: "question" in event.tools, steps: stepsTool.name in event.tools }, mute)
      if (instruction) event.system.push({ type: "text", text: instruction })
      if (settings.notes && mute) addField(event.tools as never)
      const people = (await ctx.session.context({ sessionID: event.sessionID }).catch(() => [])).filter(({ type }) => type === "user").map(({ id }) => id as string)
      if (addNotes(event.messages as unknown as Sent[], settings, { people: new Set(people), question: "question" in event.tools, steps: stepsTool.name in event.tools, mute, working })) due.add(event.sessionID)
    }
    /** Conversations whose next answer carries a note for the user. */
    const due = new Set<string>()
    await ctx.session.hook("context", event => prepare(event, true))
    for (const kind of ["compaction", "generate"] as const) await ctx.session.hook(kind, event => prepare(event))
    await ctx.session.hook("http.response", event => {
      const { response } = event
      if (event.kind !== "primary" || !response.ok || !response.body) return
      const chat = /\/chat\/completions\b/.test(event.request.url) && /event-stream/.test(response.headers.get("content-type") ?? "")
      if (!chat) unreadable.add(full(event.model))
      const asked = due.delete(event.sessionID)
      if (!chat) return
      const body = whole(response.body as never)
      event.response = new Response((asked ? aloud(body) : body) as never, response)
    })
    let ours = false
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
      if (askMode && event.agent === askAgent && event.tool !== askTool) throw new Error(askRefusal)
      const line = event.tool === "shell" && (event.input as { command?: unknown } | null)?.command
      const found = typeof line === "string" && danger(line)
      if (found) risky.set(event.id, found)
    })
    await ctx.tool.hook("execute.after", event => { risky.delete(event.id) })
    // The GitHub panel. What went wrong is an answer too: the window has the words for it.
    const { directory } = ctx.location
    let git: ReturnType<typeof repository> | undefined
    const inGit = async (run: (git: ReturnType<typeof repository>) => Promise<object>) => {
      try {
        const program = git ? "" : await findGit(directory)
        if (!git && !program) throw new GitProblem("noGit")
        return await run(git ??= repository(program!, directory))
      } catch (error) { return { problem: error instanceof GitProblem ? error.problem : "failed", detail: error instanceof Error ? error.message : "" } }
    }
    await ctx.rpc.register(QualityRPC, {
      git: value => { const { count, branch, look } = value as { count?: number; branch?: string; look?: boolean }; return inGit(async git => { if (look) await git.look().catch(() => {}); return { state: { ...await git.state(count, branch) } } }) },
      gitDo: value => { const { action, name } = value as { action: Action; name?: string }; return inGit(async git => { const branch = await git.act(action, name); return branch ? { branch } : {} }) },
      settings: async (value, request) => {
        const { change } = value as { change?: Partial<Settings> }
        try {
          await load()
          if (change) await ctx.storage.set("settings", { ...normalize({ ...settings, ...change }) })
          await refresh()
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
      work: async (value, request) => {
        const { sessionID, turns } = value as { sessionID: string; turns: number }
        try { const [info, messages] = await Promise.all([ctx.session.get({ sessionID } as never), ctx.session.context({ sessionID } as never)]); return { ...workOf(messages as unknown as Message[], info.location.directory, turns) } as never }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      detail: async (value, request) => {
        const { sessionID, message, id } = value as { sessionID: string; message: string; id: string }
        try { const [info, messages] = await Promise.all([ctx.session.get({ sessionID } as never), ctx.session.context({ sessionID } as never)]); return { ...detailOf(messages as unknown as Message[], info.location.directory, message, id) } }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      improve: (value, request) => { const { text, model } = value as { text: string; model?: Model }; return answer(request, () => ctx.experimental.generate.text({ prompt: improvePrompt(text), model }, { signal: request.signal })) },
      next: async (value, request) => {
        const { asked, answered, talk, model } = value as { asked: string; answered: string; talk?: boolean; model?: Model }
        try { return { ideas: parseNext((await ctx.experimental.generate.text({ prompt: nextPrompt(asked, answered, talk), model }, { signal: request.signal })).text) } }
        catch (error) { return request.error("operation_failed", (error as Error)?.message || "Failed", {}) }
      },
      recap: (value, request) => { const { sessionID } = value as { sessionID: string }; return answer(request, () => ctx.session.generate({ sessionID, prompt: recapPrompt }, { signal: request.signal })) },
    })
  },
})
