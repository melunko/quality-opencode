import { writeSync } from "node:fs"

export type Progress = "idle" | "working" | "waiting" | "error"
/** OSC 9;4 puts progress on the taskbar button in Windows Terminal, ConEmu, Ghostty and others; the rest ignore it.
 * It is one short write past the renderer, so it cannot end up inside a frame's own sequence. */
let shown = "0;0"
/** percent fills the button when the agent said how many steps there are. */
export function showProgress(state: Progress, percent?: number) {
  const value = { idle: "0;0", working: percent === undefined ? "3;0" : `1;${Math.max(5, percent)}`, waiting: "4;100", error: "2;100" }[state]
  if (value === shown || !process.stdout.isTTY) return
  shown = value
  try { writeSync(1, `\x1b]9;4;${value}\x07`) } catch { /* A closed terminal has no taskbar button. */ }
}
export function progressOf(tabs: readonly { busy: boolean; attention: boolean; unread?: "activity" | "error" }[]): Progress {
  return tabs.some(tab => tab.attention) ? "waiting" : tabs.some(tab => tab.busy) ? "working" : tabs.some(tab => tab.unread === "error") ? "error" : "idle"
}
