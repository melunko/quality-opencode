import { TextareaRenderable, type CliRenderer, type MouseEvent, type Renderable } from "@opentui/core"

export interface ImageMark { id: number; start: number; end: number; label: string }

/** Compatibility boundary: OpenCode does not publish a prompt-attachment mouse slot.
 * Only touch its marked prompt textarea, never dialogs, shell inputs or plain text.
 * Native selection deletion lets OpenCode remove the corresponding file itself. */
export function isPrompt(node: Renderable): node is TextareaRenderable {
  if (!(node instanceof TextareaRenderable) || node.isDestroyed) return false
  const traits = node.traits as { owner?: string; role?: string; status?: string }
  return traits.owner === "opencode" && traits.role === "prompt" && traits.status !== "SHELL"
}

export function imageMarks(input: TextareaRenderable): ImageMark[] {
  const type = input.extmarks.getTypeId("prompt-part")
  if (type === null) return []
  return input.extmarks.getAllForTypeId(type).flatMap(mark => {
    if (!mark.virtual || mark.start >= mark.end) return []
    const label = input.getTextRange(mark.start, mark.end)
    return /^\[Image [1-9]\d*\]$/.test(label) ? [{ id: mark.id, start: mark.start, end: mark.end, label }] : []
  })
}

export function imageAt(input: TextareaRenderable, x: number, y: number): ImageMark | undefined {
  if (!isPrompt(input) || !input.focusable || !visible(input)) return
  const localX = x - input.x, localY = y - input.y
  if (localX < 0 || localY < 0 || localX >= input.width || localY >= input.height) return
  const viewport = input.editorView.getViewport()
  const line = localY + viewport.offsetY
  const info = input.lineInfo
  const column = localX + viewport.offsetX
  // Native display columns, not JS string indexes: supports wrapping, scroll, CJK and emoji.
  if (info.lineStartCols[line] === undefined || column >= info.lineWidthCols[line]) return
  const offset = info.lineStartCols[line]! + column
  return imageMarks(input).find(mark => mark.start <= offset && offset < mark.end)
}

export function removeImage(input: TextareaRenderable, mark: ImageMark): boolean {
  if (!isPrompt(input)) return false
  const current = imageMarks(input).find(item => item.id === mark.id)
  if (!current || current.start !== mark.start || current.end !== mark.end || current.label !== mark.label) return false
  const cursor = input.cursorOffset, selection = input.getSelection()
  input.clearSelection()
  input.setSelection(mark.start, mark.end)
  if (!input.deleteSelection()) return false
  const remap = (offset: number) => offset <= mark.start ? offset : Math.max(mark.start, offset - (mark.end - mark.start))
  input.cursorOffset = remap(cursor)
  if (selection) input.setSelection(remap(selection.start), remap(selection.end))
  return true
}

function visible(node: Renderable): boolean {
  for (let current: Renderable | null = node; current; current = current.parent) if (!current.visible || current.isDestroyed) return false
  return true
}

export function walk(root: Renderable, visit: (node: Renderable) => void) {
  if (root.isDestroyed) return
  visit(root)
  for (const child of root.getChildren()) walk(child, visit)
}

interface Actions {
  enabled(): boolean
  preview(input: TextareaRenderable, mark: ImageMark): void
  error(error: unknown): void
}

export class ImageClicks {
  private hooks = new Map<TextareaRenderable, () => void>()
  private timer?: ReturnType<typeof setInterval>
  private closed = false
  constructor(private readonly renderer: CliRenderer, private readonly actions: Actions) {}

  start() {
    this.sync()
    this.renderer.on("focused_editor", this.sync)
    this.renderer.on("resize", this.sync)
    this.timer = setInterval(this.sync, 500)
    this.timer.unref?.()
  }

  readonly sync = () => {
    if (this.closed || this.renderer.isDestroyed) return
    for (const [input, cleanup] of this.hooks) if (input.isDestroyed) { cleanup(); this.hooks.delete(input) }
    walk(this.renderer.root, node => {
      if (!isPrompt(node) || this.hooks.has(node)) return
      this.hooks.set(node, this.attach(node))
    })
  }

  private attach(input: TextareaRenderable) {
    const mouse = input.processMouseEvent, selection = input.shouldStartSelection
    let pending: { mark: ImageMark; button: number; x: number; y: number; dragged: boolean } | undefined
    const active = () => !this.closed && this.actions.enabled() && isPrompt(input) && input.focusable && visible(input)
    const select = (x: number, y: number) => {
      // Image chips act as buttons rather than starting the renderer's text selection.
      if (active() && imageAt(input, x, y)) return false
      return selection.call(input, x, y)
    }
    const handle = (event: MouseEvent) => {
      if (!active()) { pending = undefined; return mouse.call(input, event) }
      const modified = event.modifiers.shift || event.modifiers.ctrl || event.modifiers.alt
      if (event.type === "down") {
        pending = undefined
        if (!modified && (event.button === 0 || event.button === 2)) {
          const mark = imageAt(input, event.x, event.y)
          if (mark) pending = { mark, button: event.button, x: event.x, y: event.y, dragged: false }
        }
      }
      if (!pending) return mouse.call(input, event)
      event.preventDefault(); event.stopPropagation()
      if (event.type === "drag" || event.type === "drag-end") pending.dragged = true
      if (event.type !== "up") return
      const clicked = pending
      pending = undefined
      if (modified || clicked.dragged || event.button !== clicked.button || event.x !== clicked.x || event.y !== clicked.y) return
      const mark = imageAt(input, event.x, event.y)
      if (!mark || mark.id !== clicked.mark.id || mark.start !== clicked.mark.start || mark.end !== clicked.mark.end) return
      try {
        if (event.button === 0) this.actions.preview(input, mark)
        else { removeImage(input, mark); input.focus(); this.renderer.requestRender() }
      } catch (error) { this.actions.error(error) }
    }
    input.processMouseEvent = handle
    input.shouldStartSelection = select
    return () => {
      pending = undefined
      // Do not overwrite a later hook installed by another plugin.
      if (input.processMouseEvent === handle) input.processMouseEvent = mouse
      if (input.shouldStartSelection === select) input.shouldStartSelection = selection
    }
  }

  close() {
    this.closed = true
    clearInterval(this.timer)
    this.renderer.off("focused_editor", this.sync)
    this.renderer.off("resize", this.sync)
    for (const cleanup of this.hooks.values()) cleanup()
    this.hooks.clear()
  }
}
