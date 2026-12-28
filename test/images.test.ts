import assert from "node:assert/strict"
import { test } from "node:test"
import { copyPrompt, parseRichPrompt, pastePrompt, type Prompt } from "../src/images/rich-prompt.ts"

const red = "data:image/png;base64,cmVk", blue = "data:image/png;base64,Ymx1ZQ=="
const source: Prompt = {
  text: "hello [Image 7] and [Image 8] [Image 99]",
  files: [
    { uri: red, name: "red.png", mention: { start: 6, end: 15, text: "[Image 7]" } },
    { uri: blue, name: "blue.png", mention: { start: 20, end: 29, text: "[Image 8]" } },
  ], pasted: [],
}
function copy(start = 0, end = source.text.length) {
  return copyPrompt(source, { start, end }, (a, b) => source.text.slice(a, b), value => value,
    source.files!.map(file => ({ ...file.mention!, label: file.mention!.text })))
}

test("selection copies real image bytes; literal labels and partial chips stay text", () => {
  const packet = copy()!
  assert.equal(packet.text, source.text)
  assert.deepEqual(packet.pieces.filter(piece => "uri" in piece).map(piece => piece.uri), [red, blue])
  assert.equal(copy(0, 10), undefined)
  assert.deepEqual(copy(20, 29)?.pieces, [{ label: "[Image 8]", uri: blue, name: "blue.png" }])
  assert.equal(copy(30), undefined)
})

test("renumbers incoming images and shifts existing file, skill and pasted mentions", () => {
  const text = "[Image 2] @skill [Pasted ~3 lines] @file"
  const current: Prompt = {
    text, pasted: [{ text: "one\ntwo\nthree", source: { start: 17, end: 34, text: "[Pasted ~3 lines]" } }],
    files: [{ uri: blue, mention: { start: 0, end: 9, text: "[Image 2]" } }, { uri: "file:///code.ts", mention: { start: 35, end: 40, text: "@file" } }],
    skills: [{ id: "skill", mention: { start: 10, end: 16, text: "@skill" } }],
  }
  const result = pastePrompt(current, { start: 10, end: 10 }, copy(6, 15)!, (a, b) => text.slice(a, b), value => value.length)
  assert.equal(result.prompt.text, "[Image 2] [Image 3]@skill [Pasted ~3 lines] @file")
  assert.equal(result.prompt.files?.at(-1)?.uri, red)
  assert.equal(result.prompt.files?.at(-1)?.mention?.start, 10)
  assert.equal(result.prompt.files?.[1]?.mention?.start, 44)
  assert.equal(result.prompt.skills?.[0]?.mention?.start, 19)
  assert.equal(result.prompt.pasted[0]?.source.start, 26)
  assert.equal(result.cursor, 19)
  assert.equal(current.text, text)
})

test("replacing a selected attachment removes its old data and preserves unrelated files", () => {
  const packet = copy(20, 29)!
  const result = pastePrompt(source, { start: 6, end: 15 }, packet, (a, b) => source.text.slice(a, b), value => value.length)
  assert.equal(result.prompt.files?.length, 2)
  assert.ok(result.prompt.files?.every(file => file.uri === blue))
  assert.equal(result.prompt.files?.at(-1)?.mention?.text, "[Image 9]")
  assert.ok(result.prompt.text.includes("[Image 99]"))
})

test("text expansion does not reinterpret fake image labels inside a collapsed paste", () => {
  const text = "[Pasted ~3 lines] [Image 1]"
  const start = text.indexOf("[Image 1]")
  const prompt: Prompt = { text, pasted: [], files: [{ uri: red, mention: { start, end: start + 9, text: "[Image 1]" } }] }
  const packet = copyPrompt(prompt, { start: 0, end: text.length }, (a, b) => text.slice(a, b), value => value.replace("[Pasted ~3 lines]", "a\n[Image 4]\nb"), [{ start, end: start + 9, label: "[Image 1]" }])!
  assert.equal(packet.text, "a\n[Image 4]\nb [Image 1]")
  assert.equal(packet.pieces.filter(piece => "uri" in piece).length, 1)
})

test("clipboard input accepts only self-contained validated images and matching text", () => {
  const packet = copy()!
  assert.deepEqual(parseRichPrompt(JSON.parse(JSON.stringify(packet))), packet)
  for (const uri of ["file:///private.png", "https://example.com/image.png", "data:text/html;base64,abcd", "data:image/png;base64,not base64!"]) {
    assert.equal(parseRichPrompt({ version: 1, text: "[Image 1]", pieces: [{ label: "[Image 1]", uri }] }), undefined)
  }
  assert.equal(parseRichPrompt({ ...packet, text: "unrelated clipboard" }), undefined)
  assert.equal(parseRichPrompt({ ...packet, version: 2 }), undefined)
  assert.equal(parseRichPrompt({ version: 1, text: "[Image 1]", pieces: [{ text: "[Image 1]" }] }), undefined)
  assert.equal(parseRichPrompt(null), undefined)
})
