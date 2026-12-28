import { randomUUID } from "node:crypto"
import type { FormInfo, LocationRef } from "@opencode/client"
import type { Context } from "@opencode/plugin/tui/context"
import { createHostClipboard, type KeyEvent, type PasteEvent } from "@opentui/core"
import { createSignal } from "solid-js"
import type { Key } from "../i18n.ts"
import { loadImage, pickImages } from "./files.ts"
import { MAX_IMAGE_BYTES, questionCall, validateImage, type ImageInput, type ImageSummary } from "./images.ts"

type Inventory = { available: boolean; images: ImageSummary[] }
type Question = FormInfo & { location?: LocationRef }
interface Host {
  enabled(): boolean
  rpc: { pictureList(input: unknown, options: unknown): Promise<unknown>; pictureAdd(input: unknown, options: unknown): Promise<unknown>; pictureRemove(input: unknown, options: unknown): Promise<unknown> }
  t(key: Key): string
  notify(message: string, variant?: "success" | "error"): void
}
/** Pictures in the answer to a question. They go out with the answer, never by themselves. */
export function questionPictures(ctx: Context, host: Host) {
  const lifetime = new AbortController()
  const clipboard = createHostClipboard({ maxReadBytes: MAX_IMAGE_BYTES, timeoutMs: 5000 })
  const [images, setImages] = createSignal<Record<string, ImageSummary[]>>({})
  const asked = new Set<string>()
  let busy = false
  const question = (): Question | undefined => {
    const route = ctx.ui.router.current()
    if (route.type !== "session") return
    const forms = [route.sessionID, ...ctx.data.session.family(route.sessionID).filter(id => id !== route.sessionID)].flatMap(id => ctx.data.session.form.list(id) ?? [])
    return forms[0] && questionCall(forms[0]) ? forms[0] : undefined
  }
  const active = () => host.enabled() && !!question() && ctx.keymap.mode.current() === "form"
  const place = (form: Question) => form.location ?? ctx.data.session.get(form.sessionID)?.location ?? ctx.location ?? ctx.data.location.default()
  const target = (form: Question) => ({ sessionID: form.sessionID, formID: form.id })
  const update = (form: Question, reply: unknown) => setImages(all => ({ ...all, [form.id]: (reply as Inventory).images }))
  const attached = () => {
    const form = question()
    if (!form) return []
    // Pictures wait on the server, so those attached before a restart of the terminal are still there.
    if (!asked.has(form.id)) { asked.add(form.id); void host.rpc.pictureList(target(form), { location: place(form), signal: lifetime.signal }).then(reply => { if ((reply as Inventory).images.length) update(form, reply) }, () => {}) }
    return images()[form.id] ?? []
  }
  const fail = (error: unknown) => {
    if (lifetime.signal.aborted) return
    const message = String((error as { message?: unknown } | undefined)?.message ?? "")
    host.notify(message.startsWith("picture") ? host.t(message as Key) : message || host.t("failed"), "error")
  }
  async function add(form: Question, pictures: ImageInput[]) {
    pictures.forEach(validateImage) // all of them before the first upload
    for (const image of pictures) update(form, await host.rpc.pictureAdd({ ...target(form), image }, { location: place(form), signal: lifetime.signal }))
    if (pictures.length) host.notify(host.t("pictureAdded"), "success")
  }
  const once = (run: (form: Question) => Promise<void>) => {
    const form = question()
    if (!form || busy) return
    busy = true
    void run(form).catch(fail).finally(() => { busy = false })
  }
  const paste = (textToo: boolean) => once(async form => {
    const result = await clipboard.read({ preferredTypes: textToo ? ["text/plain", "image/png"] : ["image/png"], signal: lifetime.signal })
    if (result.status === "limit-exceeded") throw new Error("pictureTooBig")
    if (result.status === "empty" || result.status === "cancelled") return
    if (result.status !== "read") throw new Error()
    const { mimeType, bytes } = result.representation
    if (mimeType.startsWith("image/")) return add(form, [{ id: randomUUID(), name: `clipboard-${Date.now()}.png`, data: Buffer.from(bytes).toString("base64") }])
    ctx.renderer.currentFocusedEditor?.insertText(Buffer.from(bytes).toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"))
  })
  const pick = () => once(async form => {
    const files = process.platform === "win32" ? await pickImages(lifetime.signal) : []
    await add(form, await Promise.all(files.slice(0, 5).map(file => loadImage(file, lifetime.signal))))
  })
  const remove = (id: string) => once(async form => { update(form, await host.rpc.pictureRemove({ ...target(form), id }, { location: place(form), signal: lifetime.signal })) })
  /** Only for one open question: with several, OpenCode's form has to collect the other answers. */
  const alone = () => {
    const form = question(), field = form?.fields.length === 1 ? form.fields[0] : undefined
    if (!form || !field || !attached().length || (field.type !== "string" && field.type !== "multiselect") || field.custom === false) return
    return () => once(async () => { await ctx.data.session.form.reply({ ...target(form), answer: { [field.key]: field.type === "multiselect" ? [host.t("pictureNote")] : host.t("pictureNote") } }, place(form)) })
  }
  // The answer field takes Ctrl+V before any plugin shortcut, so listen where keys arrive.
  const onKey = (event: KeyEvent) => {
    if (event.defaultPrevented || event.name !== "v" || !event.ctrl || event.shift || event.meta || !active()) return
    event.preventDefault(); event.stopPropagation(); paste(true)
  }
  // Terminals announce a copied picture as an empty paste.
  const onPaste = (event: PasteEvent) => {
    if (event.defaultPrevented || event.bytes.length || !active()) return
    event.preventDefault(); event.stopPropagation(); paste(false)
  }
  ctx.renderer.keyInput.prependListener("keypress", onKey)
  ctx.renderer.keyInput.prependListener("paste", onPaste)
  if (process.platform === "win32") ctx.keymap.layer(() => ({ mode: "form", priority: 100, enabled: active, commands: [
    { id: "quality.question.picture", title: host.t("pictureAdd"), bind: "ctrl+o", run: (_input, event) => { event?.preventDefault(); event?.stopPropagation(); pick() } },
  ] }))
  return {
    attached, remove, alone,
    close() { lifetime.abort(); ctx.renderer.keyInput.off("keypress", onKey); ctx.renderer.keyInput.off("paste", onPaste); void clipboard.dispose() },
  }
}
