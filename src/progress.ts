import { writeSync } from "node:fs"

export type Progress = "idle" | "working" | "waiting" | "error"
/** OSC 9;4 puts progress on the taskbar button in Windows Terminal, ConEmu, Ghostty and others; the rest ignore it.
 * It is one short write past the renderer, so it cannot end up inside a frame's own sequence. */
let shown: Progress = "idle"
export function showProgress(state: Progress) {
  if (state === shown || !process.stdout.isTTY) return
  shown = state
  try { writeSync(1, `\x1b]9;4;${{ idle: "0;0", working: "3;0", waiting: "4;100", error: "2;100" }[state]}\x07`) } catch { /* A closed terminal has no taskbar button. */ }
}
export function progressOf(tabs: readonly { busy: boolean; attention: boolean; unread?: "activity" | "error" }[]): Progress {
  return tabs.some(tab => tab.attention) ? "waiting" : tabs.some(tab => tab.busy) ? "working" : tabs.some(tab => tab.unread === "error") ? "error" : "idle"
}
