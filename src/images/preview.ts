import { MouseEvent, TextRenderable, type Renderable, type TextareaRenderable } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import { imageMarks, walk } from "./prompt.ts"

/** Reuse OpenCode's own image dialog, decoding, terminal graphics and Esc handling.
 * Select by label, not its number: deleting Image 1 must not make Image 2 open Image 3. */
export class NativePreview {
  private revision = 0
  private closed = false
  constructor(private readonly ctx: Pick<Context, "keymap" | "renderer" | "ui">) {}

  async open(input: TextareaRenderable, label: string) {
    const revision = ++this.revision
    if (this.closed || input.isDestroyed || !imageMarks(input).some(mark => mark.label === label)) return
    input.focus()
    const command = this.ctx.keymap.commands().find(command => command.id === "prompt.images.view")
    if (!command) throw new Error("This OpenCode version does not expose the image preview command.")
    await command.run()
    // The native Solid dialog and its command layer mount after mouse dispatch.
    await this.frame()
    if (this.closed || revision !== this.revision) return
    const viewer = this.viewer()
    if (!viewer) return // Already dismissed; never reopen it or interfere with another dialog.
    const seen = new Set<string>()
    const limit = imageMarks(input).length + 1
    for (let step = 0; step < limit; step++) {
      if (this.closed || revision !== this.revision || this.viewer() !== viewer) return
      const current = viewerLabel(viewer)
      if (current === label) return
      if (current && seen.has(current)) break
      if (current) seen.add(current)
      // Inline (id-less) native keymap commands are not exposed by commands().
      // Activate only the Next control inside this particular native viewer.
      const next = nextButton(viewer)
      if (!next) break
      next.processMouseEvent(new MouseEvent(next, { type: "up", button: 0, x: next.x, y: next.y, modifiers: { shift: false, alt: false, ctrl: false } }))
      await this.frame()
    }
    if (this.viewer() === viewer) this.ctx.ui.dialog.clear()
    throw new Error("Could not select this image in OpenCode's preview. Check compatibility with the installed version.")
  }

  private viewer() {
    let found: Renderable | undefined
    if (!this.ctx.renderer.isDestroyed) walk(this.ctx.renderer.root, node => { if (node.id === "prompt-image-viewer") found = node })
    return found
  }

  private frame() {
    if (this.ctx.renderer.isDestroyed) return Promise.resolve()
    return new Promise<void>(resolve => {
      const done = () => { clearTimeout(timer); this.ctx.renderer.off("frame", done); resolve() }
      const timer = setTimeout(done, 150)
      this.ctx.renderer.once("frame", done)
      this.ctx.renderer.requestRender()
    })
  }

  close() { this.closed = true; this.revision++ }
}

function viewerLabel(viewer: Renderable) {
  let label: string | undefined
  walk(viewer, node => {
    if (node instanceof TextRenderable && /^\[Image [1-9]\d*\]$/.test(node.plainText)) label = node.plainText
  })
  return label
}

function nextButton(viewer: Renderable) {
  let next: TextRenderable | undefined
  walk(viewer, node => {
    if (node instanceof TextRenderable && /^(?:next →|next)$/.test(node.plainText.trim())) next = node
  })
  return next
}
