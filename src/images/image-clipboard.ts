import { PasteEvent, type TextareaRenderable } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import { imageMarks, isPrompt } from "./prompt.ts"
import { clonePrompt, nativeClipboard, nativePrompt, setPrompt, type NativePrompt } from "./native-prompt.ts"
import { copyPrompt, pastePrompt, type Prompt, type RichPrompt } from "./rich-prompt.ts"
import type { ClipboardTransport } from "./clipboard-transport.ts"

interface ClipboardInput extends TextareaRenderable { getClipboardText?: (text: string) => string }
interface Target { input: ClipboardInput; ref: NativePrompt }

export class ImageClipboard {
  private contexts = new Set<object[]>()
  private providers = new Map<object, () => void>()
  private editors = new Map<TextareaRenderable, () => void>()
  private histories = new WeakMap<TextareaRenderable, { undo: Change[]; redo: Change[] }>()
  private writing: Promise<unknown> = Promise.resolve()
  private closed = false

  constructor(private readonly ctx: Pick<Context, "renderer" | "keymap" | "ui">, private readonly transport: ClipboardTransport, private readonly words: { title: string; changed: string; failed: string }, private readonly wanted: () => boolean = () => true) {}

  start() { this.ctx.renderer.keyInput.prependListener("paste", this.onPaste) }

  mount(values: object[]) {
    this.contexts.add(values)
    const clipboard = nativeClipboard(values)
    if (clipboard && !this.providers.has(clipboard)) {
      const write = clipboard.write, read = clipboard.read
      const wrappedWrite = (text: string) => {
        if (this.closed) return write.call(clipboard, text)
        const plain = () => this.writeNext(() => write.call(clipboard, text))
        const target = this.target()
        const selection = target?.input.getSelection()
        const selected = this.ctx.renderer.getSelection()?.selectedRenderables
        if (!target || !selection || !selected || selected.length !== 1 || selected[0] !== target.input) return plain()
        const { input, ref } = target
        const packet = copyPrompt(ref.current, ordered(selection), (start, end) => input.getTextRange(start, end),
          value => input.getClipboardText?.(value) ?? value, imageMarks(input))
        if (!packet || normalize(packet.text) !== normalize(text)) return plain()
        // Capture the packet synchronously, before selection/focus or draft changes.
        return this.writeNext(() => this.transport.write(packet)).catch(plain)
      }
      const wrappedRead = async () => {
        if (this.closed) return read.call(clipboard)
        const target = this.target()
        if (!target) return read.call(clipboard)
        const unchanged = this.guard(target)
        await this.writing.catch(() => {})
        const packet = await this.transport.read().catch(() => undefined)
        if (this.closed) return
        if (!packet) return read.call(clipboard)
        if (!unchanged()) { this.changed(); return }
        this.paste(target, packet)
        // The native paste command sees no plain-text result; files are already restored.
        return undefined
      }
      clipboard.write = wrappedWrite
      clipboard.read = wrappedRead
      this.providers.set(clipboard, () => {
        if (clipboard.write === wrappedWrite) clipboard.write = write
        if (clipboard.read === wrappedRead) clipboard.read = read
      })
    }
    return () => this.contexts.delete(values)
  }

  private enabled() {
    return !this.closed && this.wanted() && !this.ctx.renderer.isDestroyed && this.ctx.ui.router.current().type !== "plugin"
      && !["modal", "form"].includes(this.ctx.keymap.mode.current())
  }

  private writeNext(write: () => Promise<unknown>) {
    const job = this.writing.catch(() => {}).then(write)
    this.writing = job
    return job
  }

  private target(): Target | undefined {
    if (!this.enabled()) return
    const input = this.ctx.renderer.currentFocusedRenderable
    if (!input || !isPrompt(input) || !input.focusable || !input.focused) return
    for (const values of this.contexts) {
      const ref = nativePrompt(values, input)
      if (ref) return { input, ref }
    }
  }

  private guard({ input, ref }: Target) {
    const text = input.plainText, cursor = input.cursorOffset, selection = input.getSelection()
    return () => {
      const target = this.target(), now = input.getSelection()
      return target?.input === input && target.ref === ref && input.plainText === text && input.cursorOffset === cursor
        && now?.start === selection?.start && now?.end === selection?.end
    }
  }

