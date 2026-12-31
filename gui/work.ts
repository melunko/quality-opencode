import ui from "@opencode/ui"

interface Step { id: string; message: string; kind: "command" | "read" | "folder" | "search" | "edit" | "picture" | "other"; name: string; text: string; cut?: boolean; command?: string; add?: number; del?: number; found?: number; state: "running" | "done" | "failed"; size?: number }
interface Part { id: string; who: "you" | "agent"; text: string; steps: Step[] }
export interface WorkSettings { work: boolean; workPictures: boolean; workEdits: boolean; workCommands: boolean; workReads: boolean; workOpen: boolean; workSize: "third" | "half" | "most"; chatPictures: boolean }
interface Talk { parts: Part[]; more: boolean; turns: number; /** Whether its steps are unfolded, but for those in `other`. */ open: boolean; other: Set<string>; whole: Map<string, string> }
interface Host { settings: () => WorkSettings | undefined; ask: <T>(method: string, input: Record<string, unknown>) => Promise<T>; guard: (run: () => unknown) => () => void; t: (key: string, args?: Record<string, unknown>) => string; version: () => string }

/** How many lines and letters of a long text show before it is asked for, and how much of a picture's data the app takes from a mod. */
const LINES = 60, LETTERS = 2400, PICTURE = 2_800_000, KEPT = 40

