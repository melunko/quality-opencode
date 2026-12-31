const values = new Uint8Array(128)
for (let at = 0; at < 64; at++) values["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charCodeAt(at)] = at

/** Base64 to bytes; the app has nothing of its own for it. Long pictures are read in parts, so that the window never waits. */
export async function decode(text: string, breathe: () => Promise<unknown>) {
  const length = text.endsWith("==") ? text.length - 2 : text.endsWith("=") ? text.length - 1 : text.length
  const bytes = new Uint8Array(Math.floor(length * 3 / 4))
  for (let from = 0, to = 0; from < length; from += 4) {
    if (from && from % 65536 === 0) await breathe()
    const four = values[text.charCodeAt(from)]! << 18 | values[text.charCodeAt(from + 1)]! << 12 | (from + 2 < length ? values[text.charCodeAt(from + 2)]! << 6 : 0) | (from + 3 < length ? values[text.charCodeAt(from + 3)]! : 0)
    bytes[to++] = four >> 16
    if (to < bytes.length) bytes[to++] = four >> 8 & 255
    if (to < bytes.length) bytes[to++] = four & 255
  }
  return bytes
}
