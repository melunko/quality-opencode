import type { Context } from "@opencode/plugin/tui/context"
import { findEditor, suggest } from "./editor.ts"
import type { Key } from "./i18n.ts"
import { messageField } from "./typing.ts"

/** How much of the text is the command itself: 0 for any other message or for the bare command. */
export const queuePrefix = (text: string) => /^\s*\/queue\s+(?=\S)/i.exec(text)?.[0].length ?? 0

/**
 * `/queue text` waits until the agent is done. What is sent while it works already reaches it at the next step, so
 * OpenCode's `/btw`, a separate answer beside the conversation, steps back while this is on.
 */
export function queue(ctx: Context, options: { enabled: () => boolean; t: (key: Key) => string; notify: (message: string, variant?: "info" | "warning") => void }) {
  const { field, stop } = messageField(ctx)
  const waiting = () => ctx.keymap.commands().some(command => command.id === "session.queued_prompts")
  // OpenCode empties the field before it runs a slash command, pictures included. Taking the command out first and using
  // OpenCode's own queue keeps them, and puts the message back when it cannot be sent.
  ctx.keymap.layer(() => {
    const input = field()
    return {
      priority: 1000, enabled: options.enabled() && !!input, target: () => input,
      commands: [{ id: "input.submit", title: options.t("queue"), run: () => {
        const length = input ? queuePrefix(input.plainText) : 0
        if (!input || !length) return false
        input.setSelection(0, length); input.deleteSelection(); input.gotoBufferEnd()
        ctx.keymap.dispatch("prompt.queue")
      } }],
    }
  })
  /** From the menu, or `/queue` alone: queue what is written, else show what waits, else start the command. */
  const run = (text?: string) => {
    if (text?.trim()) suggest(ctx.renderer, text.trim())
    if (findEditor(ctx.renderer)?.plainText.trim()) return ctx.keymap.dispatch("prompt.queue")
    if (waiting()) return ctx.keymap.dispatch("session.queued_prompts")
    suggest(ctx.renderer, "/queue "); options.notify(options.t("queueHow"))
  }
  ctx.keymap.layer(() => ({ mode: "global", priority: 1000, enabled: options.enabled(), commands: [
    { id: "quality.queue", title: options.t("queue"), group: options.t("title"), palette: true, slash: { name: "queue", arguments: true }, run },
    { id: "session.aside", title: "/btw", run: () => {} },
  ] }))
  return { run, stop }
}
