import { Plugin } from "@opencode/plugin/tui"
import type { DialogSelectOption } from "@opencode/plugin/tui/context"
import type { TextareaRenderable } from "@opentui/core"
import { createEffect, createSignal, onCleanup, Show } from "solid-js"
import { Cards, ChoiceRow, Pictures, PlanCard, Warning, type Picture, type Action, type Card } from "./components.tsx"
import { dialogs, dialogWidth } from "./dialogs.ts"
import { findEditor, suggest } from "./editor.ts"
import { locale, translator, type Key } from "./i18n.ts"
import { WindowsClipboard } from "./images/clipboard-transport.ts"
import { ImageClipboard } from "./images/image-clipboard.ts"
import { nativeContexts } from "./images/native-prompt.ts"
import { NativePreview } from "./images/preview.ts"
import { ImageClicks, imageMarks, removeImage } from "./images/prompt.ts"
import { registerName } from "./explorer.ts"
import { liveView } from "./live-view.tsx"
import { openSteps, type Message } from "./live.ts"
import { queue } from "./queue.ts"
import { sidePanel } from "./panel.tsx"
import { progressOf, showProgress } from "./progress.ts"
import { typing } from "./typing.ts"
import { looksLikePlan, parseNext } from "./prompts.ts"
import { questionPictures } from "./questions/attach.ts"
import { QualityRPC } from "./rpc.ts"
import { defaults, normalize, type Settings } from "./settings.ts"

