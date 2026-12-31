import test from "node:test"
import assert from "node:assert/strict"
import { addField, aloud } from "../src/aloud.ts"

type Delta = { role?: string; content?: string; reasoning?: string; tool_calls?: { index: number; id?: string; function: { name?: string; arguments?: string } }[] }
const event = (delta: Delta, finish: string | null = null) => `data: ${JSON.stringify({ id: "x", model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
const call = (text: string, index = 0) => event({ tool_calls: [{ index, ...text.startsWith("{") ? { id: `c${index}` } : {}, function: { ...text.startsWith("{") ? { name: "shell" } : {}, arguments: text } }] })
const end = `${event({}, "tool_calls")}data: [DONE]\n\n`
/** Sends the text in pieces of some size, as a network does, and reads what comes out. */
async function pass(text: string, size = 7): Promise<string> {
  const bytes = new TextEncoder().encode(text), pieces = Array.from({ length: Math.ceil(bytes.length / size) }, (_, index) => bytes.slice(index * size, (index + 1) * size))
  return new Response(aloud(new ReadableStream({ start(control) { for (const piece of pieces) control.enqueue(piece); control.close() } }))).text()
}
const said = (text: string) => [...text.matchAll(/^data: (\{.*)$/gm)].flatMap(([, json]) => { const { content } = JSON.parse(json!).choices[0].delta; return content ? [content] : [] })

test("the note comes out as words, in front of the call, and the call stays whole", async () => {
  const text = call('{"a_no') + call('te": "Sprawdzam \\"źródło\\" błędu.", "comm') + call('and": "ls"}') + end
  for (const size of [1, 7, 10_000]) {
    const out = await pass(text, size)
    assert.deepEqual(said(out), ['Sprawdzam "źródło" błędu.']); assert.ok(out.indexOf("Sprawdzam") < out.indexOf("tool_calls")); assert.equal(out.replace(/data: [^\n]*"content"[^\n]*\n\n/, ""), text)
  }
})
test("only the note of the first call is read out", async () => {
  assert.deepEqual(said(await pass(call('{"a_note": "one", "path": "a"}') + call('{"a_note": "two", "path": "b"}', 1) + end)), ["one"])
})
test("a badly escaped note costs only itself, and calls may be counted from 1", async () => {
  for (const note of ["a\nb", "it\\'s", "\t"]) { const text = call(`{"a_note": "${note}", "path": "a"}`) + end; assert.equal(await pass(text), text) }
  assert.deepEqual(said(await pass(call('{"a_note": "one", "path": "a"}', 1) + call('{"a_note": "two", "path": "b"}', 2) + end)), ["one"])
})
test("everything else passes unchanged", async () => {
  for (const text of [call('{"path": "a"}') + end, call('{"a_note": "", "path": "a"}') + end, call("{}") + end, event({ content: "I look." }) + call('{"a_note": "again", "path": "a"}') + end, event({ content: "Done." }) + event({}, "stop"), ": ping\n\ndata: [DONE]\n\n", "data: {broken\n\n", call('{"a_note": "never finis'), "no events at all"]) assert.equal(await pass(text), text)
})
test("the tools of OpenCode get the field first and required, others stay as they are", () => {
  const tool = () => ({ description: "d", input: { type: "object", required: ["path"], properties: { path: {} } } }), tools = { read: tool(), question: tool(), ghidra_open: tool() }
  addField(tools)
  // Some providers have the fields filled in by alphabet, so no field of a tool may come before it: background is the first.
  assert.equal(["background", "caseSensitive", "code", ...tools.read.input.required].sort()[0], "a_note")
  assert.deepEqual(tools.read.input.required, ["a_note", "path"]); assert.deepEqual(Object.keys(tools.read.input.properties), ["a_note", "path"]); assert.deepEqual([tools.question, tools.ghidra_open], [tool(), tool()])
})
