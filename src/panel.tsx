import type { Plugin } from "@opencode/plugin/tui"
import { ScrollBoxRenderable, type BoxRenderable, type MouseEvent, type Renderable } from "@opentui/core"
import { createEffect, createSignal, For, onCleanup, Show, type JSX } from "solid-js"
import type { Key, Locale } from "./i18n.ts"
import { changedPaths, clip, clipStart, panelWidth, recentPictures, thousands, type Message, type Picture } from "./live.ts"
import { Drawn } from "./live-view.tsx"

interface Host {
  enabled(): boolean
  session(): string | undefined
  t(key: Key, values?: Record<string, string>): string
  language(): Locale
  load(sessionID: string, picture: Picture): Promise<Uint8Array>
  open(sessionID: string, list: readonly Picture[], first: number): void
}
interface Changed { path: string; added?: number; removed?: number }
interface Helper { name: string; count: number; cost: number; running: boolean }
interface Data {
  sessionID: string
  /** Tokens in the conversation and where OpenCode summarises it, or the size of the window when it never does. */
  memory?: { used: number; limit: number; summarises: boolean }
  pictures: Picture[]; files: Changed[]; helpers: Helper[]
}

/** What the conversation holds, in OpenCode's side panel: memory, queue, pictures, changed files and helpers. */
export function sidePanel(ctx: Plugin.Context, host: Host) {
  const { t } = host
  const theme = () => ctx.theme
  const accent = () => theme().text.action?.primary?.base ?? theme().text.base
  const good = () => theme().text.feedback?.success?.base ?? accent()
  const bad = () => theme().text.feedback?.error?.base ?? accent()
  const warning = () => theme().text.feedback?.warning?.base ?? accent()
  const [screen, setScreen] = createSignal({ width: ctx.renderer.terminalWidth, height: ctx.renderer.terminalHeight })
  const resized = () => { setScreen({ width: ctx.renderer.terminalWidth, height: ctx.renderer.terminalHeight }) }
  ctx.renderer.on("resize", resized)
  const [docked, setDocked] = createSignal(false)

  const [data, setData] = createSignal<Data>()
  let fetched: { sessionID: string; memory?: Data["memory"]; files?: Changed[] } | undefined
  let asked = "", askedAt = 0, asking = false, limits = 0, drawn = "", closed = false
  // Another model or another limit moves the point of the summary.
  const stopEvents = ctx.data.listen(({ details }) => { if (details.type === "model.updated" || details.type === "session.model.selected") limits++ })
  async function ask(sessionID: string) {
    const [usage, files] = await Promise.all([
      ctx.client.experimental.session.contextUsage({ sessionID, topItems: 1 }).then(value => value.window, () => undefined),
      ctx.client.session.diff({ sessionID, context: 0 }).then(list => list.map(file => ({ path: file.file, added: file.additions, removed: file.deletions })), () => undefined),
    ])
    const limit = usage?.compactionTrigger ?? usage?.limit
    fetched = { sessionID, files, ...(usage?.measured && limit ? { memory: { used: usage.measured, limit, summarises: usage.compactionTrigger !== undefined } } : {}) }
  }
  // On a timer, because the list of messages changes with every letter the model writes.
  const refresh = () => {
    const sessionID = host.enabled() ? host.session() : undefined
    if (!sessionID) { if (data()) setData(undefined); drawn = asked = ""; return }
    const info = ctx.data.session.get(sessionID)
    const running = ctx.data.session.status(sessionID) === "running"
    const waiting = new Set((ctx.data.session.pending.list(sessionID) ?? []).map(item => item.id as string))
    const all = ctx.data.session.message.list(sessionID) as unknown as Message[]
    const undone = info?.revert?.messageID ? all.findIndex(message => message.id === info.revert!.messageID) : -1
    const messages = (undone < 0 ? all : all.slice(0, undone)).filter(message => !waiting.has(message.id))
    const last = messages.at(-1)
    const state = [sessionID, limits, running, info?.revert?.messageID, last?.id, last?.time.completed, last?.content?.filter(part => (part as { state?: { status: string } }).state?.status === "completed").length].join()
    if (state !== asked && !asking && Date.now() - askedAt > (running ? 3000 : 0)) {
      asked = state; askedAt = Date.now(); asking = true
      void ask(sessionID).catch(() => {}).finally(() => { asking = false; if (!closed) refresh() })
    }
    const known = fetched?.sessionID === sessionID ? fetched : undefined
    const helpers = new Map<string, Helper>()
    for (const child of ctx.data.session.list()) if (child.parentID === sessionID) {
      const name = child.agent ?? "?", helper = helpers.get(name) ?? { name, count: 0, cost: 0, running: false }
      helpers.set(name, { name, count: helper.count + 1, cost: helper.cost + ctx.data.session.cost(child.id), running: helper.running || ctx.data.session.status(child.id) === "running" })
    }
    // OpenCode compares files through git. Without it only what the agent edited is known.
    const files = versioned(sessionID) ? known?.files ?? [] : changedPaths(messages, info?.location.directory ?? "").map(path => ({ path }))
    const next: Data = { sessionID, ...(known?.memory ? { memory: known.memory } : {}), pictures: recentPictures(messages, 3), files, helpers: [...helpers.values()] }
    const text = JSON.stringify(next)
    if (text === drawn) return
    drawn = text
    setData(next)
  }
  const timer = setInterval(refresh, 1000)

  // A dialog that opens while the button is down is closed again by its release, which then falls outside the dialog.
  const click = (run?: () => void) => run ? {
    onMouseDown: (event: MouseEvent) => { event.stopPropagation(); event.preventDefault() },
    onMouseUp: (event: MouseEvent) => { event.stopPropagation(); void Promise.resolve().then(run) },
  } : {}
  const seeChanges = () => ctx.keymap.dispatch("diff.open")
  const versioned = (sessionID: string) => { const info = ctx.data.session.get(sessionID); return !!info && !!ctx.data.location.vcs.info(info.location)?.provider }
  const share = (memory: NonNullable<Data["memory"]>) => Math.min(1, memory.used / memory.limit)
  const amount = (memory: NonNullable<Data["memory"]>) => t("memoryOf", { used: thousands(memory.used, host.language()), limit: thousands(memory.limit, host.language()) })
  function Bar(props: { memory: NonNullable<Data["memory"]>; width: number }) {
    const filled = () => Math.max(1, Math.round(share(props.memory) * props.width))
    return <text wrapMode="none" flexShrink={0} fg={theme().text.muted}><span style={{ fg: share(props.memory) >= 0.85 ? warning() : accent() }}>{"━".repeat(filled())}</span>{"─".repeat(Math.max(0, props.width - filled()))}</text>
  }
  /** A part of the panel; with `run` the whole of it can be clicked. */
  function Section(props: { title: string; note?: string; run?: () => void; children: JSX.Element }) {
    return (
      <box flexDirection="column" flexShrink={0} {...click(props.run)}>
        <box flexDirection="row" justifyContent="space-between">
          <text fg={theme().text.base} wrapMode="none"><b>{props.title}</b></text>
          <text fg={theme().text.muted} wrapMode="none" flexShrink={0}>{props.note ?? ""}</text>
        </box>
        {props.children}
      </box>
    )
  }
  function More(props: { count: number }) { return <Show when={props.count > 0}><text fg={theme().text.muted}>{t("hiddenLeft", { count: String(props.count) })}</text></Show> }

  function Panel(props: { sessionID: string }) {
    let box: BoxRenderable | undefined
    let column: Renderable | undefined, frame: Renderable | undefined
    const [width, setWidth] = createSignal(37)
    // OpenCode sets the width once and offers nothing to change it, so the panel and the frame that docks it get a minimum.
    // Opened over a narrow window, the panel lies in a frame as wide as the window, which stays as it is.
    const fit = () => {
      if (!column) {
        let node = box?.parent
        while (node && !(node instanceof ScrollBoxRenderable)) node = node.parent
        column = node?.parent ?? undefined
        if (!column) return
        if (column.parent && column.parent.width <= column.width) { frame = column.parent; setDocked(true) }
      }
      for (const node of [column, frame]) if (node && !node.isDestroyed) node.minWidth = frame ? panelWidth(screen().width) : undefined
    }
    createEffect(() => { screen(); fit() })
    onCleanup(() => { if (frame) setDocked(false); for (const node of [column, frame]) if (node && !node.isDestroyed) node.minWidth = undefined })

    const shown = () => { const current = data(); return current?.sessionID === props.sessionID ? current : undefined }
    const queued = () => (ctx.data.session.pending.list(props.sessionID) ?? []).flatMap(item => item.type === "user" && item.delivery === "queue" ? [item.payload.text.replace(/\s+/g, " ").trim()] : [])
    const rows = () => Math.max(3, Math.min(10, Math.floor(screen().height / 6)))
    const pictures = () => shown()?.pictures ?? []
    function Tile(tile: { id: string; width: number; height: number }) {
      const [failed, setFailed] = createSignal(false)
      const index = () => pictures().findIndex(picture => picture.id === tile.id)
      const first = pictures()[index()]!
      return (
        <box flexDirection="column" flexShrink={0} width={tile.width} {...click(() => host.open(props.sessionID, pictures(), Math.max(0, index())))}>
          <Show when={!failed()}><Drawn source={host.load(props.sessionID, first)} waiting={theme().background?.raised?.high} width={tile.width} height={tile.height} failed={() => setFailed(true)} /></Show>
          <text fg={theme().text.muted} wrapMode="none">{clip(first.name || t("picture", { number: "" }).trim(), tile.width)}</text>
        </box>
      )
    }
    /** Cells are about twice as tall as wide, and most pictures are wide screenshots. */
    const tall = (columns: number, limit: number) => Math.max(3, Math.min(limit, Math.round(columns * 0.3)))
    const newest = () => pictures().slice(-1).map(picture => picture.id)
    const older = () => screen().height < 34 ? [] : pictures().slice(0, -1).reverse().map(picture => picture.id)
    const half = () => Math.floor((width() - 2) / 2)
    return (
      <box ref={element => { box = element }} onSizeChange={() => { if (box) setWidth(box.width); fit() }} flexDirection="column" gap={1} flexShrink={0}>
        <Show when={shown()?.memory}>{memory => (
          <Section title={t(memory().summarises ? "memoryTitle" : "memoryPlain")} note={amount(memory())}><Bar memory={memory()} width={width()} /></Section>
        )}</Show>
        <Show when={queued().length}>
          <Section title={t("queuedTitle")} note={String(queued().length)} run={() => ctx.keymap.dispatch("session.queued_prompts")}>
            <For each={queued().slice(0, 3)}>{(text, index) => <text fg={theme().text.muted} wrapMode="none">{clip(`${index() + 1}. ${text}`, width())}</text>}</For>
            <More count={queued().length - 3} />
          </Section>
        </Show>
        <Show when={pictures().length}>
          <Section title={t("picturesTitle")}>
            <For each={newest()}>{id => <Tile id={id} width={width()} height={tall(width(), Math.floor(screen().height / 4))} />}</For>
            <Show when={older().length}>
              <box flexDirection="row" columnGap={2} paddingTop={1}><For each={older()}>{id => <Tile id={id} width={half()} height={tall(half(), Math.floor(screen().height / 6))} />}</For></box>
            </Show>
          </Section>
        </Show>
        <Show when={shown()?.files.length}>
          <Section title={t("changedTitle")} note={String(shown()!.files.length)} run={versioned(props.sessionID) ? seeChanges : undefined}>
            <For each={shown()!.files.slice(0, rows())}>{file => {
              const counts = () => [file.added ? `+${file.added}` : "", file.removed ? `−${file.removed}` : ""]
              const room = () => width() - counts().filter(Boolean).reduce((sum, count) => sum + count.length + 1, 0)
              return (
                <box flexDirection="row" justifyContent="space-between">
                  <text fg={theme().text.muted} wrapMode="none">{clipStart(file.path, room())}</text>
                  <text flexShrink={0} wrapMode="none"><span style={{ fg: good() }}>{counts()[0]}</span>{counts()[0] && counts()[1] ? " " : ""}<span style={{ fg: bad() }}>{counts()[1]}</span></text>
                </box>
              )
            }}</For>
            <More count={shown()!.files.length - rows()} />
          </Section>
        </Show>
        <Show when={shown()?.helpers.length}>
          <Section title={t("helpersTitle")}>
            <For each={shown()!.helpers}>{helper => (
              <box flexDirection="row" justifyContent="space-between">
                <text fg={theme().text.muted} wrapMode="none"><span style={{ fg: helper.running ? accent() : theme().text.muted }}>{helper.running ? "●" : "✓"}</span> {helper.name}{helper.count > 1 ? ` ×${helper.count}` : ""}</text>
                <text fg={theme().text.muted} wrapMode="none" flexShrink={0}>{helper.cost > 0 ? `$${helper.cost.toFixed(2)}` : ""}</text>
              </box>
            )}</For>
          </Section>
        </Show>
      </box>
    )
  }
  /** Without room for the panel: one row above the message field, once there is something to say and nothing is going on. */
  function Narrow(props: { sessionID: string }) {
    const shown = () => {
      const current = data()
      if (docked() || current?.sessionID !== props.sessionID || screen().height < 26 || ctx.data.session.status(props.sessionID) === "running") return
      return current.files.length || current.memory && share(current.memory) >= 0.5 ? current : undefined
    }
    return (
      <Show when={shown()}>{current => (
        <box flexDirection="row" flexWrap="wrap" columnGap={2} paddingX={2} paddingBottom={1}>
          <Show when={current().memory}>{memory => (
            <box flexDirection="row" columnGap={1} flexShrink={0}>
              <Show when={screen().width >= 80}><text fg={theme().text.muted} wrapMode="none">{t(memory().summarises ? "memoryTitle" : "memoryPlain")}</text></Show>
              <Bar memory={memory()} width={Math.max(8, Math.min(24, Math.floor(screen().width / 6)))} /><text fg={theme().text.muted} wrapMode="none">{amount(memory())}</text>
            </box>
          )}</Show>
          <Show when={current().files.length}>
            <text fg={theme().text.muted} wrapMode="none" flexShrink={0} {...click(versioned(props.sessionID) ? seeChanges : undefined)}>{t("changedTitle")}: <span style={{ fg: theme().text.base }}>{String(current().files.length)}</span></text>
          </Show>
        </box>
      )}</Show>
    )
  }
  return {
    slot: (sessionID: string) => <Show when={host.enabled()}><Panel sessionID={sessionID} /></Show>,
    row: (sessionID: string) => <Show when={host.enabled()}><Narrow sessionID={sessionID} /></Show>,
    /** Whether the panel stands beside the conversation now, so that nothing has to be shown twice. */
    docked,
    close: () => { closed = true; clearInterval(timer); stopEvents(); ctx.renderer.off("resize", resized) },
  }
}
