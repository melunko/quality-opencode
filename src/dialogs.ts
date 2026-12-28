import { InputRenderable, ScrollBoxRenderable, TextRenderable, type Renderable } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import type { Key } from "./i18n.ts"
import { walk } from "./images/prompt.ts"

/** Columns a dialog takes: OpenCode stops at `native`, a wide one leaves a single column on each side. */
export const dialogWidth = (native: number, terminal: number, wide: boolean) => wide ? terminal - 2 : Math.min(native, terminal - 2)

interface Model { id: string; providerID: string; name: string; status?: string }
export interface Wanted { id: string; providerID?: string; query: string; /** How the matching rows begin. */ rows: string[] }
/** OpenCode's model list searches names only. Finds the model whose ID, "provider/ID" or page address this is, and what to search for instead. */
export function findModel(text: string, models: readonly Model[], providers: readonly { id: string; name: string }[]): Wanted | undefined {
  const wanted = text.trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "")
  const ends = (tail: string) => wanted === tail.toLowerCase() || wanted.endsWith(`/${tail.toLowerCase()}`)
  const matching = models.filter(model => model.status !== "deprecated" && ends(model.id))
  const longest = Math.max(...matching.map(model => model.id.length))
  const same = matching.filter(model => model.id.length === longest)
  const named = same.filter(model => ends(`${model.providerID}/${model.id}`))
  const found = named.length ? named : same
  const first = found[0]
  if (!first) return
  const rows = found.map(model => `${model.name} ${providers.find(provider => provider.id === model.providerID)?.name ?? model.providerID}`)
  if (found.length === 1) return { id: first.id, providerID: first.providerID, query: rows[0]!, rows }
  // Several providers have it, each with its own spelling ("GPT-5.4 nano", "GPT 5.4 Nano"): search for the words they share, so all of them show.
  const shared = first.name.split(/[^\p{L}\p{N}.]+/u).filter(word => word && found.every(model => model.name.toLowerCase().includes(word.toLowerCase())))
  return { id: first.id, query: shared.join(" ") || first.name, rows }
}

/** OpenCode publishes neither the width of its dialogs nor the search field of its model list, so both are reached through the renderer. */
export function dialogs(ctx: Context, options: { wide: () => boolean; modelIds: () => boolean; t: (key: Key, values?: Record<string, string>) => string; notify: (message: string, variant: "warning") => void }): () => void {
  const { renderer } = ctx
  const panel = () => {
    const layer = (node?: Renderable) => (node?.getChildren() as Renderable[] | undefined)?.findLast(child => child.zIndex === 3000)
    return layer(layer(renderer.root))?.getChildren()[0] as Renderable | undefined
  }
  let widened: Renderable | undefined, columns = 0
  // Before every frame, so a dialog is never drawn narrow first and follows the window while it is resized.
  const fit = async () => {
    const current = options.wide() ? panel() : undefined
    if (current === widened && columns === renderer.terminalWidth) return
    if (widened && widened !== current && !widened.isDestroyed) widened.minWidth = undefined
    widened = current; columns = renderer.terminalWidth
    if (current) current.minWidth = dialogWidth(0, columns, true)
  }
  renderer.setFrameCallback(fit)

  const model = () => { const current = ctx.ui.model.current(); return current && `${current.providerID}/${current.modelID}` }
  let field: InputRenderable | undefined
  let wanted: (Wanted & { before?: string }) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const follow = () => {
    const input = renderer.currentFocusedEditor
    if (input === field && field) return
    clearTimeout(timer)
    // The list is closed. Two models can share a name, so say so when another one than the searched ID was chosen.
    const chosen = ctx.ui.model.current()
    if (wanted && chosen && model() !== wanted.before && (chosen.modelID !== wanted.id || wanted.providerID && chosen.providerID !== wanted.providerID)) options.notify(options.t("modelOther", { chosen: chosen.modelID, wanted: wanted.id }), "warning")
    field = wanted = undefined
    if (!options.modelIds() || !(input instanceof InputRenderable) || input.placeholder !== "Search models") return
    field = input
    input.placeholder = options.t("modelSearch")
    let before = input.value
    const search = () => {
      if (input.isDestroyed || !options.modelIds()) return
      const location = ctx.location ?? ctx.data.location.default()
      const found = findModel(input.value, ctx.data.location.model.list(location) ?? [], ctx.data.location.provider.list(location) ?? [])
      if (!found) return
      input.value = found.query
      wanted = { ...found, before: model() }
      // A similar name can rank higher, so move to the right row once the results are drawn.
      renderer.once("frame", () => {
        if (input.isDestroyed || input.value !== found.query) return
        let rows: Renderable[] = []
        const list = panel()
        if (list) walk(list, node => { if (node instanceof ScrollBoxRenderable) rows = node.getChildren() as Renderable[] })
        const index = rows.findIndex(row => { let match = false; walk(row, node => { if (node instanceof TextRenderable && found.rows.some(text => node.plainText.startsWith(text))) match = true }); return match })
        for (let step = 0; step < index; step++) ctx.keymap.dispatch("dialog.select.next")
      })
    }
    input.on("input", () => {
      clearTimeout(timer)
      if (input.value !== wanted?.query) wanted = undefined // now they look for something else
      const pasted = input.value.length - before.length > 3
      before = input.value
      if (pasted) search()
      // Someone typing an ID by hand may not be done yet: "…-uncensored" can go on with ":thinking".
      else if (input.value.includes("/")) timer = setTimeout(search, 700)
    })
  }
  follow()
  renderer.on("focused_editor", follow)
  return () => { clearTimeout(timer); renderer.off("focused_editor", follow); renderer.removeFrameCallback(fit); if (widened && !widened.isDestroyed) widened.minWidth = undefined }
}