export default Plugin.define({
  id: "quality-opencode.tui",
  async setup(ctx) {
    const location = () => ctx.location ?? ctx.data.location.default()
    const rpc = ctx.client.rpc(QualityRPC)
    const [settings, setSettings] = createSignal<Settings>(defaults)
    const sync = async (change?: Partial<Settings>) => { setSettings(normalize((await rpc.settings(change ? { change } : {}, { location: location() }) as { settings: unknown }).settings)) }
    const synced = await sync().then(() => true, () => false) // An older server keeps the defaults; the first change reports the problem.
    const t = (key: Key, values?: Record<string, string>) => translator(locale(settings().ui))(key, values)
    const notify = (message: string, variant: "info" | "success" | "warning" | "error" = "info") => ctx.ui.toast.show({ title: t("title"), message, variant, duration: 4000 })
    const guard = (run: () => unknown) => () => { void Promise.resolve().then(run).catch(error => notify(`${t("failed")}${error?.message ? `: ${error.message}` : ""}`, "error")) }
    const session = () => { const current = ctx.ui.router.current(); return current.type === "session" ? current.sessionID : undefined }
    const settle = () => new Promise(resolve => setTimeout(resolve, 0)) // lets a closing dialog give the focus back
    const model = () => { const current = ctx.ui.model.current(); return current && { providerID: current.providerID, id: current.modelID, ...(current.variant ? { variant: current.variant } : {}) } }
    const shortcut = (id: string) => ctx.keymap.shortcuts(id)[0]
    let disposed = false

    function select<Value>(title: string, options: DialogSelectOption<Value>[], current?: Value) {
      // Hints and keys disappear whole when the window is too narrow for them.
      const columns = dialogWidth(88, ctx.renderer.terminalWidth, settings().wide) - 8
      const fitted = options.map(({ footer, description, ...option }) => {
        const right = footer && option.title.length + footer.length + 1 <= columns ? footer : undefined
        return { ...option, ...(right ? { footer: right } : {}), ...(description && option.title.length + (right?.length ?? 0) + description.length + 4 <= columns ? { description: `· ${description}` } : {}) }
      })
      const answer = ctx.ui.dialog.select({ title, options: fitted, current, placeholder: t("search") })
      ctx.ui.dialog.set({ size: "large", centered: true })
      return answer
    }

    // Improve my message
    let original: { before: string; after: string } | undefined
    async function improve() {
      const editor = findEditor(ctx.renderer)
      const text = editor?.plainText ?? ""
      if (!editor || !text.trim()) return notify(t("nothing"), "warning")
      if (original && original.after === text) { editor.replaceText(original.before); editor.gotoBufferEnd(); original = undefined; return notify(t("restored")) }
      if (editor.extmarks?.getVirtual().length) return notify(t("attachments"), "warning")
      notify(t("improving"))
      const { text: better } = await rpc.improve({ text, model: model() }, { location: location() }) as { text: string }
      if (editor.isDestroyed || editor.plainText !== text) return notify(t("changed"), "warning")
      if (!better) throw new Error()
      editor.replaceText(better); editor.gotoBufferEnd()
      original = { before: text, after: editor.plainText }
      notify(t("improved", { key: "Alt+R" }), "success")
    }
    async function recap() {
      const sessionID = session()
      if (!sessionID) return notify(t("noSession"), "warning")
      notify(t("remembering"))
      const { text } = await rpc.recap({ sessionID }, { location: location() }) as { text: string }
      if (disposed || session() !== sessionID) return
      const shown = ctx.ui.dialog.alert({ title: t("recap"), message: text })
      ctx.ui.dialog.set({ size: "large", centered: true })
      await shown
    }
    async function planFirst() {
      const sessionID = session()
      if (sessionID) await ctx.client.session.switchAgent({ sessionID, agent: "plan" })
      // Without a conversation there is nothing to switch yet, so the picker decides for the next one.
      else ctx.keymap.dispatch("agent.list")
    }

    // F1: everything in plain words
    let open = false
    async function menu() {
      if (open) return
      open = true
      try {
        const builtin = (id: string, title: Key, category: Key) => ({ title: t(title), value: () => ctx.keymap.dispatch(id), category: t(category), footer: shortcut(id) })
        const own = (run: () => unknown, title: Key, category: Key, footer?: string) => ({ title: t(title), value: run, category: t(category), footer })
        const inSession = !!session()
        const known = new Set(ctx.keymap.commands().map(command => command.id))
        const options = [
          ...(inSession ? [own(recap, "recap", "talk", "/recap")] : []),
          builtin("session.new", "newChat", "talk"), builtin("session.list", "oldChat", "talk"),
          ...(inSession ? [builtin("session.undo", "undo", "talk"), ...(settings().queue ? [] : [builtin("session.aside", "aside", "talk")]), builtin("messages.copy", "copy", "talk"), builtin("session.compact", "compact", "talk")] : []),
          own(improve, "improve", "work", "Alt+R"), own(planFirst, "planFirst", "work"), ...(settings().queue && inSession ? [own(() => queued.run(), "queue", "work", "/queue")] : []), builtin("diff.open", "changes", "work"),
          ...(live.pictures().length ? [own(live.show, "seenAll", "work")] : []),
          ...(known.has("session.background") ? [builtin("session.background", "stop", "work")] : []),
          builtin("model.list", "model", "setup"), builtin("provider.connect", "connect", "setup"), builtin("theme.switch", "theme", "setup"),
          own(preferences, "quality", "setup", "/quality"), builtin("command.palette.show", "allKeys", "setup"),
        ]
        const choice = await select<() => unknown>(t("what"), options)
        if (!choice) return
        ctx.ui.dialog.clear()
        await settle()
        open = false
        await choice()
      } finally { open = false }
    }
    async function preferences() {
      let last: keyof Settings | undefined
      await sync().catch(() => {}) // another window may have changed them
      while (!disposed) {
        const current = settings()
        const yes = (value: boolean) => value ? t("on") : t("off")
        const names = { ask: { off: t("askOff"), balanced: t("askBalanced"), always: t("askAlways") }, next: { off: t("nextOff"), simple: t("nextSimple"), ai: t("nextAi") }, ui: { auto: t("automatic"), en: "English", pl: "Polski" } }
        const key: keyof Settings | undefined = await select<keyof Settings>(t("settings"), [
          { title: t("ask"), value: "ask", footer: names.ask[current.ask] }, { title: t("live"), value: "live", footer: yes(current.live) }, { title: t("panel"), value: "panel", footer: yes(current.panel) }, { title: t("planCard"), value: "plan", footer: yes(current.plan) },
          { title: t("nextSteps"), value: "next", footer: names.next[current.next] }, { title: t("guard"), value: "guard", footer: yes(current.guard) },
          { title: t("home"), value: "home", footer: yes(current.home) }, { title: t("images"), value: "images", footer: yes(current.images) }, { title: t("typing"), value: "typing", footer: yes(current.typing) }, { title: t("taskbar"), value: "taskbar", footer: yes(current.taskbar) },
          { title: t("wide"), value: "wide", footer: yes(current.wide) }, { title: t("modelIds"), value: "modelIds", footer: yes(current.modelIds) }, { title: t("queueOn"), value: "queue", footer: yes(current.queue) },
          ...(process.platform === "win32" ? [{ title: t("explorer"), value: "explorer" as const, footer: yes(current.explorer) }] : []), { title: t("ui"), value: "ui", footer: names.ui[current.ui] },
        ], last)
        if (!key) return
        last = key
        if (key === "plan" || key === "live" || key === "guard" || key === "home" || key === "images" || key === "typing" || key === "taskbar" || key === "wide" || key === "modelIds" || key === "queue" || key === "panel") { await sync({ [key]: !current[key] }); continue }
        if (key === "explorer") {
          await registerName(!current.explorer, true)
          await sync({ explorer: !current.explorer })
          if (settings().explorer) notify(t("explorerOn"), "success")
          continue
        }
        const value = await select<string>(t(key === "next" ? "nextSteps" : key), Object.entries(names[key]).map(([value, title]) => ({ title, value, description: value === "ai" ? t("nextAiHint") : undefined })), current[key])
        if (value) await sync({ [key]: value })
      }
    }

    if (synced && settings().explorer) void registerName(true).catch(() => {})
    const live = liveView(ctx, { enabled: () => settings().live, wide: () => settings().wide, session, docked: () => panel.docked(), t })
    const panel = sidePanel(ctx, { enabled: () => settings().panel, session, t, language: () => locale(settings().ui), load: live.load, open: (sessionID, list, first) => { void live.open(sessionID, list, first) } })

    // After a turn: a finished plan gets buttons, everything else gets next steps
    interface Offer { sessionID: string; messageID: string; plan?: string; steps: Action[] }
    const [offer, setOffer] = createSignal<Offer>()
    let revision = 0
    const fill = (text: string) => { if (suggest(ctx.renderer, text)) setOffer(undefined); else notify(t("clearField"), "warning") }
    const step = (key: Key) => ({ label: t(key), run: () => fill(t(key)) })
    async function review(sessionID: string, failed: boolean) {
      const mine = ++revision
      const [info, messages] = await Promise.all([ctx.client.session.get({ sessionID }), ctx.client.session.context({ sessionID })])
      const start = messages.findLastIndex(message => message.type === "user")
      const turn = messages.slice(start + 1).filter(message => message.type === "assistant")
      const last = turn.at(-1)
      if (disposed || mine !== revision || info.parentID || start < 0 || !last) return
      const asked = messages[start]!.type === "user" ? (messages[start] as { text: string }).text : ""
      const text = last.content.filter(part => part.type === "text").map(part => part.text).join("\n")
      const waiting = await ctx.client.session.form.list({ sessionID })
      if (mine !== revision || waiting.length) return
      const base = { sessionID, messageID: last.id }
      if (!failed && last.agent === "plan" && settings().plan && looksLikePlan(text)) return void setOffer({ ...base, plan: text, steps: [] })
      if (settings().next === "off") return
      const edited = turn.some(message => message.content.some(part => part.type === "tool" && ["edit", "write", "patch"].includes(part.name)))
      const repository = !!ctx.data.location.vcs.info(info.location)?.provider // a plain folder has an empty description
      const unfinished = settings().live && openSteps(messages as unknown as Message[]) ? [step("finish")] : []
      const seeChanges: Action = { label: t("see"), run: () => ctx.keymap.dispatch("diff.open") }
      setOffer({ ...base, steps: [...unfinished, ...failed ? [step("again"), step("why")] : edited ? [seeChanges, step("test"), ...(repository ? [step("commit")] : [])] : last.agent !== "plan" && (text.trim().split(/\n\s*\n/).at(-1) ?? "").includes("?") ? [step("doIt"), step("simpler")] : [step("simpler")]].slice(0, 3) })
      if (failed || settings().next !== "ai") return
      const { text: ideas } = await rpc.next({ asked, answered: text, model: last.model as { providerID: string; id: string } }, { location: location() }) as { text: string }
      const steps = parseNext(ideas).map(label => ({ label, run: () => fill(label) }))
      if (mine === revision && offer()?.messageID === last.id && steps.length) setOffer({ ...base, steps: edited ? [seeChanges, ...steps.slice(0, 2)] : steps })
    }
    let starting = false
    async function build(fresh: boolean) {
      const current = offer()
      if (!current?.plan || starting) return
      if (findEditor(ctx.renderer)?.plainText.trim()) return notify(t("clearField"), "warning")
      starting = true
      try {
        const { sessionID } = current
        const messages = await ctx.client.session.context({ sessionID })
        if (messages.findLast(message => message.type === "user" || message.type === "assistant")?.id !== current.messageID) { setOffer(undefined); return notify(t("planChanged"), "warning") }
        const info = await ctx.client.session.get({ sessionID })
        if (fresh) {
          const next = await ctx.client.session.create({ agent: "build", ...(info.model ? { model: info.model } : {}), location: { directory: info.location.directory } })
          await ctx.client.session.prompt({ sessionID: next.id, text: `${t("buildFreshText")}\n\n${current.plan}` })
          ctx.ui.router.navigate({ type: "session", sessionID: next.id })
        } else {
          await ctx.client.session.switchAgent({ sessionID, agent: "build" })
          await ctx.client.session.prompt({ sessionID, text: t("buildText") })
        }
        setOffer(undefined)
        notify(t("planStarted"), "success")
      } finally { starting = false }
    }
    const stopEvents = ctx.data.listen(({ details: event }) => {
      const sessionID = (event.data as { sessionID?: string }).sessionID
      if (!sessionID) return
      if (event.type === "session.execution.started" || event.type === "session.inbox.enqueued") { if (offer()?.sessionID === sessionID) setOffer(undefined); if (session() === sessionID) revision++ }
      if ((event.type === "session.execution.succeeded" || event.type === "session.execution.failed") && session() === sessionID) void review(sessionID, event.type.endsWith("failed")).catch(() => {}) // suggestions are optional
    })

    /** Why a command needs a yes; a request of a subagent is shown in the conversation that started it. */
    const risk = (sessionID: string) => [sessionID, ...ctx.data.session.family(sessionID)].flatMap(id => ctx.data.session.permission.list(id) ?? [])[0]?.message

    // Pictures in the message
    const usable = () => settings().images && ctx.ui.router.current().type !== "plugin" && !["modal", "form"].includes(ctx.keymap.mode.current())
    const preview = new NativePreview(ctx)
    const show = (input: TextareaRenderable, label: string) => { void preview.open(input, label).catch(() => notify(t("pictureFailed"), "error")) }
    const clicks = new ImageClicks(ctx.renderer, { enabled: usable, preview: (input, mark) => show(input, mark.label), error: () => notify(t("pictureFailed"), "error") })
    clicks.start()
    const clipboard = process.platform === "win32" ? new ImageClipboard(ctx, new WindowsClipboard(), { title: t("title"), changed: t("draftChanged"), failed: t("failed") }, () => settings().images) : undefined
    clipboard?.start()
    const [pictures, setPictures] = createSignal<Picture[]>([])
    let drawn = ""
    // The field sends no event when an attachment appears, so look a few times a second and redraw only on a change.
    const watcher = setInterval(() => {
      const input = settings().images ? findEditor(ctx.renderer) as unknown as TextareaRenderable | undefined : undefined
      const marks = input ? imageMarks(input) : []
      const state = marks.map(mark => `${input!.id} ${mark.id} ${mark.label}`).join()
      if (state === drawn) return
      drawn = state
      setPictures(marks.map(mark => ({
        label: t("picture", { number: /\d+/.exec(mark.label)![0] }),
        open: () => show(input!, mark.label),
        remove: () => { const current = imageMarks(input!).find(item => item.id === mark.id); if (current) removeImage(input!, current); input!.focus() },
      })))
    }, 250)

    const closeDialogs = dialogs(ctx, { wide: () => settings().wide, modelIds: () => settings().modelIds, t, notify })
    const queued = queue(ctx, { enabled: () => settings().queue, t, notify })
    const stopTyping = typing(ctx, () => settings().typing)
    const answers = questionPictures(ctx, { enabled: () => settings().images, rpc, t, notify })

    // Start screen
    const [recent, setRecent] = createSignal<{ id: string; title: string }>()
    const loadRecent = async () => {
      const page = await ctx.client.session.list({ directory: location()?.directory, limit: 10 })
      const found = page.data.find(item => !item.parentID && !item.time.archived && item.title)
      setRecent(found && { id: found.id, title: found.title! })
    }
    const cards = (): Card[] => {
      const last = recent()
      return [
        ...(last ? [{ title: t("goOn"), hint: last.title.length > 19 ? `${last.title.slice(0, 18)}…` : last.title, run: () => ctx.ui.router.navigate({ type: "session", sessionID: last.id }) }] : []),
        { title: t("explain"), hint: t("explainHint"), run: () => fill(t("explainText")) }, { title: t("bugs"), hint: t("bugsHint"), run: () => fill(t("bugsText")) }, { title: t("plan"), hint: t("planHint"), run: () => fill(t("planText")) },
      ]
    }
    const pictureRow = () => <Show when={pictures().length}><Pictures context={ctx} title={t("pictures")} pictures={pictures()} /></Show>
    const answerPictures = (): Picture[] => answers.attached().map((image, index) => ({ label: image.name.startsWith("clipboard-") ? t("picture", { number: String(index + 1) }) : image.name.length > 24 ? `${image.name.slice(0, 23)}…` : image.name, remove: () => answers.remove(image.id) }))
    const alone = () => { const run = answers.alone(); return run && { label: t("pictureOnly"), run } }
    const slots = [
      ctx.ui.slot({ append: "session.composer.top", render: props => live.slot(props.sessionID) }),
      ctx.ui.slot({ prepend: "sidebar.content", render: props => panel.slot(props.sessionID) }),
      ctx.ui.slot({ append: "session.composer.top", render: props => panel.row(props.sessionID) }),
      ctx.ui.slot({ append: "session.composer.top", render: () => <Show when={answers.attached().length}><Pictures context={ctx} title={t("pictures")} pictures={answerPictures()} extra={alone()} /></Show> }),
      ctx.ui.slot({ append: "session.composer.top", render: pictureRow }),
      ctx.ui.slot({ prepend: "home.footer", render: () => <box alignItems="center">{pictureRow()}</box> }),
      ...(clipboard ? [ctx.ui.slot({ append: "prompt.footer", render: () => { onCleanup(clipboard.mount(nativeContexts())); return null } })] : []),
      ctx.ui.slot({ prepend: "home.footer", render: () => <Show when={settings().home && ctx.renderer.terminalHeight >= 26}><Cards context={ctx} cards={cards()} columns={22} footer={t("more")} /></Show> }),
      // OpenCode passes the reason on, but its permission box does not show it.
      ctx.ui.slot({ append: "session.composer.top", render: props => (
        <Show when={risk(props.sessionID)}>{reason => <Warning context={ctx} text={reason()} />}</Show>
      ) }),
      ctx.ui.slot({ append: "session.composer.top", render: props => (
        <Show when={offer()?.sessionID === props.sessionID ? offer() : undefined}>{current => (
          <Show when={current().plan} fallback={<ChoiceRow context={ctx} title={t("next")} actions={current().steps} />}>
            <PlanCard context={ctx} title={t("planReady")} question={t("planQuestion")} actions={[
              { label: t("build"), primary: true, run: guard(() => build(false)) }, { label: t("buildFresh"), run: guard(() => build(true)) }, { label: t("keep"), run: () => setOffer(undefined) },
            ]} />
          </Show>
        )}</Show>
      ) }),
      ctx.ui.slot({ append: "app", render: () => { createEffect(() => showProgress(settings().taskbar ? progressOf(ctx.ui.tabs.list()) : "idle", live.percent())); createEffect(() => { if (ctx.ui.router.current().type === "home") void loadRecent().catch(() => {}) }); return null } }),
    ]
    ctx.keymap.layer(() => ({ mode: "global", priority: 5, commands: [
      { id: "quality.menu", title: t("what"), group: t("title"), palette: true, bind: "f1", slash: { name: "do" }, run: guard(menu) },
      { id: "quality.settings", title: t("settings"), group: t("title"), palette: true, slash: { name: "quality" }, run: guard(preferences) },
      { id: "quality.improve", title: t("improve"), group: t("title"), palette: true, bind: "alt+r", run: guard(improve) },
      { id: "quality.recap", title: t("recap"), group: t("title"), palette: true, slash: { name: "recap" }, enabled: () => !!session(), run: guard(recap) },
    ] }))
    return () => { disposed = true; live.close(); panel.close(); showProgress("idle"); clearInterval(watcher); stopTyping(); queued.stop(); closeDialogs(); answers.close(); clicks.close(); preview.close(); clipboard?.close(); stopEvents(); for (const remove of slots) remove() }
  },
})
