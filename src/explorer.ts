import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { system } from "./system.ts"

const key = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\App Paths\opencode.exe`
const reg = (...args: string[]) => new Promise<string>((resolve, reject) => {
  execFile(system("reg.exe"), args, { windowsHide: true, timeout: 5000 }, (error, output) => error ? reject(error) : resolve(output))
})
/** reg.exe prints in the code page of the console, which garbles letters such as ł, so those may be anything. */
const same = (printed: string, file: string) => new RegExp(`^${file.split(/[^\x20-\x7e]+/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^\\\\]*")}$`, "i").test(printed)

/** Keeps an entry that works, repairs one that leads nowhere, and removes only its own. asked: the user just chose this. */
export function nameStep(registered: string | undefined, program: string, on: boolean, asked: boolean, exists: (file: string) => boolean = existsSync): "write" | "remove" | undefined {
  if (!/[/\\]opencode\.exe$/i.test(program)) return // run from source
  const ours = registered !== undefined && same(registered, program)
  if (!on) return ours ? "remove" : undefined
  return ours || (registered && exists(registered) && !asked) ? undefined : "write"
}
/** Makes "opencode" in the address bar of File Explorer start in the folder that is open. Windows looks a typed name up
 * here first; without the entry a shortcut called OpenCode in that folder wins, and starts wherever it was set to. */
export async function registerName(on: boolean, asked = false) {
  if (process.platform !== "win32") return
  const registered = await reg("query", key, "/ve").then(output => /REG_(?:EXPAND_)?SZ\s+"?(.+?)"?\s*$/m.exec(output)?.[1], () => undefined)
  const step = nameStep(registered, process.execPath, on, asked)
  if (step === "write") await reg("add", key, "/ve", "/t", "REG_SZ", "/d", process.execPath, "/f")
  if (step === "remove") await reg("delete", key, "/f")
}
