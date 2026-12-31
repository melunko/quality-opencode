import ui from "@opencode/ui"
import { decode } from "./decode"
import { draw, tiles, type Material, type Shape } from "./strand"
import { KIND, layout, LINE, plan, TAG, type Branch, type Commit, type Node, type Place, type Plan, type Sizes, type Strand, type Tree } from "./tree"

interface Undone { ref: string; kind: "commit" | "sent" | "branch"; name: string; subject: string; when: number }
interface State { branch?: string; at?: string; trunk?: string; remote?: string; ahead: number; behind: number; tracked: boolean; changes: { count: number; names: string[] }; commits: Commit[]; more: boolean; branches: Branch[]; others: string[]; undone?: Undone }
/** What Reip Looks tells about the look in use. Without that mod, or with a theme of the app, the tree is plain. */
interface Look { id: string; stamp: string; motion: boolean; accent: string; thread: Material & { commit: number; main: number; here: number; tips: number[]; foot?: number }; frame?: { at: [number, number, number, number]; out: number; cut: [number, number]; ink?: string }; ornaments: boolean }
interface Folder { state?: State; tree?: Tree; problem?: string; detail?: string; count: number; wanted?: string; /** The branch or commit the buttons are about; the branch in use when empty. */ picked?: { key: string; branch?: string }; naming: boolean; message: string; name: string; looked: number; asked: number; /** What the last action has to say. */ note?: { text: string; bad: boolean }; /** The part of the tree at the top of the panel, once it was scrolled. */ band?: number; y: number; size?: string; tall?: number; /** The person scrolled away from the end. */ free: boolean; tops: number }
interface Tools { t: (key: string, args?: Record<string, unknown>) => string; ask: <T>(method: string, input: Record<string, unknown>, timeout?: number, directory?: string) => Promise<T>; on: () => boolean }

const FULL: Sizes = { here: 132, main: 66, tip: 92, commit: 34 }, SMALL: Sizes = { here: 58, main: 38, tip: 44, commit: 24 }
const PLAIN: Sizes = { here: 34, main: 26, tip: 26, commit: 16 }, PLAIN_SMALL: Sizes = { here: 28, main: 22, tip: 22, commit: 14 }
/** The pictures of a look's signs, in their order. */
const COMMIT = 3, BRANCH = 4, SEND = 5
/** The remote is asked for news when the panel comes up, but not more often than this (seconds). */
const NEWS = 300, STEP = 60, BAND = 480

