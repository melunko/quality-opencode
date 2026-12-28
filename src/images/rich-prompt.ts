export interface Mention { start: number; end: number; text: string }
export interface FilePart { uri: string; name?: string; mention?: Mention }
export interface Prompt {
  text: string
  files?: FilePart[]
  agents?: { name: string; mention?: Mention }[]
  skills?: { id: string; mention?: Mention }[]
  pasted: { text: string; source: Mention }[]
}
export type Piece = { text: string } | { label: string; uri: string; name?: string }
export interface RichPrompt { version: 1; text: string; pieces: Piece[] }
export const MAX_CLIPBOARD_BYTES = 96 * 1024 * 1024
export const imageLabel = /^\[Image ([1-9]\d*)\]$/
const imageURI = /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/

export function parseRichPrompt(value: unknown): RichPrompt | undefined {
  if (!value || typeof value !== "object") return
  const packet = value as RichPrompt
  if (packet.version !== 1 || typeof packet.text !== "string" || !Array.isArray(packet.pieces) || packet.pieces.length > 1024) return
  let size = packet.text.length, images = 0
  for (const piece of packet.pieces) {
    if (!piece || typeof piece !== "object") return
    if ("text" in piece) {
      if (typeof piece.text !== "string") return
      size += piece.text.length
    } else {
      if (typeof piece.label !== "string" || !imageLabel.test(piece.label) || typeof piece.uri !== "string" || !imageURI.test(piece.uri)) return
      if (piece.name !== undefined && (typeof piece.name !== "string" || piece.name.length > 4096)) return
      size += piece.uri.length
      images++
    }
    if (size > MAX_CLIPBOARD_BYTES) return
  }
  if (!images || packet.pieces.map(piece => "text" in piece ? piece.text : piece.label).join("") !== packet.text) return
  return packet
}

/** Only real, completely selected attachment marks become images. Literal labels stay text. */
export function copyPrompt(
  prompt: Prompt,
  range: { start: number; end: number },
  slice: (start: number, end: number) => string,
  expand: (text: string) => string,
  marks: { start: number; end: number; label: string }[],
): RichPrompt | undefined {
  const pieces: Piece[] = []
  let position = range.start
  for (const mark of marks.toSorted((a, b) => a.start - b.start)) {
    if (mark.start < position || mark.end > range.end) continue
    const file = prompt.files?.find(file => file.mention?.start === mark.start && file.mention.end === mark.end && file.mention.text === mark.label)
    if (!file || !imageURI.test(file.uri)) continue
    if (position < mark.start) pieces.push({ text: expand(slice(position, mark.start)) })
    pieces.push({ label: mark.label, uri: file.uri, ...(file.name ? { name: file.name } : {}) })
    position = mark.end
  }
  if (position < range.end) pieces.push({ text: expand(slice(position, range.end)) })
  if (!pieces.some(piece => "uri" in piece)) return
  return { version: 1, pieces, text: pieces.map(piece => "text" in piece ? piece.text : piece.label).join("") }
}

/** Offsets belong to OpenTUI's edit buffer, not UTF-16 or terminal screen rows. */
export function pastePrompt(
  current: Prompt,
  range: { start: number; end: number },
  packet: RichPrompt,
  slice: (start: number, end: number) => string,
  measure: (text: string) => number,
): { prompt: Prompt; cursor: number } {
  const removed = (mention?: Mention) => mention && mention.start < range.end && mention.end > range.start
  const retained = (current.files ?? []).filter(file => !removed(file.mention))
  let number = Math.max(0, ...retained.map(file => Number(imageLabel.exec(file.mention?.text ?? "")?.[1] ?? 0)))
  let text = "", length = 0
  const files: FilePart[] = []
  for (const piece of packet.pieces) {
    if ("text" in piece) { text += piece.text; length += measure(piece.text); continue }
    const label = `[Image ${++number}]`, start = range.start + length
    length += measure(label)
    files.push({ uri: piece.uri, name: piece.name, mention: { start, end: range.start + length, text: label } })
    text += label
  }
  const delta = length - (range.end - range.start)
  const remap = (mention: Mention): Mention => mention.start >= range.end
    ? { ...mention, start: mention.start + delta, end: mention.end + delta } : { ...mention }
  const mentions = <T extends { mention?: Mention }>(parts: T[] | undefined) => parts?.filter(part => !removed(part.mention))
    .map(part => ({ ...part, ...(part.mention ? { mention: remap(part.mention) } : {}) }))
  return {
    prompt: {
      ...current,
      text: slice(0, range.start) + text + slice(range.end, measure(current.text)),
      files: [...(mentions(retained) ?? []), ...files],
      agents: mentions(current.agents),
      skills: mentions(current.skills),
      pasted: current.pasted.filter(part => !removed(part.source)).map(part => ({ ...part, source: remap(part.source) })),
    },
    cursor: range.start + length,
  }
}
