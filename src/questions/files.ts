import { execFile } from "node:child_process"
import { open } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { MAX_IMAGE_BYTES, validateImage, type ImageInput } from "./images.ts"
import { powershell } from "../system.ts"

// Constant script, never interpolated with filenames or user text.
const picker = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Filter = 'Images (*.png;*.jpg;*.jpeg;*.gif;*.webp)|*.png;*.jpg;*.jpeg;*.gif;*.webp'
$dialog.Multiselect = $true
$dialog.CheckFileExists = $true
$dialog.RestoreDirectory = $true
try {
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    ConvertTo-Json -Compress -InputObject @($dialog.FileNames)
  } else { '[]' }
} finally { $dialog.Dispose() }
`

export function pickImages(signal: AbortSignal): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile(powershell, ["-NoProfile", "-NonInteractive", "-STA", "-Command", picker],
      { windowsHide: true, signal, encoding: "utf8", maxBuffer: 256 * 1024 }, (error, stdout) => {
        if (error) { reject(error); return }
        try {
          const files: unknown = JSON.parse(stdout.replace(/^\uFEFF/, "").trim())
          if (!Array.isArray(files) || files.some(file => typeof file !== "string")) throw new Error("Invalid file picker response")
          resolve(files)
        } catch (error) { reject(error) }
      })
  })
}

export async function loadImage(filename: string, signal: AbortSignal): Promise<ImageInput> {
  signal.throwIfAborted()
  const file = await open(filename, "r")
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw new Error("pictureType")
    if (stat.size > MAX_IMAGE_BYTES) throw new Error("pictureTooBig")
    // Bound the read even if the selected file grows after stat().
    const bytes = Buffer.alloc(MAX_IMAGE_BYTES + 1)
    let length = 0
    while (length < bytes.length) {
      signal.throwIfAborted()
      const result = await file.read(bytes, length, bytes.length - length, length)
      if (!result.bytesRead) break
      length += result.bytesRead
    }
    const image = { id: randomUUID(), name: path.basename(filename), data: bytes.subarray(0, length).toString("base64") }
    validateImage(image)
    return image
  } finally { await file.close() }
}
