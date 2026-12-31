import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { gitPanel } from "./git"
import { together } from "./together"
import { work, type WorkSettings } from "./work"

interface Settings extends WorkSettings { askMode: boolean; ask: "off" | "balanced" | "always"; guard: boolean; plan: boolean; notes: boolean; live: boolean; next: "off" | "simple" | "ai"; git: boolean; gear: boolean; language: "en" | "pl" }
interface Offer { messageID: string; plan: boolean; talk?: boolean; steps: string[]; asked: string; answered: string; model?: { providerID: string; id: string } }
interface Shown { sessionId: string; offer: Offer; /** Written by the model instead of the built-in ones. */ ideas?: string[] }

export default plugin.defineWindow((ctx) => {
  const { Server, Sessions, Composer, Layout, Tabs, Dialog, Toast, I18n, Theme, Commands, App } = ctx.services
  const t = (key: string, args?: Record<string, unknown>) => I18n.T(key, args)
  const changed = ctx.CreateSignal<[]>()
  let settings: Settings | undefined
  let shown: Shown | undefined
  let revision = 0
  let improving = false, starting = false, opened = false
  let original: { before: string; after: string } | undefined

  const guard = (run: () => unknown) => () => {
    task.spawn(async () => { try { await run() } catch (error) { Toast.Error(t("title"), error instanceof Error && error.message ? error.message : t("failed")) } })
  }
  async function ask<T>(method: string, input: Record<string, unknown>, timeout = 60, directory = Sessions.Routed()?.directory || Composer.Directory()): Promise<T> {
    const answer = await Server.RpcAsync("quality-opencode", method, input, { timeout, ...(directory ? { directory } : {}) })
    if (!answer.ok) throw new Error(answer.status === 404 ? t("noServer") : answer.json?.message ?? answer.error ?? t("failed"))
    return answer.json.output as T
  }
  const language = () => I18n.Locale().id === "pl" ? "pl" as const : "en" as const
  const sync = async (change?: Partial<Settings>) => {
    settings = (await ask<{ settings: Settings }>("settings", change ? { change } : {})).settings
    if (settings.language !== language()) settings = (await ask<{ settings: Settings }>("settings", { change: { language: language() } })).settings // for the texts the server writes
    settleWork()
    changed.Fire()
  }
  let trying = false
  /** The server half starts with its folder, often later than the window: asked too early, it is asked again. An older server keeps the defaults; the settings page reports the problem. */
  const reach = () => {
    if (trying) return
    trying = true
    task.spawn(async () => { try { for (const pause of [.5, 1, 2, 4, 8, 15, 0]) { try { await sync(); return } catch { await task.wait(pause) } } } finally { trying = false } })
  }
  const forget = (sessionId: string) => { if (shown?.sessionId === sessionId) { shown = undefined; changed.Fire() } }

  // After a turn: a finished plan gets buttons, everything else gets next steps
  async function review(sessionId: string, failed: boolean) {
    const mine = ++revision
    const { offer } = await ask<{ offer?: Offer }>("offer", { sessionID: sessionId, failed })
    if (mine !== revision || !offer || Sessions.Get(sessionId)?.busy) return
    shown = { sessionId, offer }
    changed.Fire()
    if (offer.plan || failed || settings?.next !== "ai") return
    const { ideas } = await ask<{ ideas: string[] }>("next", { asked: offer.asked, answered: offer.answered, ...(offer.talk ? { talk: true } : {}), ...(offer.model ? { model: offer.model } : {}) })
    if (mine === revision && ideas.length) { shown = { sessionId, offer, ideas: ideas.slice(0, offer.steps.includes("see") ? 2 : 3) }; changed.Fire() }
  }
  function fill(sessionId: string, text: string) {
    if (!Composer.IsEmpty()) return void Toast.Info(t("title"), t("clearField"))
    Composer.SetText(text)
    Composer.Focus()
    forget(sessionId)
  }
  async function build(fresh: boolean) {
    if (!shown?.offer.plan || starting) return
    const { sessionId, offer } = shown
    starting = true
    changed.Fire()
    try {
      const { sessionID } = await ask<{ sessionID?: string }>("build", { sessionID: sessionId, messageID: offer.messageID, fresh })
      forget(sessionId)
      if (!sessionID) return void Toast.Info(t("title"), t("planChanged"))
      if (fresh) Tabs.Open({ sessionId: sessionID })
    } finally { starting = false; changed.Fire() }
  }

  // The message
  async function improve() {
    const text = Composer.Text()
    if (improving) return
    if (!text.trim()) return void Toast.Info(t("title"), t("nothing"))
    if (original?.after === text) { Composer.SetText(original.before); Composer.Focus(); original = undefined; changed.Fire(); return }
    if (/(^|\s)@\S/.test(text)) return void Toast.Info(t("title"), t("attachments")) // replacing the text would turn a mention into plain words
    const model = Composer.Model()
    improving = true
    changed.Fire()
    try {
      const { text: better } = await ask<{ text: string }>("improve", { text, ...(model ? { model: { providerID: model.providerId, id: model.modelId, ...(model.variant ? { variant: model.variant } : {}) } } : {}) })
      if (Composer.Text() !== text) return void Toast.Info(t("title"), t("changed"))
      if (!better) throw new Error(t("failed"))
      Composer.SetText(better)
      Composer.Focus()
      original = { before: text, after: Composer.Text() }
    } finally { improving = false; changed.Fire() }
  }
  async function recap() {
    const session = Sessions.Routed()
    if (!session) return void Toast.Info(t("title"), t("noSession"))
    const waiting = Toast.Show({ title: t("remembering"), variant: "loading", persistent: true })
    try { const { text } = await ask<{ text: string }>("recap", { sessionID: session.id }, 180); waiting.Dismiss(); if (Sessions.Routed()?.id === session.id) await Dialog.AlertAsync({ title: t("recap"), body: text }) }
    finally { waiting.Dismiss() }
  }

  const version = () => `${changed.Version()}:${I18n.Locale().id}:${Theme.Current().id}`
  const settleWork = work(ctx, { settings: () => settings, ask, guard, t, version })
  ctx.AddCommand({ id: "improve", title: t("improve"), section: "prompt", bind: "alt+r", editable: true, run: guard(improve) })
  ctx.AddCommand({ id: "recap", title: t("recap"), section: "session", slash: { name: "recap" }, requiresSession: true, run: guard(recap) })
  ctx.AddCommand({ id: "settings", title: t("settings"), slash: { name: "quality" }, run: () => { opened = false; settingsPage() } })

  ctx.AddSlot({ id: "improve", at: "composer.toolbar", order: 10, render: view => {
    const text = Composer.Text(), back = !!original && original.after === text
    if (!text.trim() && !improving) return null
    return view.Memo("improve", `${version()}:${back}`, () => improving
      ? ui.row({ w: 28, h: 28, center: true }, [ui.loader({ size: 14 })])
      : ui.iconButton({ icon: "quality:improve", variant: "ghost-muted", size: "normal", label: t("improve"), help: t(back ? "restore" : "improve"), keybind: "quality.improve", pressed: back, onPress: view.Handler(guard(improve)) }))
  } })
  Composer.TextChanged.Connect(() => changed.Fire())

  ctx.AddSlot({ id: "after", at: "composer.before", order: 10, render: (view, props) => {
    const id = props.sessionId
    if (!id) return null
    return view.Memo("after", `${version()}:${id}`, () => {
      if (shown?.sessionId !== id) return null
      const { offer, ideas } = shown
      const button = (key: string, text: string, run: () => unknown, variant: ButtonVariant = "outline") => ui.button({ key: `quality-${key}`, text, size: "small", variant, disabled: starting, onPress: view.Handler(guard(run)) })
      const close = ui.iconButton({ key: "quality-close", icon: "close", size: "small", variant: "ghost-muted", label: t("close"), onPress: view.Handler(() => forget(id)) })
      if (offer.plan) return ui.row({ w: "full", px: 14, py: 10, mb: 8, gap: 8, align: "center", wrap: true, radius: 10, fill: "surface-1", border: "border-weak", enter: "fade" }, [
        ui.icon("checklist", { size: 16, color: "icon-base" }), ui.text(t("planReady"), { size: 13, weight: "medium", color: "text-strong" }), ui.box({ grow: 1 }),
        button("keep", t("keep"), () => { forget(id); Composer.Focus() }, "ghost"), button("fresh", t("buildFresh"), () => build(true)), button("build", t("build"), () => build(false), "contrast"),
      ])
      const see = offer.steps.includes("see") ? [button("see", t("see"), () => Layout.OpenPanel("review:changes"))] : []
      const steps = ideas ?? offer.steps.filter(step => step !== "see").map(step => t(step))
      return ui.row({ w: "full", px: 2, mb: 8, gap: 6, align: "center", wrap: true, enter: "fade" }, [...see, ...steps.map((text, index) => button(`step-${index}`, text, () => fill(id, text))), close])
    })
  } })

  // The app's own settings: its command opens them and closes them again. The group of icons at the title bar's left takes no others, so there
  // the button lies over Automations, which the palette still opens. Where that group is elsewhere, the button stands at the bar's end.
  const gear = (view: View) => ui.iconButton({ key: "quality-gear", icon: "settings-gear", size: "normal", variant: "ghost-muted", w: 36, label: t("openSettings"), help: t("openSettings"), keybind: "settings", pressed: App.Route().kind === "settings", onPress: view.Handler(() => { Commands.Run("settings") }) })
  const left = () => App.Platform === "windows" && !Layout.Narrow() && I18n.Locale().direction === "ltr"
  const place = () => `${version()}:${App.Route().kind === "settings"}:${left()}`
  ctx.AddSlot({ id: "gear", at: "titlebar.end", order: 10, render: view => view.Memo("gear", place(), () => settings?.gear && !left() ? gear(view) : null) })
  ctx.AddSlot({ id: "gear-left", at: "window.overlay", render: view => view.Memo("gear-left", place(), () => settings?.gear && left() ? ui.row({ pin: { left: 132, top: 8 }, fill: "bg-weak" }, [gear(view)]) : null) })

  gitPanel(ctx, { t, ask, on: () => settings?.git ?? true })

  const settingsPage = together(ctx, { id: "quality", name: () => t("title"), hint: () => t("pageHint"), icon: "checklist", order: 1, entries: () => ["askMode", "ask", "notes", "live", "plan", "next", "guard", "work", "chatPictures", "git", "gear"].map(id => ({ id, title: t(id) })), render: view => {
    if (!opened) { opened = true; guard(sync)() }
    return view.Memo("page", version(), () => {
      if (!settings) return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })])
      const current = settings
      const flip = (id: "askMode" | "notes" | "live" | "plan" | "guard" | "git" | "gear" | "work" | "workPictures" | "workEdits" | "workCommands" | "workReads" | "workOpen" | "chatPictures") => ui.settingsRow({ id, title: t(id), description: t(`${id}Hint`) }, ui.switch({ key: `quality-set-${id}`, label: t(id), checked: current[id], onChange: view.Handler(event => guard(() => sync({ [id]: event.checked === true }))()) }))
      const pick = <K extends "ask" | "next" | "workSize">(id: K, values: Settings[K][]) => ui.settingsRow({ id, title: t(id), description: t(`${id}Hint`) }, ui.select({ key: `quality-set-${id}`, value: current[id], options: values.map(value => ({ value, label: t(`${id}.${value}`) })), onChange: view.Handler(event => guard(() => sync({ [id]: event.value }))()) }))
      return ui.col({ w: "full", gap: 24 }, [
        ui.settingsList({ title: t("groupWork") }, [flip("askMode"), pick("ask", ["off", "balanced", "always"]), flip("notes"), flip("live"), flip("plan"), flip("guard")]),
        ui.settingsList({ title: t("groupAfter") }, [pick("next", ["off", "simple", "ai"])]),
        ui.settingsList({ title: t("workTitle") }, [flip("work"), ...(current.work ? [flip("workPictures"), flip("workEdits"), flip("workCommands"), flip("workReads"), flip("workOpen"), pick("workSize", ["third", "half", "most"]), ui.settingsRow({ id: "textOnly", title: t("textOnly"), description: t("textOnlyHint") }, ui.button({ key: "quality-text-only", text: t("textOnlyOpen"), size: "normal", variant: "outline", onPress: view.Handler(() => Layout.OpenSettings()) })), flip("chatPictures")] : [])]),
        ui.settingsList({ title: t("groupWindow") }, [flip("git"), flip("gear")]),
        ui.text(t("costs"), { size: 12, lineHeight: 18, color: "text-weaker", wrap: true }),
      ])
    })
  } })

  Server.OnEvent("session.").Connect(event => {
    const sessionId = event.data?.sessionID as string | undefined
    if (!sessionId) return
    if (event.type === "session.execution.started" || event.type === "session.inbox.enqueued") { if (Sessions.Routed()?.id === sessionId) revision++; forget(sessionId) }
    if ((event.type === "session.execution.succeeded" || event.type === "session.execution.failed") && Sessions.Routed()?.id === sessionId) task.spawn(async () => { try { await review(sessionId, event.type.endsWith("failed")) } catch { /* suggestions are optional */ } })
  })
  I18n.Changed.Connect(() => { changed.Fire(); reach() })
  Server.Connected.Connect(up => { if (up) reach() })
  Sessions.RoutedChanged.Connect(() => { if (!settings) reach() })
  reach()
})
