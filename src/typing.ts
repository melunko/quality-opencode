import type { Context } from "@opencode/plugin/tui/context"
import type { TextareaRenderable } from "@opentui/core"
import { createSignal } from "solid-js"
import { isPrompt } from "./images/prompt.ts"
import { windowsEdit } from "./keys.ts"

const keys: [bind: string, name: string, ctrl: boolean, shift: boolean][] = [
  ["ctrl+a", "a", true, false], ["ctrl+shift+left", "left", true, true], ["ctrl+shift+right", "right", true, true],
  ["ctrl+up", "up", true, false], ["ctrl+down", "down", true, false], ["ctrl+shift+up", "up", true, true], ["ctrl+shift+down", "down", true, true],
  ["home", "home", false, false], ["end", "end", false, false], ["shift+home", "home", false, true], ["shift+end", "end", false, true],
  ["ctrl+home", "home", true, false], ["ctrl+end", "end", true, false], ["ctrl+shift+home", "home", true, true], ["ctrl+shift+end", "end", true, true],
]
/** The focused message field, for keys that must win over its own: only a layer bound to that field outranks them. */
export function messageField(ctx: Context) {
  const read = (): TextareaRenderable | undefined => { const editor = ctx.renderer.currentFocusedRenderable; return editor && isPrompt(editor) ? editor : undefined }
  // A signal, so that the layer is bound again when the field is replaced, for example when a conversation opens.
  const [field, setField] = createSignal(read())
  // A new field gets the focus before OpenCode marks it as the message field, so look again right after.
  const follow = () => { setField(() => read()); setTimeout(() => setField(() => read()), 50) }
  follow()
  ctx.renderer.on("focused_editor", follow)
  return { field, stop: () => { ctx.renderer.off("focused_editor", follow) } }
}
/** Editing keys people know from every other Windows program. */
export function typing(ctx: Context, enabled: () => boolean): () => void {
  const { field, stop } = messageField(ctx)
  ctx.keymap.layer(() => {
    const input = field()
    return {
      mode: "global", priority: 1000, enabled: enabled() && !!input, target: () => input,
      commands: [
        ...keys.map(([bind, name, ctrl, shift]) => ({ id: `quality.edit.${shift ? "select-" : ""}${ctrl ? "far-" : ""}${name}`, title: bind, bind, run: () => { if (input) windowsEdit(input, { name, ctrl, shift, meta: false }) } })),
        { id: "quality.edit.undo", title: "ctrl+z", bind: "ctrl+z", run: () => { input?.undo() } },
        { id: "quality.edit.redo", title: "ctrl+y", bind: "ctrl+y", run: () => { input?.redo() } },
      ],
    }
  })
  return stop
}
