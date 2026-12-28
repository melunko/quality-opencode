import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { MAX_CLIPBOARD_BYTES, parseRichPrompt, type RichPrompt } from "./rich-prompt.ts"
import { powershell } from "../system.ts"

export interface ClipboardTransport {
  read(): Promise<RichPrompt | undefined>
  write(packet: RichPrompt): Promise<void>
  close(): void
}

/** One Windows clipboard item: ordinary Unicode text plus lossless image metadata.
 * No image paths, history files or background clipboard polling. */
export class WindowsClipboard implements ClipboardTransport {
  private controller = new AbortController()
  private async run(mode: "read" | "write", input = "") {
    if (this.controller.signal.aborted) throw new Error("Clipboard plugin closed")
    return new Promise<string>((resolve, reject) => {
      const child = spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", fileURLToPath(new URL("./clipboard.ps1", import.meta.url)), mode], {
        windowsHide: true, stdio: ["pipe", "pipe", "pipe"], signal: this.controller.signal,
      })
      const chunks: Buffer[] = []
      let bytes = 0, error = ""
      const timer = setTimeout(() => { child.kill(); reject(new Error("Clipboard timed out")) }, 10000)
      child.stdout.on("data", (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > MAX_CLIPBOARD_BYTES) { child.kill(); reject(new Error("Image selection is too large for the clipboard")); return }
        chunks.push(chunk)
      })
      child.stderr.on("data", chunk => { if (error.length < 4096) error += chunk.toString() })
      child.on("error", reason => { clearTimeout(timer); reject(reason) })
      child.stdin.on("error", () => {}) // The process error/exit supplies the useful diagnostic.
      child.on("close", code => {
        clearTimeout(timer)
        if (code !== 0) reject(new Error(error.trim() || "Could not access the Windows clipboard"))
        else resolve(Buffer.concat(chunks).toString("utf8"))
      })
      child.stdin.end(input, "utf8")
    })
  }
  async read() {
    return parseRichPrompt(JSON.parse(await this.run("read")))
  }
  async write(packet: RichPrompt) {
    const json = JSON.stringify(packet)
    if (Buffer.byteLength(json) > MAX_CLIPBOARD_BYTES) throw new Error("Image selection is too large for the clipboard")
    await this.run("write", json)
  }
  close() { this.controller.abort() }
}
