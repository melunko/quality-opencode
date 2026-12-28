import type { FormInfo } from "@opencode/client"
import type { Tool } from "@opencode/schema/tool"

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const MAX_IMAGES = 5
export const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_IMAGE_BYTES / 3)

export interface ImageInput { id: string; name: string; data: string }
export interface ImageSummary { id: string; name: string; mime: string; bytes: number }
interface Image extends ImageSummary { data: string }
export interface Call { sessionID: string; messageID: string; id: string }

export function imageMime(bytes: Uint8Array): string {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png"
  if (data.length >= 4 && data[0] === 255 && data[1] === 216 && data[2] === 255) return "image/jpeg"
  if (data.length >= 10 && ["GIF87a", "GIF89a"].includes(data.toString("ascii", 0, 6))) return "image/gif"
  if (data.length >= 16 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "image/webp"
  throw new Error("pictureType")
}

export function validateImage(input: ImageInput): Image {
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(input.id)) throw new Error("Invalid image identifier")
  if (!input.data || input.data.length > MAX_BASE64_LENGTH) throw new Error("pictureTooBig")
  // Avoid a nested/repeated Base64 regex: multi-megabyte images can exhaust the regexp stack.
  if (input.data.length % 4 || /[^A-Za-z0-9+/=]/.test(input.data)) throw new Error("Invalid image encoding")
  const bytes = Buffer.from(input.data, "base64")
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("pictureTooBig")
  if (bytes.toString("base64") !== input.data) throw new Error("Invalid image encoding")
  const name = input.name.split(/[\\/]/).at(-1)?.replace(/[\p{C}]/gu, "").trim().slice(0, 128) || "image"
  return { id: input.id, name, mime: imageMime(bytes), bytes: bytes.length, data: input.data }
}

export function questionCall(form: FormInfo): Call | undefined {
  const tool = form.metadata?.tool
  if (form.metadata?.kind !== "question" || !tool || typeof tool !== "object" || Array.isArray(tool)) return
  if (typeof tool.messageID !== "string" || typeof tool.id !== "string") return
  return { sessionID: form.sessionID, messageID: tool.messageID, id: tool.id }
}

const callKey = (call: Call) => JSON.stringify([call.sessionID, call.messageID, call.id])
const summary = ({ data: _data, ...image }: Image): ImageSummary => image

/** Images live only in memory until the original question returns. No extra chat prompt is sent. */
export class QuestionImages {
  private calls = new Map<string, { formID?: string; images: Map<string, Image> }>()
  private forms = new Map<string, FormInfo>()

  begin(call: Call) { this.calls.set(callKey(call), { images: new Map() }) }
  end(call: Call) {
    const key = callKey(call)
    const entry = this.calls.get(key)
    if (entry?.formID) this.forms.delete(JSON.stringify([call.sessionID, entry.formID]))
    this.calls.delete(key)
  }
  clear() { this.calls.clear(); this.forms.clear() }

  endSession(sessionID: string) {
    for (const key of this.calls.keys()) if (JSON.parse(key)[0] === sessionID) this.calls.delete(key)
    for (const [key, form] of this.forms) if (form.sessionID === sessionID) this.forms.delete(key)
  }

  register(form: FormInfo) {
    const entry = this.pending(form)
    if (!entry) return
    entry.formID = form.id
    this.forms.set(JSON.stringify([form.sessionID, form.id]), form)
  }

  settle(target: { sessionID: string; formID: string }) {
    this.forms.delete(JSON.stringify([target.sessionID, target.formID]))
  }

  cancel(target: { sessionID: string; formID: string }) {
    const form = this.forms.get(JSON.stringify([target.sessionID, target.formID]))
    const call = form && questionCall(form)
    if (call) this.end(call)
    this.settle(target)
  }

  find(target: { sessionID: string; formID: string }) {
    const form = this.forms.get(JSON.stringify([target.sessionID, target.formID]))
    if (!form || !this.pending(form)) throw new Error("pictureClosed")
    return form
  }

  private pending(form: FormInfo) {
    const call = questionCall(form)
    const entry = call && this.calls.get(callKey(call))
    if (!entry || (entry.formID !== undefined && entry.formID !== form.id)) return
    return entry
  }

  list(form: FormInfo) {
    const entry = this.pending(form)
    return { available: !!entry, images: entry ? [...entry.images.values()].map(summary) : [] }
  }

  add(form: FormInfo, input: ImageInput) {
    const entry = this.pending(form)
    if (!entry) throw new Error("pictureClosed")
    const image = validateImage(input)
    if (!entry.images.has(image.id) && entry.images.size >= MAX_IMAGES) throw new Error("pictureLimit")
    entry.formID = form.id
    entry.images.set(image.id, image)
    return this.list(form)
  }

  remove(form: FormInfo, id: string) {
    const entry = this.pending(form)
    if (!entry) throw new Error("pictureClosed")
    entry.images.delete(id)
    return this.list(form)
  }

  finish(call: Call, result: Tool.Result): Tool.Result {
    const images = [...(this.calls.get(callKey(call))?.images.values() ?? [])]
    if (!images.length) return result
    const content = typeof result.content === "string" ? [{ type: "text" as const, text: result.content }] : result.content ?? []
    return {
      ...result,
      content: [
        ...content,
        { type: "text", text: "The user also attached the following images as part of their answers to these questions:" },
        ...images.flatMap(image => [
          { type: "text" as const, text: `User attachment: ${image.name}` },
          { type: "file" as const, uri: `data:${image.mime};base64,${image.data}`, mime: image.mime, name: image.name },
        ]),
      ],
      metadata: { ...result.metadata, questionImages: images.map(summary) },
    }
  }
}