/** The GitHub panel: the history as a tree, and the simplest things to do with it. */
export function gitPanel(ctx: WindowContext, { t, ask, on }: Tools) {
  const { Server, Sessions, Layout, Images, Toast, Dialog, Theme, I18n, Contracts } = ctx.services
  const changed = ctx.CreateSignal<[]>(), pointed = ctx.CreateSignal<[]>(), message = ctx.CreateEditor(), fresh = ctx.CreateEditor()
  const folders = new Map<string, Folder>(), look = Contracts.Use<Look>("opencode-looks.thread"), pictures = new Map<string, { kit?: ImageId; signs?: ImageId }>()
  const scrolled = ctx.CreateSignal<[]>()
  let shown = "", over = "", working = "", drawn = 0, swaying = false
  /** The app has no animation that goes there and back, so the ornament of the branch in use is turned here, a little at a time and only while it is on the screen. */
  const swung = ctx.CreateSignal<[]>()
  function sway() {
    drawn = Date.now() / 1000
    if (swaying) return
    swaying = true
    task.spawn(async () => { while (Date.now() / 1000 - drawn < .5) { await task.wait(1 / 15); swung.Fire() } swaying = false })
  }
  const icon = (name: string) => `quality:${name}` as IconName
  const plural = (key: string, count: number) => t(`${key}.${count === 1 ? "one" : I18n.Locale().id.startsWith("pl") && count % 10 > 1 && count % 10 < 5 && (count % 100 < 12 || count % 100 > 14) ? "few" : "many"}`, { count })
  const folder = (at: string) => { let one = folders.get(at); if (!one) folders.set(at, one = { count: STEP, naming: false, message: "", name: "", looked: 0, asked: 0, y: 0, free: false, tops: 0 }); return one }
  const said = (problem: string, detail = "") => problem === "failed" && detail ? `${t("git.failed")} ${detail}` : t(`git.${problem}`)

  /** Shows a folder. What was typed for another one waits there. */
  function enter(at: string) {
    if (at === shown) return
    if (shown) Object.assign(folder(shown), { message: message.Text(), name: fresh.Text() })
    shown = at; over = ""
    const { message: text, name } = folder(at)
    message.SetText(text); fresh.SetText(name)
  }
  async function refresh(at: string, look = false) {
    const one = folder(at), turn = ++one.asked
    const answer = await ask<{ state?: State; problem?: string; detail?: string }>("git", { count: one.count, look, ...(one.wanted ? { branch: one.wanted } : {}) }, look ? 60 : 40, at)
    if (turn !== one.asked) return
    const { state } = answer
    if (state && JSON.stringify(state) === JSON.stringify(one.state)) return
    Object.assign(one, { state, tree: state && layout(state.commits, state.branches, state.branch, state.trunk), problem: answer.problem, detail: answer.detail })
    if (one.picked && !one.tree?.nodes.some(node => node.key === one.picked!.key)) one.picked = undefined
    changed.Fire()
  }
  /** First what is known here, then what the remote has to say. */
  function visit(at: string) {
    task.spawn(async () => {
      for (let tries = 0; tries < 10; tries++) { try { await refresh(at); break } catch (error) { if (tries === 9 && !folder(at).state) { Object.assign(folder(at), { problem: "failed", detail: (error as Error).message }); changed.Fire() } await task.wait(1) } } // the server half may still be starting
      const one = folder(at), now = Date.now() / 1000
      if (!one.state?.remote || now - one.looked < NEWS) return
      one.looked = now
      try { await refresh(at, true) } catch { /* no news without a network */ }
    })
  }
  const seen = () => on() && ["selected", "visible"].includes(Layout.PanelState("git"))
  let soon = false
  /** Something may have changed; many such words in a row are one. */
  function later() {
    const at = Sessions.Routed()?.directory
    if (soon || !at || !seen()) return
    soon = true
    task.delay(1.5, () => {
      soon = false
      const one = folder(at)
      if (one.note?.text === t("git.agent") && !Sessions.Routed()?.busy) { one.note = undefined; changed.Fire() }
      if (seen()) task.spawn(async () => { try { await refresh(at) } catch { /* the next event tries again */ } })
    })
  }
  Server.OnEvent("session.").Connect(event => { if (/succeeded|failed|completed/.test(event.type)) later() })
  for (const kind of ["file.", "vcs."]) Server.OnEvent(kind).Connect(later)
  Sessions.RoutedChanged.Connect(later)

  // Other programs change the project without a word to the app
  task.spawn(async () => {
    for (let pause = 8; ; await task.wait(pause)) {
      const at = Sessions.Routed()?.directory, from = Date.now()
      if (!at || !seen() || working || !folder(at).state) continue
      try { await refresh(at) } catch { /* the next round tries again */ }
      pause = Math.max(8, (Date.now() - from) / 50) // a project where git is slow is asked less often
    }
  })

  /** Clears what was just used, in its own project, unless something else was typed meanwhile. */
  function used(at: string, field: "message" | "name", text: string) {
    const editor = field === "message" ? message : fresh, one = folder(at)
    if (at === shown) { if (editor.Text().trim() === text) editor.SetText("") } else if (one[field].trim() === text) one[field] = ""
  }
  function act(action: string, name?: string, done?: (at: string) => void) {
    const at = shown
    if (working) return
    const tell = (text: string, bad = true) => { folder(at).note = { text, bad } }
    folder(at).note = undefined
    if (action !== "send" && Sessions.Routed()?.busy) { tell(t("git.agent")); changed.Fire(); return }
    working = action; changed.Fire()
    task.spawn(async () => {
      try {
        const answer = await ask<{ branch?: string; problem?: string; detail?: string }>("gitDo", { action, ...(name ? { name } : {}) }, 320, at)
        if (answer.problem) tell(said(answer.problem, answer.detail))
        else { Object.assign(folder(at), { picked: undefined, free: false }); done?.(at); if (action === "restore" && answer.branch) tell(t("git.restoredAs", { name: answer.branch }), false) }
        await refresh(at, answer.problem === "newer") // so that there is something to fetch
      } catch (error) { tell((error as Error).message) } finally { working = ""; changed.Fire() }
    })
  }
  const sure = (title: string, body: string, confirmLabel: string, run: () => void, destructive = false) => { task.spawn(async () => { if (await Dialog.ConfirmAsync({ title, body, confirmLabel, cancelLabel: t("git.cancel"), destructive })) run() }) }

  const ago = (at: number) => {
    const minutes = Math.max(0, Math.round((Date.now() / 1000 - at) / 60)), days = Math.round(minutes / 1440)
    return minutes < 1 ? t("ago.now") : minutes < 60 ? t("ago.minutes", { count: minutes }) : minutes < 1440 ? t("ago.hours", { count: Math.round(minutes / 60) }) : days < 2 ? t("ago.yesterday") : days < 60 ? plural("ago.days", days) : days < 730 ? t("ago.months", { count: Math.round(days / 30.4) }) : plural("ago.years", Math.round(days / 365))
  }

  /** The look in use with its pictures, once they are here. */
  function dress() {
    const one = look.State() === "active" ? look.Get() : null
    if (!one) return undefined
    const key = `${one.id}:${one.stamp}`
    let own = pictures.get(key)
    if (!own) {
      for (const [old, { kit, signs }] of pictures) { pictures.delete(old); for (const image of [kit, signs]) if (image) Images.Release(image) }
      pictures.set(key, own = {})
      const mine = own, at = Sessions.Routed()?.directory
      const bring = async (layer: "kit" | "signs") => { const answer = await Server.RpcAsync("opencode-looks", "layer", { look: one.id, layer }, at ? { directory: at } : {}); if (!answer.ok) throw new Error(); mine[layer] = Images.FromEncoded(await decode(answer.json.output.data as string, () => task.wait())) ?? undefined }
      task.spawn(async () => { try { await Promise.all([bring("kit"), bring("signs")]) } catch { task.delay(3, () => { pictures.delete(key); changed.Fire() }) } changed.Fire() })
    }
    const size = (image?: ImageId) => { const state = image && Images.State(image); return state?.status === "loaded" ? { image: image!, w: state.width!, h: state.height! } : undefined }
    const kit = size(own.kit), signs = size(own.signs)
    return { ...one, key, ...(kit && signs ? { kit, signs } : {}) }
  }
  type Dress = NonNullable<ReturnType<typeof dress>>
  type Sheet = { image: ImageId; w: number; h: number }
  /** A part of a picture: the whole of it behind a small window. */
  const part = ({ image, w, h }: Sheet, [x, y, pw, ph]: number[], tw: number, th: number, more: UiBoxProps = {}) => ui.box({ w: tw, h: th, clip: true, ...more }, [ui.box({ pin: { left: -x! * tw / pw!, top: -y! * th / ph! }, w: w * tw / pw!, h: h * th / ph! }, [ui.image({ image, w: w * tw / pw!, h: h * th / ph!, fit: "fill" })])])
  const cell = (sheet: Sheet, at: number, size: number) => { const side = sheet.w / 4; return part(sheet, [at % 4 * side, Math.floor(at / 4) * side, side, side], size, size) }
  const ornament = (one: Dress, at: number, size: number) => one.kit && one.signs ? one.ornaments ? cell(one.kit, at, size) : cell(one.signs, at + 8, size) : undefined
  const sign = (one: Dress | undefined, at: number, size: number, color: Color = "icon-base") => one?.signs ? cell(one.signs, at, size) : ui.icon(icon(at === BRANCH ? "branch" : at === SEND ? "send" : "commit"), { size: Math.round(size * .8), color })
  /** Dark or light, whichever reads better on this color. */
  const ink = (color: string): Color => { const [r, g, b] = [1, 3, 5].map(at => (parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2); return .2126 * r! + .7152 * g! + .0722 * b! > .2 ? "#141216" : "#ffffff" }
  const mine = (one?: Dress) => one ? { fill: one.thread.on as Color, text: ink(one.thread.on), words: one.accent as Color } : { fill: "accent" as Color, text: "text-on-accent" as Color, words: "text-interactive" as Color }

  /** The frame of the look's own message field around something; its corners keep their shape. */
  function framed(one: Dress | undefined, w: number, h: number, inside: UiNode) {
    if (!one?.kit || !one.frame) return ui.box({ w, h, radius: 14, border: "border-base", fill: "surface-1" }, [inside])
    const { at: [x, y, pw, ph], out, cut } = one.frame, size = Math.min(.8, (h / 2 - 2) / cut[1]), [a, b] = [Math.round(cut[0] * size), Math.round(cut[1] * size)], [ca, cb] = [cut[0] * 2, cut[1] * 2], far = Math.round(out * size)
    const W = w + far * 2, H = h + far * 2, xs = [[0, ca, 0, a], [ca, pw - ca * 2, a, W - a * 2], [pw - ca, ca, W - a, a]], ys = [[0, cb, 0, b], [cb, ph - cb * 2, b, H - b * 2], [ph - cb, cb, H - b, b]]
    return ui.box({ w, h, ...(one.frame.ink ? { color: one.frame.ink as Color } : {}) }, [
      ...ys.flatMap(([sy, sh, ty, th]) => xs.map(([sx, sw, tx, tw]) => part(one.kit!, [x + sx!, y + sy!, sw!, sh!], tw!, th!, { pin: { left: tx! - far, top: ty! - far } }))), ui.box({ pin: { left: 0, top: 0 }, w, h }, [inside])])
  }

  const numbers = (add: number, del: number) => [...(add ? [ui.text(`+${add}`, { size: 12, mono: true, color: "status-success" })] : []), ...(del ? [ui.text(`−${del}`, { size: 12, mono: true, color: "status-danger" })] : [])]
  const files = (count: number) => count ? plural("git.files", count) : t("git.noFiles")
  const kind = (node: Node, branch: Branch | undefined, state: State) => {
    const { commit } = node
    if (branch) return branch.name === state.trunk ? commit ? t("git.kindMain", { when: ago(commit.when) }) : t("git.kindMainOnly") : branch.made || commit ? t(node.joined ? "git.kindJoined" : "git.kindBranch", { when: ago(branch.made ?? commit!.when) }) : t("git.kindBranchOnly")
    return `${t(node.joins ? "git.kindJoin" : "git.kindCommit")} · ${ago(commit!.when)}`
  }

  interface Scene { view: View; one: Dress | undefined; state: State; own: Folder; map: Plan; still: boolean; width: number }
  function point({ view, one, state, own, map, still }: Scene, node: Node, tip: number, turn?: number) {
    const { x, y, size, label } = map.places.get(node)!, { commit } = node, hot = over === node.key, colors = mine(one), first = node.tips[0], glow = size / 2 + 24
    const hover = view.Handler(event => { const next = event.entered ? node.key : over === node.key ? "" : over; if (next !== over) { over = next; pointed.Fire() } })
    const pick = (branch?: string) => view.Handler(() => { own.picked = node.here ? undefined : { key: node.key, ...(branch ? { branch } : {}) }; own.naming = false; changed.Fire() })
    const chosen = own.picked ? own.picked.key === node.key : node.here
    const image = one && ornament(one, node.here ? one.thread.here : !first ? one.thread.commit : node.lane === 0 ? one.thread.main : one.thread.tips[tip % one.thread.tips.length]!, size)
    const dot = ui.box({ w: size, h: size, center: true }, [ui.box({ w: node.here ? size * .7 : size, h: node.here ? size * .7 : size, radius: size, fill: node.here ? colors.fill : "bg-base", border: node.here ? colors.fill : first ? "icon-strong" : "icon-base", borderWidth: first ? 3 : 2 })])
    const tag = (text: string, strong: boolean, branch?: string) => ui.row({ key: `tag-${text}`, h: 22, maxW: label.w, pl: 5, pr: 10, gap: 4, radius: 11, align: "center", cursor: "pointer", ...(strong ? { fill: colors.fill } : { fill: "bg-base", border: (one?.thread.off ?? "border-base") as Color }), onPress: pick(branch) }, [sign(strong ? undefined : one, BRANCH, 16, strong ? colors.text : "icon-strong"), ui.text(text, { size: 12, weight: "medium", color: strong ? colors.text : "text-strong", truncate: true, shrink: true })])
    return ui.box({ key: `point-${node.key}`, pin: { left: 0, top: 0 } }, [
      ...(node.here && one ? [ui.box({ pin: { left: x - glow, top: y - glow }, w: glow * 2, h: glow * 2, radius: glow, gradient: [`${one.thread.on}38` as Color, `${one.thread.on}00` as Color], radial: glow, ...(still ? {} : { loop: "blink:4:0.5" }) })] : []),
      ui.box({ key: `charm-${node.key}`, pin: { left: x - size / 2, top: y - size / 2 }, w: size, h: size, center: true, cursor: "pointer", focusable: true, role: "button", ...(node.joined && !hot ? { opacity: .7 } : {}), label: [first?.name, commit?.subject].filter(Boolean).join(": "), scale: hot ? 1.16 : 1, bounce: !still, onHover: hover, onPress: pick(first?.name), ...(turn === undefined ? {} : { rotate: turn, origin: { x: .5, y: 0 } }) }, [image ?? dot]),
      ui.col({ key: `words-${node.key}`, pin: { left: label.left, top: label.top }, w: label.w, align: label.align, cursor: "pointer", ...(node.joined || own.picked && !chosen ? { opacity: chosen ? 1 : .72 } : {}), onHover: hover, onPress: pick(first?.name) }, [
        ...node.tips.map(item => ui.row({ h: TAG, gap: 8, align: "start" }, [tag(item.name, node.here && item.name === state.branch, item.name), ...(node.here && item.name === state.branch ? [ui.text(t("git.here"), { size: 12, lineHeight: 22, color: colors.words })] : [])])),
        ...(node.opens && node.joined ? [ui.row({ h: TAG, align: "start" }, [tag(t("git.joined"), false)])] : []),
        ...(commit ? [ui.text(commit.subject, { size: 14, lineHeight: LINE, weight: "medium", color: chosen && !node.here ? colors.words : "text-strong", wrap: true, maxLines: label.lines, textAlign: label.align })] : []),
        ui.text(node.key === state.at ? `${kind(node, first, state)} · ${t("git.here")}` : kind(node, first, state), { size: 12, lineHeight: KIND, color: "text-weak", truncate: true })]),
    ])
  }
  /** How much changed, while the pointer is over a point. */
  function card({ one, map, width }: Scene, node: Node) {
    const { x, y, size, label } = map.places.get(node) as Place, { commit } = node, branch = node.tips.find(item => item.commits), w = 224
    const about = branch ?? commit ?? { files: 0, add: 0, del: 0 }, names = !branch && commit ? commit.names.slice(0, 3) : []
    const h = 40 + (branch ? 17 : 0) + names.length * 17, below = label.top + label.h + 8, beside = label.align === "end" ? x + size / 2 + 14 : x - size / 2 - 14 - w
    const place = beside >= 8 && beside + w <= width - 8 ? { left: beside, top: y - h / 2 } : { left: Math.max(8, Math.min(width - w - 8, label.left)), top: below + h > map.height ? label.top - h - 8 : below }
    return ui.col({ key: "git-card", pin: { left: Math.round(place.left), top: Math.round(Math.max(4, place.top)) }, w, px: 14, py: 11, gap: 3, radius: 11, fill: "surface-3", border: (one?.thread.on ?? "border-base") as Color, shadow: "floating", raise: true, enter: "fade" }, [
      ui.row({ w: "full", align: "center", gap: 8 }, [ui.text(files(about.files), { size: 13, weight: "medium", color: "text-strong", grow: 1 }), ...numbers(about.add, about.del)]),
      ...(branch ? [ui.text(plural("git.onBranch", branch.commits), { size: 12, color: "text-weak" })] : names.map(name => ui.text(name, { size: 12, color: "text-weak", truncate: true })))])
  }

  function ticket({ view, one, state, own, width }: Scene) {
    const wide = width >= 640, colors = mine(one), paper = one?.kit && one.frame ? one.frame.ink as Color | undefined : undefined, strong = paper ?? "text-strong", w = width - 36, off = !!working
    const button = (key: string, text: string, press: () => void, options: { main?: boolean; off?: boolean; sign?: number } = {}) => ui.row({ key: `git-${key}`, h: 34, px: 14, gap: 6, radius: 17, align: "center", justify: "center", cursor: "pointer", focusable: true, role: "button", label: text, pressScale: .96, opacity: options.off || off ? .45 : 1, disabled: options.off || off, ...(wide || key === "commit" ? {} : { grow: 1, w: 100, shrink: true }), ...(options.main ? { fill: colors.fill } : { border: paper ?? "border-base", hover: "surface-hover" }), onPress: view.Handler(press) },
      [...(options.sign === undefined ? [] : [sign(options.main ? undefined : one, options.sign, 20, options.main ? colors.text : strong)]), ui.text(text, { size: 13, weight: "medium", color: options.main ? colors.text : strong, truncate: true, shrink: true })])
    const current = state.branches.find(item => item.name === state.branch), node = own.picked ? own.tree?.nodes.find(item => item.key === own.picked!.key) : own.tree?.nodes.find(item => item.here || item.key === state.at), at = own.picked?.branch ?? (own.picked ? node?.tips[0]?.name : undefined), other = own.picked && at !== state.branch ? at : undefined
    const drop = (name: string) => sure(t("git.dropTitle", { name }), t(state.branches.find(item => item.name === name)?.remote ? "git.dropSent" : "git.dropBody"), t("git.drop"), () => act("drop", name), true)
    const head = current && state.commits.find(item => item.hash === current.tip), typed = fresh.Text().trim(), words = message.Text().trim(), born = state.commits.length > 0
    const make = () => { if (typed) act("create", typed, at => { used(at, "name", typed); own.naming = false }) }, save = () => { if (words) act("commit", words, at => used(at, "message", words)) }
    const usual = !own.picked || at === state.branch
    const buttons = own.naming ? [button("create", t("git.create"), make, { main: true, off: !typed, sign: BRANCH }), button("cancel", t("git.cancel"), () => { own.naming = false; changed.Fire() })]
      : other ? [...(other !== state.trunk ? [button("drop", t("git.drop"), () => drop(other))] : []), button("switch", t("git.switch"), () => act("switch", other), { main: true })]
      : !usual ? [button("back", t("git.back"), () => { own.picked = undefined; changed.Fire() })]
      : !born ? [] : [
        ...(head && (current.commits > 0 || state.branch === state.trunk) ? [button("undo", t("git.undo"), () => head.sent ? sure(t("git.undoSentTitle"), t("git.undoSentBody", { subject: head.subject }), t("git.undoSentDo"), () => act("undo")) : act("undo"))] : []),
        ...(current && state.branch !== state.trunk ? [button("drop", t("git.drop"), () => drop(state.branch!))] : []),
        button("new", t("git.new"), () => { own.naming = true; changed.Fire(); task.defer(() => fresh.Focus()) }, { sign: BRANCH }),
        ...(state.behind ? [button("fetch", t("git.fetch", { count: state.behind }), () => act("fetch"), { main: true })] : []),
        ...(state.remote && current ? [button("send", state.ahead ? t("git.send", { count: state.ahead }) : state.tracked ? t("git.sent") : t("git.sendBranch"), () => act("send"), { main: !state.behind && (!state.tracked || !!state.ahead), off: !state.ahead && state.tracked, sign: SEND })] : [])]
    const commit = node?.commit ?? (node ? state.commits.find(item => item.hash === node.tips[0]?.tip) : undefined)
    const status = !born ? t("git.empty") : !state.branch && usual ? t("git.detached") : !state.remote ? t("git.noRemote") : commit ? t(commit.sent ? "git.isSent" : "git.isUnsent") : ""
    const title = ui.row({ grow: 1, minW: 0, shrink: true, gap: 10, align: "center" }, [working ? ui.row({ w: 30, h: 30, center: true }, [ui.loader({ size: 16 })]) : sign(one, node?.tips.length ? BRANCH : COMMIT, 30, strong),
      ui.col({ grow: 1, minW: 0, shrink: true, gap: 1 }, [ui.text(other ?? commit?.subject ?? state.branch ?? t("git"), { size: 14.5, weight: "medium", color: strong, truncate: true }), ui.text(other && commit ? `${commit.subject} · ${status}` : status, { size: 12, color: paper ?? "text-weak", opacity: .8, truncate: true })])])
    const field = own.naming ? ui.field({ key: "git-name", editor: fresh, placeholder: t("git.name"), grow: 1, onSubmit: view.Handler(make) }) : undefined
    const each = wide ? buttons.length : 2, lines = Math.ceil(buttons.length / each), beside = wide && width >= 340 + buttons.length * 140
    const rows: UiNode[] = beside ? [ui.row({ w: "full", h: 40, gap: 8, align: "center" }, [field ?? title, ...buttons])]
      : [ui.row({ w: "full", h: 40, align: "center" }, [field ?? title]), ...Array.from({ length: lines }, (_, line) => ui.row({ w: "full", h: 34, gap: 8 }, buttons.slice(line * each, line * each + each)))]
    let tall = beside ? 40 : 40 + lines * 44
    if (state.changes.count && usual && !own.naming && (current || !born)) {
      const { count, names } = state.changes, list = names.slice(0, 12).join("\n") + (count > 12 ? `\n… ${count}` : "")
      const box = ui.field({ key: "git-message", editor: message, placeholder: t("git.message"), grow: 1, onSubmit: view.Handler(save) }), go = button("commit", t("git.commit"), save, { main: true, off: !words, sign: COMMIT })
      const what = ui.row({ gap: 7, align: "center", help: list, helpSide: "top" }, [ui.box({ w: 8, h: 8, radius: 4, border: paper ?? colors.words, borderWidth: 2 }), ui.text(plural("git.changes", count), { size: 12.5, color: paper ?? "text-base" })])
      rows.push(...wide ? [ui.row({ w: "full", h: 36, gap: 12, align: "center" }, [what, box, go])] : [ui.row({ w: "full", h: 18 }, [what]), ui.row({ w: "full", h: 36, gap: 8, align: "center" }, [box, go])]); tall += wide ? 46 : 74
    }
    if (state.undone && usual && !own.naming) {
      const { kind, name, subject } = state.undone
      rows.push(ui.row({ w: "full", h: 26, gap: 8, align: "center" }, [ui.icon(icon("undo"), { size: 14, color: paper ?? "icon-base" }), ui.text(t(kind === "branch" ? "git.undoneBranch" : "git.undoneCommit", { name: kind === "branch" ? name : subject }), { size: 12.5, color: paper ?? "text-weak", truncate: true, grow: 1, shrink: true }),
        ui.box({ key: "git-restore", cursor: "pointer", focusable: true, role: "button", label: t("git.restore"), disabled: off, onPress: view.Handler(() => act("restore")) }, [ui.text(t("git.restore"), { size: 12.5, weight: "medium", color: paper ?? colors.words })])])); tall += 36
    }
    if (own.note) {
      const { text, bad } = own.note, tallest = Math.min(6, Math.ceil(text.length / ((w - 100) / 7.2))) * 18
      rows.push(ui.row({ w: "full", h: Math.max(24, tallest), gap: 8, align: "center" }, [ui.icon(bad ? "warning" : "circle-check", { size: 15, color: paper ?? (bad ? "status-warning" : "status-success") }), ui.text(text, { size: 12.5, lineHeight: 18, color: paper ?? "text-base", wrap: true, maxLines: 6, grow: 1, minW: 0, shrink: true }),
        ui.box({ key: "git-note", w: 24, h: 24, center: true, cursor: "pointer", focusable: true, role: "button", label: t("close"), onPress: view.Handler(() => { own.note = undefined; changed.Fire() }) }, [ui.icon("close", { size: 14, color: paper ?? "icon-base" })])])); tall += Math.max(24, tallest) + 10
    }
    const foot = one?.kit && one.frame ? one.thread.foot ?? 0 : 0, h = tall + 36 + foot
    own.tall = h
    return ui.row({ w: "full", px: 18, pt: 12, pb: 18 }, [framed(one, w, h, ui.col({ w, h, pb: foot, px: wide ? 24 : 18, gap: 10, justify: "center" }, rows))])
  }

  /** The other branches, by name: there may be hundreds. */
  const choose = (own: Folder) => { task.spawn(async () => {
    const at = shown, name = await Dialog.SelectAsync({ title: t("git.others"), options: own.state!.others.map(value => ({ value, label: value })) })
    if (!name) return
    own.wanted = name
    try { await refresh(at) } catch (error) { Toast.Error(t("git"), (error as Error).message) }
    const node = own.tree?.nodes.find(item => item.tips.some(tip => tip.name === name))
    if (node) { own.picked = { key: node.key, branch: name }; changed.Fire() }
  }) }

  let planned: { tree: Tree; width: number; map: Plan; look?: string } | undefined, drawing = new Map<Strand, Shape[]>()
  const render = (view: View, props: PanelProps) => {
    const at = props.directory || Sessions.Routed()?.directory || ""
    if (at && at !== shown) { const from = at; task.defer(() => { enter(from); visit(from); changed.Fire() }) }
    const own = folder(at), one = dress(), still = view.reducedMotion || one?.motion === false, { width } = props
    const base = `${changed.Version()}:${width}:${Theme.Current().id}:${I18n.Locale().id}:${one?.key}:${!!one?.kit}:${still}`, { state, tree } = own
    if (at !== shown || !state && !own.problem) return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })])
    if (!state || !tree) return view.Memo("git-problem", base, () => ui.col({ w: "full", h: "full", pad: 32, gap: 14, center: true }, [
      ...(one?.kit ? [ornament(one, one.thread.here, 96)!] : [ui.icon(icon("branch"), { size: 28, color: "icon-base" })]), ui.text(said(own.problem!, own.detail), { size: 14, lineHeight: 20, color: "text-base", wrap: true, maxW: 380, textAlign: "center" }),
      ui.button({ key: "git-again", text: t("again"), size: "normal", variant: "outline", onPress: view.Handler(() => { own.problem = undefined; changed.Fire(); visit(at) }) })]))
    if (planned?.tree !== tree || planned.width !== width || planned.look !== one?.key) { drawing = new Map(); planned = { tree, width, look: one?.key, map: plan(tree, width, ...(one ? [FULL, SMALL] as const : [PLAIN, PLAIN_SMALL] as const)) } }
    const { map } = planned, scene: Scene = { view, one, state, own, map, still, width }
    // Only what is on the screen and a little around it is drawn. At first that is the end.
    const last = Math.ceil(map.height / BAND) - 1, first = Math.max(0, Math.min(own.band ?? last, Math.ceil((map.height - props.height) / BAND))), bands = Array.from({ length: Math.ceil(props.height / BAND) + 3 }, (_, at) => first - 1 + at).filter(band => band >= 0 && band <= last)
    const near = (top: number, low: number) => low >= bands[0]! * BAND && top <= (bands.at(-1)! + 1) * BAND
    const lines = bands.map(band => view.Memo(`git-lines-${band}`, base, () => {
      const top = band * BAND, end = Math.min(map.height, top + BAND), passing = map.strands.filter(({ y, ty }) => ty > top - 20 && y < end + 20)
      // Below: what was joined long ago. On top: the branch in use.
      const layer = (key: string, opacity: number, some: Strand[]) => ui.box({ key, pin: { left: 0, top: 0 }, w: width, h: end - top, opacity }, tiles(some.flatMap(strand => { let shapes = drawing.get(strand); if (!shapes) drawing.set(strand, shapes = draw(one?.thread, strand.spots, strand.edge.on, strand.edge.on ? "accent" : "icon-base")); return shapes }), top, end)
        .map(tile => ui.box({ key: `tile-${tile.top}`, pin: { left: 0, top: tile.top - top }, w: width, h: tile.h, clip: true }, [ui.canvas({ w: width, h: tile.h, viewBox: [width, tile.h], shapes: tile.shapes as CanvasOp[] })])))
      return ui.box({ key: `band-${band}`, pin: { left: 0, top }, w: width, h: end - top }, [layer("faint", .5, passing.filter(({ edge }) => edge.faint)), layer("off", 1, passing.filter(({ edge }) => !edge.faint && !edge.on)), layer("on", 1, passing.filter(({ edge }) => !edge.faint && edge.on))])
    }))
    let tips = 0
    const points = tree.nodes.map(node => {
      const tip = node.tips.length && !node.here && node.lane !== 0 ? tips++ : 0, { y, size } = map.places.get(node)!
      if (!near(y - size, y + size)) return null
      if (node.here && one && !still) { sway(); swung.Version(); return point(scene, node, tip, Math.sin(Date.now() / 1000 * 1.5) * 2.5) }
      return view.Memo(`git-${node.key}`, `${base}:${over === node.key}`, () => point(scene, node, tip))
    })
    pointed.Version(); scrolled.Version()
    const hot = tree.nodes.find(node => node.key === over)
    const top = view.Memo("git-top", base, () => state.more || state.others.length ? ui.row({ w: "full", px: 14, pt: 8, gap: 6, justify: "between" }, [
      ...(state.more ? [ui.button({ key: "git-older", text: t("git.older"), size: "small", variant: "ghost", onPress: view.Handler(() => { own.count += STEP; own.free = true; own.y = 0; own.band = 0; own.tops++; task.spawn(async () => { try { await refresh(at) } catch (error) { Toast.Error(t("git"), (error as Error).message) } }) }) })] : [ui.box({})]),
      ...(state.others.length ? [ui.button({ key: "git-others", text: plural("git.otherBranches", state.others.length), size: "small", variant: "ghost", onPress: view.Handler(() => choose(own)) })] : [])]) : null)
    const bottom = view.Memo("git-ticket", `${base}:${message.Version()}:${fresh.Version()}`, () => ticket(scene))
    return ui.col({ w: "full", h: "full" }, [top,
      ui.col({ key: `git-tree-${at}-${own.tops}`, w: "full", grow: 1, minH: 0, scrollY: true, stickBottom: !own.free, onScroll: view.Handler(event => {
        // The app would pull the panel back to the end with everything that is drawn anew
        const y = event.y ?? 0, band = Math.floor(y / BAND), size = `${width}:${props.height}:${map.height}:${own.tall}`, free = own.free || y < own.y && own.size === size && (y > 0 || own.y < 150) // a panel of another size ends elsewhere, and one opened again starts at the top
        own.y = y; own.size = size
        if (band !== own.band || free !== own.free) { own.band = band; own.free = free; scrolled.Fire() }
      }) }, [ui.box({ grow: 1 }), tree.nodes.length ? ui.box({ w: width, h: map.height }, [...lines, ...points, ...(hot ? [card(scene, hot)] : [])].filter(item => item !== null)) : ui.row({ w: "full", grow: 1, center: true }, [one?.kit ? ornament(one, one.thread.here, 96)! : ui.icon(icon("branch"), { size: 28, color: "icon-base" })])]),
      bottom].filter(item => item !== null))
  }
  ctx.AddPanel({ id: "git", title: t("git"), description: t("git.about"), icon: icon("branch"), order: 20, width: 640, enabled: () => on(), mobile: { title: t("git"), order: 40, kind: "menu", icon: icon("branch") }, onFocus: ({ directory }) => { if (directory === shown) visit(directory) }, render })
}
