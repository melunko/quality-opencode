import type { CliRenderer, Renderable } from "@opentui/core"

/** OpenCode's message field, reached through the renderer because plugins have no API for it. */
export interface Editor {
  traits?: { owner?: string; role?: string; status?: string }
  isDestroyed: boolean; focused: boolean; plainText: string
  extmarks?: { getVirtual(): unknown[] }
  focus(): void; replaceText(text: string): void; gotoBufferEnd(): void
}
const isEditor = (value: unknown): value is Editor => {
  const editor = value as Partial<Editor> | null
  return !!editor && editor.traits?.owner === "opencode" && editor.traits.role === "prompt" && editor.traits.status !== "SHELL" && !editor.isDestroyed && typeof editor.replaceText === "function"
}
export function findEditor(renderer: CliRenderer): Editor | undefined {
  if (isEditor(renderer.currentFocusedEditor)) return renderer.currentFocusedEditor
  const visit = (node: Renderable): Editor | undefined => {
    if (isEditor(node)) return node
    for (const child of node.getChildren?.() ?? []) { const found = visit(child as Renderable); if (found) return found }
  }
  return visit(renderer.root)
}
/** Puts text into the field and leaves sending to the user. Never replaces something they wrote. */
export function suggest(renderer: CliRenderer, text: string): boolean {
  const editor = findEditor(renderer)
  if (!editor || editor.plainText.trim()) return false
  editor.replaceText(text); editor.gotoBufferEnd(); editor.focus()
  return true
}