  private changed() {
    if (!this.closed) this.ctx.ui.toast.show({ title: this.words.title, message: this.words.changed, variant: "info" })
  }

  private readonly onPaste = (event: PasteEvent) => {
    if (event.defaultPrevented || !this.enabled()) return
    const text = new TextDecoder().decode(event.bytes)
    if (!/\[Image [1-9]\d*\]/.test(text)) return
    const target = this.target()
    if (!target) return
    const unchanged = this.guard(target)
    event.preventDefault(); event.stopPropagation()
    void (async () => {
      await this.writing.catch(() => {})
      const packet = await this.transport.read().catch(() => undefined)
      if (!unchanged()) { this.changed(); return }
      if (packet && normalize(packet.text) === normalize(text)) this.paste(target, packet)
      else {
        const fallback = new PasteEvent(event.bytes, event.metadata)
        target.input.onPaste?.call(target.input, fallback)
        if (!fallback.defaultPrevented) target.input.insertText(text)
      }
    })().catch(error => {
      if (!this.closed) this.ctx.ui.toast.show({ title: this.words.title, message: error instanceof Error ? error.message : this.words.failed, variant: "error" })
    })
  }

  private paste(target: Target, packet: RichPrompt) {
    const { input, ref } = target
    const before = clonePrompt(ref.current), beforeCursor = input.cursorOffset
    const range = ordered(input.getSelection() ?? { start: beforeCursor, end: beforeCursor })
    const result = pastePrompt(before, range, packet, (start, end) => input.getTextRange(start, end), text => input.editBuffer.measureText(text))
    this.hookHistory(input)
    setPrompt(ref, input, result.prompt, true)
    input.clearSelection()
    input.cursorOffset = result.cursor
    const history = this.histories.get(input)!
    history.undo.push({ before, after: clonePrompt(result.prompt), beforeCursor, afterCursor: result.cursor })
    if (history.undo.length > 12) history.undo.shift()
    history.redo.length = 0
    this.ctx.renderer.requestRender()
  }

  private hookHistory(input: TextareaRenderable) {
    if (this.editors.has(input)) return
    const undo = input.undo, redo = input.redo
    const history = { undo: [] as Change[], redo: [] as Change[] }
    this.histories.set(input, history)
    const replay = (direction: "undo" | "redo", original: () => boolean) => {
      const target = this.target(), text = input.plainText
      const result = original.call(input)
      if (!result || !target || this.closed || target.input !== input) return result
      const source = history[direction], other = history[direction === "undo" ? "redo" : "undo"]
      const change = source.at(-1)
      if (!change) return result
      const from = direction === "undo" ? change.after : change.before
      const to = direction === "undo" ? change.before : change.after
      if (text !== from.text || input.plainText !== to.text) return result
      setPrompt(target.ref, input, to, false)
      input.cursorOffset = direction === "undo" ? change.beforeCursor : change.afterCursor
      source.pop(); other.push(change)
      return result
    }
    const wrappedUndo = () => replay("undo", undo), wrappedRedo = () => replay("redo", redo)
    input.undo = wrappedUndo
    input.redo = wrappedRedo
    const cleanup = () => {
      if (input.undo === wrappedUndo) input.undo = undo
      if (input.redo === wrappedRedo) input.redo = redo
      input.off("destroyed", cleanup)
      this.editors.delete(input)
      this.histories.delete(input)
    }
    this.editors.set(input, cleanup)
    input.once("destroyed", cleanup)
  }

  close() {
    this.closed = true
    this.ctx.renderer.keyInput.off("paste", this.onPaste)
    for (const cleanup of this.providers.values()) cleanup()
    for (const cleanup of this.editors.values()) cleanup()
    this.providers.clear(); this.editors.clear(); this.contexts.clear()
    this.transport.close()
  }
}

interface Change { before: Prompt; after: Prompt; beforeCursor: number; afterCursor: number }
const normalize = (text: string) => text.replace(/\r\n?/g, "\n")
const ordered = (range: { start: number; end: number }) => ({ start: Math.min(range.start, range.end), end: Math.max(range.start, range.end) })
