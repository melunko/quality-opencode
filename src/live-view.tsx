import type { Plugin } from "@opencode/plugin/tui"
import type { BoxRenderable, ImageRenderable, RGBA } from "@opentui/core"
import { createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "./components.tsx"
import { dialogWidth } from "./dialogs.ts"
import type { Key } from "./i18n.ts"
import { clip, elapsed, openSteps, pictureBytes, readTurn, trail, visibleSteps, type Line, type Message, type Picture, type Step, type Turn } from "./live.ts"

const spinner = "⠋⠙⠹⠸⠼⠴⠦⠧"
interface View extends Turn { sessionID: string; running: boolean; started: number }
interface Host { enabled(): boolean; wide(): boolean; session(): string | undefined; /** The side panel shows the latest pictures itself. */ docked(): boolean; t(key: Key, values?: Record<string, string>): string }

/** A picture drawn as large as it fits into the given cells, keeping its shape. */
export function Drawn(props: { source: Promise<Uint8Array>; width: number; height: number; waiting: RGBA | undefined; failed: () => void }) {
  let image: ImageRenderable | undefined
  const [bytes, setBytes] = createSignal<Uint8Array>()
  void props.source.then(value => setBytes(value), () => props.failed())
  const [natural, setNatural] = createSignal<{ width: number; height: number }>()
  const size = () => { const known = natural(); return known && image ? image.getFittedSize(props.width, props.height, undefined, known.width, known.height) : { width: props.width, height: props.height } }
  return (
    <Show when={bytes()} fallback={<box width={props.width} height={props.height} backgroundColor={props.waiting} />}>
      {source => <image ref={element => { image = element }} source={source()} fit="fit" width={size().width} height={size().height}
        onLoad={loaded => setNatural({ width: loaded.width, height: loaded.height })} onError={() => props.failed()} />}
    </Show>
  )
}

/** Shows how the work is going, above the message field: the steps, what happens now and the pictures the agent sees. */
export function liveView(ctx: Plugin.Context, host: Host) {
  const { t } = host
  const [view, setView] = createSignal<View>()
  const [frame, setFrame] = createSignal(0)
  const [screen, setScreen] = createSignal({ width: ctx.renderer.terminalWidth, height: ctx.renderer.terminalHeight })
  const resized = () => { setScreen({ width: ctx.renderer.terminalWidth, height: ctx.renderer.terminalHeight }) }
  ctx.renderer.on("resize", resized)
  const theme = () => ctx.theme
  const accent = () => theme().text.action?.primary?.base ?? theme().text.base
  const good = () => theme().text.feedback?.success?.base ?? accent()
  const bad = () => theme().text.feedback?.warning?.base ?? accent()

  // The same picture must stay the same object, or it would be loaded and drawn anew with every step.
  const pictures = new Map<string, Picture>()
  const stable = (picture: Picture) => { const known = pictures.get(picture.id); if (known) return known; pictures.set(picture.id, picture); return picture }
  const loaded = new Map<string, Promise<Uint8Array>>()
  const load = (sessionID: string, picture: Picture) => {
    const known = loaded.get(picture.id)
    if (known) return known
    const fetched = (async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const bytes = pictureBytes(await ctx.client.session.message.get({ sessionID, messageID: picture.message }) as unknown as Message, picture)
        if (bytes) return bytes
        await new Promise(resolve => setTimeout(resolve, 400)) // the result was announced before it was stored
      }
      throw new Error()
    })()
    fetched.catch(() => loaded.delete(picture.id))
    loaded.set(picture.id, fetched)
    // Pictures are large and only the newest are looked at.
    if (loaded.size > 24) loaded.delete(loaded.keys().next().value!)
    return fetched
  }
  let before: { message: string; steps?: Step[] } | undefined
  let drawn = "", rested = 0, current = ""
  // Reading on a timer instead of on every arriving letter keeps long conversations fast.
  const refresh = () => {
    const sessionID = host.enabled() ? host.session() : undefined
    if (!sessionID) { if (view()) setView(undefined); drawn = current = ""; return }
    const running = ctx.data.session.status(sessionID) === "running"
    const info = ctx.data.session.get(sessionID)
    const undone = info?.revert?.messageID
    const place = `${sessionID} ${undone ?? ""}`
    rested = running || place !== current ? 0 : rested + 1
    current = place
    if (rested > 12) return // three seconds after the end nothing changes any more
    if (running) setFrame(value => value + 1)
    // Undone messages stay in the list until the next one is sent, and a queued one stands in it before the agent got it.
    const waiting = new Set((ctx.data.session.pending.list(sessionID) ?? []).flatMap(item => item.type === "user" ? [item.id as string] : []))
    const all = ctx.data.session.message.list(sessionID) as unknown as Message[]
    const end = undone ? all.findIndex(message => message.id === undone) : -1
    const messages = (end < 0 ? all : all.slice(0, end)).filter(message => !waiting.has(message.id))
    // OpenCode loads the newest messages first, so in a long turn the user's own may be missing.
    const start = messages.findLastIndex(message => message.type === "user")
    const turnID = messages[start]?.id ?? sessionID
    if (before?.message !== turnID) { before = { message: turnID, steps: openSteps(messages.slice(0, Math.max(0, start))) }; pictures.clear(); loaded.clear() }
    const turn = readTurn(messages.slice(start + 1), running)
    const steps = turn.steps ?? before.steps
    const state = JSON.stringify([place, turnID, running, turn.mood, steps, turn.actions.length, turn.actions.slice(-8), turn.pictures.length])
    if (state === drawn) return
    drawn = state
    const started = Math.max((messages[start] ?? messages[0])?.time.created ?? 0, info?.time.busy ?? 0) || Date.now()
    setView({ ...turn, steps: steps?.length ? steps : undefined, sessionID, running, started, pictures: turn.pictures.map(stable) })
  }
  const timer = setInterval(refresh, 250)

  /** A screenshot from a browser tool has no name. */
  const named = (picture: Picture) => picture.name || t("picture", { number: "" }).trim()
  const time = () => { frame(); return elapsed(Date.now() - (view()?.started ?? Date.now())) }
  const spin = () => spinner[frame() % spinner.length]!
  const phrase = (line: Line) => {
    const what = line.what.join(", ")
    // While the model writes the call only the kind of work is known: "Searching for", then, is just "Searching".
    const said = t(`${line.state === "running" ? "now" : "did"}.${line.verb}`, { what })
    return (what ? said : said.replace(/[\s:]*(?:[“„][”"]?)?\s*$/, "")) + (line.state === "failed" ? ` · ${t("broken")}` : "")
  }
  function Row(props: { mark: string; color: "good" | "bad" | "accent" | "muted"; text: string; width: number; strong?: boolean; indent?: boolean; note?: string; wrap?: boolean }) {
    const color = () => ({ good, bad, accent, muted: () => theme().text.muted })[props.color]()
    const room = () => Math.max(8, props.width - (props.indent ? 4 : 2) - (props.note ? props.note.length + 3 : 0))
    return (
      <box flexDirection="row" paddingLeft={props.indent ? 2 : 0}>
        <text flexShrink={0} fg={color()}>{props.mark} </text>
        <text flexShrink={1} minWidth={0} wrapMode={props.wrap ? "word" : "none"} fg={props.strong ? theme().text.base : theme().text.muted}>{clip(props.text, props.wrap ? 160 : room())}<Show when={props.note}><span style={{ fg: theme().text.muted }}> · {props.note}</span></Show></text>
      </box>
    )
  }

  async function open(sessionID: string, list: readonly Picture[], first: number) {
    const [index, setIndex] = createSignal(first)
    const [failed, setFailed] = createSignal(false)
    const move = (by: number) => { setFailed(false); setIndex(value => (value + by + list.length) % list.length) }
    ctx.ui.dialog.show(() => {
      // Created in here, the keys belong to the dialog and are free again when it closes.
      ctx.keymap.layer(() => ({ mode: "modal", priority: 100, commands: [
        { id: "quality.picture.previous", title: "←", bind: "left", run: () => move(-1) }, { id: "quality.picture.next", title: "→", bind: "right", run: () => move(1) },
      ] }))
      const picture = () => list[index()]!
      const width = () => dialogWidth(116, screen().width, host.wide()) - 6
      return (
        <box flexDirection="column" paddingX={3} paddingY={1} gap={1}>
          <box flexDirection="row" justifyContent="space-between">
            <text fg={theme().text.base} wrapMode="none"><b>{clip(named(picture()), 50)}</b><Show when={list.length > 1}><span style={{ fg: theme().text.muted }}>  {t("position", { index: String(index() + 1), total: String(list.length) })}</span></Show></text>
            <text fg={theme().text.muted}>esc</text>
          </box>
          <box alignItems="center">
            <Show when={!failed()} fallback={<text fg={bad()}>{t("pictureFailed")}</text>}>
              <Show when={picture()} keyed>{shown => <Drawn source={load(sessionID, shown)} waiting={undefined} width={width()} height={Math.max(6, screen().height - 12)} failed={() => setFailed(true)} />}</Show>
            </Show>
          </box>
          <box flexDirection="row" justifyContent="space-between">
            <text fg={theme().text.muted} wrapMode="none">{clip(picture().path === picture().name ? "" : ctx.ui.format.path(picture().path), Math.max(10, width() - 14))}</text>
            <Show when={list.length > 1}><box flexDirection="row" columnGap={1}><Button context={ctx} action={{ label: "←", run: () => move(-1) }} /><Button context={ctx} action={{ label: "→", run: () => move(1) }} /></box></Show>
          </box>
        </box>
      )
    })
    ctx.ui.dialog.set({ size: "xlarge", centered: true })
  }

  function Thumbnail(props: { sessionID: string; picture: Picture; width: number; height: number; open: () => void }) {
    const [failed, setFailed] = createSignal(false)
    return (
      <box flexDirection="column" flexShrink={0} onMouseDown={event => { event.stopPropagation(); event.preventDefault(); props.open() }}>
        <Show when={!failed()}><Drawn source={load(props.sessionID, props.picture)} waiting={theme().background?.raised?.base} width={props.width} height={props.height} failed={() => setFailed(true)} /></Show>
        <text fg={theme().text.muted} wrapMode="none">{clip(named(props.picture), props.width)}</text>
      </box>
    )
  }

  const busy = (sessionID: string) => {
    const shown = view()
    frame()
    if (!shown?.running || shown.sessionID !== sessionID) return
    // A short answer needs no card, and an answer without any work is on the screen itself; only silence needs a sign of life.
    if (Date.now() - shown.started < (shown.actions.length || shown.steps ? 1500 : shown.mood === "thinking" ? 3000 : Infinity)) return
    // A question or a permission needs the room, and the user's answer is the next thing that happens.
    return [sessionID, ...ctx.data.session.family(sessionID)].some(id => ctx.data.session.form.list(id)?.length || ctx.data.session.permission.list(id)?.length) ? undefined : shown
  }
  function Working(props: { view: View }) {
    // OpenCode's side panel takes part of a wide screen, so the space is measured.
    let box: BoxRenderable | undefined
    const [space, setSpace] = createSignal(Math.min(screen().width, 120) - 2)
    // One picture always stands beside the text when there is room; more of them only while every step still fits on its line.
    const tall = () => screen().height >= 40
    const thumbnail = () => tall() ? { width: 28, height: 8 } : { width: 20, height: 5 }
    // OpenCode's side panel lists all the steps itself, so next to it the current one is enough.
    const panel = () => screen().width - space() > 20
    const listed = () => (props.view.steps ?? []).filter(step => !panel() || step.state === "active")
    const longest = () => Math.max(40, ...listed().map(step => step.title.length + 2))
    const beside = (text: number) => Math.floor((space() - 4 - text) / (thumbnail().width + 2))
    const count = () => screen().height < 26 || host.docked() ? 0 : Math.max(0, Math.min(3, props.view.pictures.length, Math.max(Math.min(1, beside(36)), beside(longest()))))
    const width = () => space() - 4 - count() * (thumbnail().width + 2)
    const steps = () => props.view.steps
    const room = () => Math.max(3, Math.floor((tall() ? 8 : screen().height >= 26 ? 5 : 3) / Math.ceil(longest() / width())))
    const window = createMemo(() => visibleSteps(listed(), room()))
    const lines = createMemo(() => trail(props.view.actions, steps() ? 1 : 3))
    const latest = () => lines().at(-1)
    const now = () => props.view.mood ? t(props.view.mood) : latest() ? phrase(latest()!) : t("thinking")
    const done = () => steps()?.filter(step => step.state === "done").length ?? 0
    return (
      <box ref={element => { box = element }} onSizeChange={() => { if (box) setSpace(box.width) }} flexDirection="row" columnGap={2} paddingX={2} paddingBottom={1}>
        <box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Show when={steps()} fallback={<>
            <For each={lines().filter(line => line.state !== "running")}>{line => <Row mark={line.state === "failed" ? "×" : "✓"} color={line.state === "failed" ? "bad" : "good"} text={phrase(line)} width={width()} />}</For>
            <Row mark={spin()} color="accent" text={now()} note={time()} width={width()} strong />
          </>}>
            <text fg={theme().text.muted} wrapMode="none">{done() === steps()!.length ? t("finishing") : t("step", { number: String(Math.min(done() + 1, steps()!.length)), total: String(steps()!.length) })} · {time()}</text>
            <Show when={window().before}><Row mark="✓" color="good" text={t("hiddenDone", { count: String(window().before) })} width={width()} /></Show>
            <For each={window().shown}>{step => <>
              <Row mark={step.state === "done" ? "✓" : step.state === "active" ? spin() : "○"} color={step.state === "done" ? "good" : step.state === "active" ? "accent" : "muted"} text={step.title} width={width()} strong={step.state === "active"} wrap />
              <Show when={step.state === "active"}><Row mark="└" color="muted" text={now()} width={width()} indent /></Show>
            </>}</For>
            <Show when={done() < steps()!.length && !steps()!.some(step => step.state === "active")}><Row mark={spin()} color="accent" text={now()} width={width()} strong /></Show>
            <Show when={window().after > 0}><Row mark="○" color="muted" text={t("hiddenLeft", { count: String(window().after) })} width={width()} /></Show>
          </Show>
        </box>
        <Show when={count()}>
          <box flexDirection="row" columnGap={2} flexShrink={0}>
            <For each={props.view.pictures.slice(-count())}>{picture => <Thumbnail sessionID={props.view.sessionID} picture={picture} width={thumbnail().width} height={thumbnail().height} open={() => open(props.view.sessionID, props.view.pictures, props.view.pictures.indexOf(picture))} />}</For>
          </box>
        </Show>
      </box>
    )
  }
  /** After the work: one quiet row to look at the pictures again. */
  const seen = (sessionID: string) => { const shown = view(); return shown && !shown.running && shown.sessionID === sessionID && shown.pictures.length > (host.docked() ? 3 : 0) ? shown.pictures : undefined }
  return {
    slot: (sessionID: string) => <>
      <Show when={busy(sessionID)}>{shown => <Working view={shown()} />}</Show>
      <Show when={seen(sessionID)}>{list => (
        <box flexDirection="row" flexWrap="wrap" columnGap={1} paddingX={2} paddingBottom={1}>
          <text fg={theme().text.muted}>{t("seen")}</text>
          <For each={list().slice(-6)}>{picture => <Button context={ctx} action={{ label: clip(named(picture), 24), run: () => { void open(sessionID, list(), list().indexOf(picture)) } }} />}</For>
        </box>
      )}</Show>
    </>,
    load, open,
    /** The pictures of the last turn, for the menu. */
    pictures: () => view()?.pictures ?? [],
    show: () => { const shown = view(); if (shown?.pictures.length) return open(shown.sessionID, shown.pictures, shown.pictures.length - 1) },
    /** 0 to 100, when the agent published its steps. */
    percent: () => { const shown = view(); return shown?.running && shown.steps ? Math.round(100 * shown.steps.filter(step => step.state === "done").length / shown.steps.length) : undefined },
    close: () => { clearInterval(timer); ctx.renderer.off("resize", resized); pictures.clear(); loaded.clear() },
  }
}
