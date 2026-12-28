import type { KeyEvent } from "@opentui/core"
import type { TextareaRenderable } from "@opentui/core"

export interface EditKey {
  name: string
  ctrl: boolean
  shift: boolean
  meta: boolean
  super?: boolean
  option?: boolean
}

/** Move by Enter-separated paragraph, the Windows Ctrl+Up/Down unit. */
export function paragraphTarget(input: TextareaRenderable, direction: -1 | 1): number {
  const row = input.editBuffer.getCursorPosition().row
  const lines = input.editBuffer.getLineCount()
  const here = input.cursorOffset
  const start = input.editBuffer.getLineStartOffset(row)
  if (direction < 0) return here === start && row > 0 ? input.editBuffer.getLineStartOffset(row - 1) : start
  if (row + 1 < lines) return input.editBuffer.getLineStartOffset(row + 1)
  return input.editBuffer.getEOL().offset
}

export function placeCaret(input: TextareaRenderable, target: number, select: boolean) {
  if (!select) {
    input.clearSelection()
    input.cursorOffset = target
    return
  }
  const cursor = input.cursorOffset
  const selection = input.getSelection()
  const anchor = !selection ? cursor : cursor === selection.end ? selection.start : selection.end
  const start = Math.min(anchor, target)
  const end = Math.max(anchor, target)
  if (start === end) input.clearSelection()
  else input.setSelection(start, end)
  input.editorView.setCursorByOffset(target)
}

function plain(key: EditKey) {
  return !key.ctrl && !key.shift && !key.meta && !key.super && !key.option
}

/** Windows text-field shortcuts. Returns true when the key was used. */
export function windowsEdit(input: TextareaRenderable, key: EditKey): boolean {
  if (key.meta || key.super || key.option) return false
  const name = key.name
  if (key.ctrl && !key.shift && name === "a") { input.selectAll(); return true }
  if (key.ctrl && key.shift && (name === "left" || name === "right")) {
    if (name === "left") input.moveWordBackward({ select: true })
    else input.moveWordForward({ select: true })
    return true
  }
  if (key.ctrl && name === "up") { placeCaret(input, paragraphTarget(input, -1), key.shift); return true }
  if (key.ctrl && name === "down") { placeCaret(input, paragraphTarget(input, 1), key.shift); return true }
  if (key.ctrl && !key.shift && name === "home") { input.gotoBufferHome(); return true }
  if (key.ctrl && !key.shift && name === "end") { input.gotoBufferEnd(); return true }
  if (key.ctrl && key.shift && name === "home") { input.gotoBufferHome({ select: true }); return true }
  if (key.ctrl && key.shift && name === "end") { input.gotoBufferEnd({ select: true }); return true }
  if (plain(key) && name === "home") { input.gotoLineHome(); return true }
  if (plain(key) && name === "end") { input.gotoLineEnd(); return true }
  if (!key.ctrl && key.shift && !key.meta && !key.super && name === "home") { input.gotoLineHome({ select: true }); return true }
  if (!key.ctrl && key.shift && !key.meta && !key.super && name === "end") { input.gotoLineEnd({ select: true }); return true }
  return false
}

export function editKey(key: KeyEvent): EditKey {
  return { name: key.name, ctrl: key.ctrl, shift: key.shift, meta: key.meta, super: key.super, option: key.option }
}