/** The Work tab: beside the short conversation, all of what stands behind the agent's words. */
export function work(ctx: WindowContext, { settings, ask, guard, t, version }: Host) {
  const { Server, Sessions, Layout, Images, Commands, Store } = ctx.services
  const changed = ctx.CreateSignal<[]>(), hint = Store.Value<boolean>("work-hint", true)
  const talks = new Map<string, Talk>(), pictures = new Map<string, ImageId | "coming" | "none">(), queue: { sessionID: string; step: Step }[] = []
  let loading = false, again = "", wide = 0
  /** Only what is on the screen counts: a tab stays selected in a side that is hidden, or while a narrow window shows the conversation. */
  const shows = () => Layout.PanelState("work") === "visible"
  const wanted = () => !!settings()?.work && (shows() || !!settings()?.chatPictures)

  /** Reads the conversation; what changes meanwhile is read once more after it. */
  async function load(sessionID: string) {
    if (loading) { again = sessionID; return }
    loading = true
    try {
      const before = talks.get(sessionID), turns = before?.turns ?? 8
      const { parts, more } = await ask<{ parts: Part[]; more: boolean }>("work", { sessionID, turns })
      const now = talks.get(sessionID)
      talks.delete(sessionID)
      talks.set(sessionID, { turns, open: settings()?.workOpen ?? true, other: new Set(), whole: new Map(), ...now, parts, more })
      for (const id of [...talks.keys()].slice(0, -4)) talks.delete(id)
      changed.Fire()
    } finally { loading = false; if (again) { const next = again; again = ""; void load(next).catch(() => {}) } }
  }
  let due = false
  /** Soon, and at most about once a second while the agent works. */
  const soon = (sessionID: string) => {
    if (due || !wanted()) return
    due = true
    task.delay(0.8, () => { due = false; if (Sessions.Routed()?.id === sessionID) load(sessionID).catch(() => {}) })
  }
  const fresh = () => { const id = Sessions.Routed()?.id; if (id && wanted()) load(id).catch(() => {}) }

  /** Pictures come one by one, so that never more than one lies in memory as text. */
  async function bring() {
    while (queue.length) {
      const { sessionID, step } = queue[0]!
      let image: ImageId | null = null
      try {
        if ((step.size ?? 0) > PICTURE) image = Images.LoadWorkspace(step.name, { maxSize: 1600 })
        else { const { picture } = await ask<{ picture?: string }>("detail", { sessionID, message: step.message, id: step.id }); if (picture) image = Images.Load(picture, { maxSize: 1600 }) }
      } catch {}
      pictures.set(step.id, image ?? "none")
      for (const [id, old] of [...pictures].slice(0, -KEPT)) { if (typeof old !== "string") Images.Release(old); pictures.delete(id) }
      queue.shift()
      changed.Fire()
    }
  }
  function picture(sessionID: string, step: Step, w: number, most: number) {
    const found = pictures.get(step.id)
    if (!found) { pictures.set(step.id, "coming"); queue.push({ sessionID, step }); if (queue.length === 1) task.defer(() => { task.spawn(bring) }) }
    if (!found || found === "coming") return ui.row({ w, h: 120, center: true }, [ui.loader({ size: 16 })])
    const state = found === "none" ? undefined : Images.State(found as ImageId)
    if (!state || state.status === "failed") return ui.row({ w, h: 44, px: 14, align: "center" }, [ui.text(t("noPicture"), { size: 13, color: "text-weak" })])
    const h = state.width && state.height ? Math.max(24, Math.min(Math.round(w * state.height / state.width), most)) : Math.min(Math.round(w * .6), most)
    return ui.image({ image: found as ImageId, w, h, fit: "contain", preview: true, label: step.name })
  }
  const landed = () => [...pictures.values()].map(image => typeof image === "string" ? image[0] : Images.State(image as ImageId).status[0]).join("")

  const kept = (step: Step) => { const now = settings()!; return step.kind === "picture" ? now.workPictures : step.kind === "edit" ? now.workEdits : step.kind === "command" || step.kind === "other" ? now.workCommands : now.workReads }
  const mono = (text: string, color: Color = "text-base") => ui.text(text, { size: 12.5, mono: true, lineHeight: 20, color, wrap: true, selectable: true })
  function diff(patch: string) {
    const rows: UiNode[] = []; let old = 0, now = 0, inside = false
    for (const line of patch.split("\n")) {
      const head = /^@@ -(\d+)\S* \+(\d+)/.exec(line)
      if (head) { if (rows.length) rows.push(ui.divider()); old = +head[1]!; now = +head[2]!; inside = true; continue }
      if (/^(diff --git|Index:) /.test(line)) { inside = false; const name = /^diff --git a\/(.+) b\//.exec(line)?.[1]; if (name) rows.push(ui.row({ w: "full", px: 14, py: 4 }, [ui.text(name, { size: 12.5, weight: "medium", color: "text-strong", truncate: true })])); continue }
      if (!inside || line[0] === "\\" || !line) continue
      const sign = line[0]!, number = sign === "-" ? old++ : now++; if (sign === " ") old++
      const color: Color = sign === "+" ? "status-success" : sign === "-" ? "status-danger" : "text-weaker"
      rows.push(ui.row({ w: "full", px: 12, gap: 10, ...(sign === "+" ? { fill: "status-success-bg" as const } : sign === "-" ? { fill: "status-danger-bg" as const } : {}) }, [
        ui.row({ w: 30, justify: "end" }, [mono(String(number), "text-weaker")]), mono(sign, color), ui.box({ grow: 1, minW: 0 }, [mono(line.slice(1) || " ", sign === " " ? "text-base" : "text-strong")])]))
    }
    return ui.col({ w: "full", py: 8 }, rows)
  }
  /** What a step is called, in the words of the app's language. */
  const called = (step: Step): [string, string] => step.kind === "command" ? [t("did.command"), ""] : step.kind === "other" ? [step.name, ""] : [t(`did.${step.kind}`), step.name]

  function draw(view: View, sessionID: string, talk: Talk, width: number) {
    const W = Math.max(200, Math.min(width - (width < 480 ? 32 : 52), 900)), redraw = () => changed.Fire()
    const isOpen = (step: Step) => talk.open !== talk.other.has(step.id)
    const flip = (id: string) => view.Handler(() => { if (!talk.other.delete(id)) talk.other.add(id); redraw() })
    /** A long text starts with its first lines. */
    const start = (step: Step, show: (text: string) => UiNode) => {
      const whole = talk.whole.get(step.id), first = step.text.split("\n").slice(0, LINES).join("\n").slice(0, LETTERS), long = !!step.cut || first.length < step.text.length
      const more = guard(async () => {
        if (whole !== undefined) talk.whole.delete(step.id)
        else talk.whole.set(step.id, step.cut ? (await ask<{ text?: string }>("detail", { sessionID, message: step.message, id: step.id })).text ?? step.text : step.text)
        redraw()
      })
      return [show(whole ?? first), ...(long ? [ui.divider(), ui.row({ key: `work-more-${step.id}`, w: "full", h: 36, px: 14, align: "center", cursor: "pointer", hover: "surface-hover", role: "button", label: t(whole === undefined ? "showRest" : "showLess"), onPress: view.Handler(more) }, [ui.text(t(whole === undefined ? "showRest" : "showLess"), { size: 13, color: "text-strong" })])] : [])]
    }
    const plain = (text: string) => ui.col({ w: "full", px: 14, py: 11 }, [mono(text)])
    const inside = (step: Step): UiNode[] => {
      if (step.kind === "picture") return [picture(sessionID, step, W - 2, 720)]
      if (step.kind === "edit") return start(step, diff)
      if (step.kind === "folder") return start(step, text => ui.col({ w: "full", px: 14, py: 11 }, [ui.text(text.split("\n").map(name => name.replace(/\\$/, "/")).join("     "), { size: 13, lineHeight: 23, color: "text-base", wrap: true, selectable: true })]))
      if (step.kind === "read") return start(step, text => ui.code({ content: text, language: step.name.split(".").at(-1)!, wrap: true, lineNumbers: true, w: W }))
      const answer = step.text ? start(step, /^diff --git /m.test(step.text) ? diff : plain) : []
      return step.command ? [ui.col({ w: "full", px: 14, py: 11, fill: "surface-hover" }, [mono(step.command, "text-strong")]), ...(answer.length ? [ui.divider(), ...answer] : [])] : answer
    }
    const count = (step: Step) => step.text ? step.text.split("\n").length : 0
    const note = (step: Step): UiNode[] => step.state === "running" ? [ui.loader({ size: 12 }), ui.text(t("running"), { size: 12, color: "text-weak" })]
      : step.state === "failed" ? [ui.text(t("notDone"), { size: 12, color: "status-danger" })]
      : step.kind === "edit" ? [...(step.add ? [ui.text(`+${step.add}`, { size: 12, mono: true, color: "status-success" })] : []), ...(step.del ? [ui.text(`−${step.del}`, { size: 12, mono: true, color: "status-danger" })] : [])]
      : step.kind === "command" ? [ui.text(t(/\bgit\b[^&|;\n]*\bcommit\b/.test(step.command ?? "") ? "committed" : "worked"), { size: 12, color: "status-success" })]
      : step.kind === "picture" || step.kind === "other" || step.cut && step.found === undefined ? [] : [ui.text(step.found === 0 ? t("nothingFound") : t(step.kind === "read" ? "lines" : "found", { count: step.found ?? count(step) }), { size: 12, color: "text-weak" })]
    const block = (step: Step) => {
      const [what, name] = called(step), open = isOpen(step), body = open ? inside(step) : [], bare = step.kind === "read" && !step.cut && step.text.length < LETTERS && count(step) <= LINES
      return ui.col({ key: `work-${step.id}`, w: W, gap: 5 }, [
        ui.row({ key: `work-head-${step.id}`, w: "full", h: 26, gap: 8, align: "center", cursor: "pointer", role: "button", label: `${what} ${name}`.trim(), onPress: flip(step.id) }, [
          ui.icon(open ? "chevron-down" : "chevron-right", { size: 14, color: "icon-base" }), ui.text(what, { size: 12.5, color: "text-weak" }),
          ui.box({ grow: 1, minW: 0 }, [ui.text(name || (!open && step.command ? step.command.split("\n")[0]! : ""), { size: 12.5, mono: !name, weight: "medium", color: "text-strong", truncate: true })]), ...note(step)]),
        ...(body.length ? [ui.col({ w: W, radius: 9, ...(bare ? {} : { clip: 9, fill: "surface-1" as const, border: step.state === "failed" ? "status-danger" as const : "border-weak" as const }) }, body)] : [])])
    }
    const parts = talk.parts.map(part => ({ ...part, steps: part.steps.filter(kept) })), empty = !parts.some(part => part.steps.length)
    const all = guard(() => { talk.open = !(talk.open && !talk.other.size); talk.other.clear(); redraw() }), unfolded = talk.open && !talk.other.size
    return ui.col({ w: "full", h: "full" }, [
      ui.row({ w: "full", h: 48, px: width < 480 ? 16 : 26, gap: 8, align: "center" }, [
        ...(talk.more ? [ui.button({ key: "work-earlier", text: t("earlier"), size: "small", variant: "ghost", onPress: view.Handler(guard(() => { talk.turns += 12; return load(sessionID) })) })] : []), ui.box({ grow: 1 }),
        ui.button({ key: "work-all", text: t(unfolded ? "foldAll" : "unfoldAll"), size: "small", variant: "outline", disabled: empty, onPress: view.Handler(all) })]),
      ...(hint.Get() ? [ui.row({ w: "full", px: width < 480 ? 16 : 26, pb: 10 }, [ui.row({ w: "full", px: 14, py: 10, gap: 10, align: "center", radius: 9, fill: "surface-1", border: "border-weak" }, [
        ui.text(t("workNote"), { size: 12.5, lineHeight: 18, color: "text-base", wrap: true, grow: 1, minW: 0 }),
        ui.button({ key: "work-hint-open", text: t("openSettings"), size: "small", variant: "outline", onPress: view.Handler(() => { Commands.Run("settings") }) }), ui.iconButton({ key: "work-hint-close", icon: "close", size: "small", variant: "ghost-muted", label: t("close"), onPress: view.Handler(() => { hint.Set(false); redraw() }) })])])] : []),
      empty && !talk.parts.length ? ui.row({ w: "full", grow: 1, center: true, px: 26 }, [ui.text(t("noWork"), { size: 13, color: "text-weak", wrap: true })])
        : ui.col({ w: "full", grow: 1, minH: 0, scrollY: true, stickBottom: true, px: width < 480 ? 16 : 26, pb: 28, gap: 34 }, parts.map(part => ui.col({ key: `said-${part.id}`, w: W, gap: 14 }, [
          ...(part.who === "you" ? [ui.row({ w: "full", gap: 12, align: "stretch" }, [ui.box({ w: 3, radius: 2, fill: "accent" }), ui.col({ grow: 1, minW: 0, gap: 3 }, [ui.text(t("youAsked"), { size: 12, color: "text-weak" }), ui.text(part.text.replace(/\s+/g, " "), { size: 14, color: "text-base", truncate: true })])])]
            : part.text ? [ui.markdown({ source: part.text, w: W, size: 16, lineHeight: 25, selectable: true })] : []),
          ...part.steps.map(block)])))])
  }

  const render = (view: View, props: PanelProps) => view.Memo("work", `${version()}:${changed.Version()}:${landed()}:${props.sessionId}:${Math.round(props.width)}`, () => {
    const talk = talks.get(props.sessionId)
    if (!settings()?.work) return null
    if (!talk) { task.defer(fresh); return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })]) }
    return draw(view, props.sessionId, talk, props.width)
  })
  // Opened by its own button, so it needs no place under the plus.
  let panel: Contribution | undefined, named = ""
  /** Taken away as a whole when it is switched off, and named anew in another language. */
  function settle() {
    const next = settings()?.work ? t("workTitle") : ""
    if (next === named) return
    named = next
    if (!next && Layout.PanelState("work") !== "closed") Layout.ClosePanel("work")
    panel?.Withdraw()
    panel = next ? ctx.AddPanel({ id: "work", title: next, icon: "quality:work", launcher: false, order: 1, mobile: { title: next, order: 40, kind: "menu", icon: "quality:work" }, onFocus: () => fresh(), render }) : undefined
  }
  function toggle() {
    if (!settings()?.work || !Sessions.Routed()) return
    if (shows()) return Layout.ClosePanel("work")
    Layout.OpenPanel("work")
    fresh()
    const share = { third: .34, half: .49, most: .66 }[settings()!.workSize]
    if (wide && !Layout.Narrow()) task.delay(0.6, () => { if (shows()) Layout.ResizeSide(Math.round(wide * share)) }) // it is only as wide as asked once it has slid in
  }
  ctx.AddSlot({ id: "work-measure", at: "window.overlay", render: (_view, props) => { wide = props.width ?? 0; return null } })
  ctx.AddSlot({ id: "work", at: "composer.toolbar", order: 20, render: (view, props) => {
    if (!settings()?.work || !props.sessionId) return null
    const on = shows()
    return view.Memo("work", `${version()}:${on}`, () => ui.iconButton({ key: "quality-work", icon: "quality:columns", variant: "ghost-muted", size: "normal", label: t(on ? "workClose" : "workShow"), help: t(on ? "workClose" : "workShow"), pressed: on, onPress: view.Handler(guard(toggle)) }))
  } })
  ctx.AddSlot({ id: "work-pictures", at: "session.message.footer", order: 5, render: (view, props) => {
    const parts = talks.get(props.sessionId)?.parts
    if (!settings()?.work || !settings()?.chatPictures || !parts) return null
    const at = parts.findLastIndex(part => part.id.startsWith(`${props.messageId}:`) || part.steps.some(step => step.message === props.messageId))
    if (at < 0) return null
    const from = parts.slice(0, at + 1).findLastIndex(part => part.who === "you"), end = parts.findIndex((part, index) => index > at && part.who === "you")
    const found = parts.slice(Math.max(0, from), end < 0 ? undefined : end).flatMap(part => part.steps).filter(step => step.kind === "picture")
    if (!found.length) return null
    return view.Memo("work-pictures", `${version()}:${changed.Version()}:${landed()}:${props.messageId}`, () => ui.row({ w: "full", gap: 10, wrap: true, py: 6 }, found.slice(-6).map(step => ui.col({ key: `chat-${step.id}`, w: 210, gap: 5 }, [
      ui.col({ w: 210, radius: 9, clip: 9, border: "border-weak" }, [picture(props.sessionId, step, 208, 240)]), ui.text(step.name.split("/").at(-1)!, { size: 12, color: "text-weak", truncate: true })]))))
  } })
  ctx.AddCommand({ id: "work", title: t("workToggle"), section: "session", requiresSession: true, run: guard(toggle) })

  Server.OnEvent("session.").Connect(event => { const id = event.data?.sessionID as string | undefined; if (id && Sessions.Routed()?.id === id && !/\.delta$/.test(event.type)) soon(id) })
  Sessions.RoutedChanged.Connect(fresh)
  /** After the settings arrived or changed. */
  return () => { settle(); fresh(); changed.Fire() }
}
