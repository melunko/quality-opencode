import test from "node:test"
import assert from "node:assert/strict"
import { detailOf, shorten, START, workOf, type Message } from "../src/work.ts"
import { defaults, normalize } from "../src/settings.ts"

const folder = "D:\\shop"
const tool = (id: string, name: string, input: Record<string, unknown>, state: object = {}) => ({ type: "tool", id, name, state: { status: "completed", input, content: [], ...state } })
const text = (value: string) => ({ content: [{ type: "text", text: value }] })
const talk: Message[] = [
  { id: "u1", type: "user", text: "First" },
  { id: "a1", type: "assistant", content: [{ type: "text", text: "Looking." }, tool("t1", "read", { path: "D:\\shop\\list.js" }, text("Read file D:\\shop\\list.js, lines 1-2\n1: const a = 1\n2: ")), tool("t2", "read", { path: "D:/shop/shots/a.png" }, { content: [{ type: "file", mime: "image/png", uri: "data:image/png;base64,AAAA" }] })] },
  { id: "u2", type: "user", text: "Second" },
  { id: "a2", type: "assistant", content: [
    tool("t3", "todowrite", { todos: [] }), tool("t4", "question", {}),
    tool("t5", "shell", { command: "npm test" }, { ...text("D:\\shop\\list.test.js failed"), metadata: { exit: 1 } }),
    { type: "text", text: " Fixed. " }, tool("t6", "edit", { filePath: "D:\\shop\\list.js" }, { metadata: { files: [{ file: "D:\\shop\\list.js", patch: "@@ -1 +1 @@\n-a\n+b", additions: 1, deletions: 1 }] } }),
    tool("t7", "shell", { command: "slow" }, { status: "running" }), tool("t8", "glob", { pattern: "*.md" }, text("No files found")), tool("t9", "read", { path: "D:\\shop" }, text("Read directory D:\\shop, entries 1-2\nshots\\\nlist.js"))] },
]

test("everything done stands under the words it followed, and nothing is left out", () => {
  const { parts, more } = workOf(talk, folder, 10)
  assert.equal(more, false)
  assert.deepEqual(parts.map(part => [part.who, part.text, part.steps.map(step => `${step.kind}:${step.name}:${step.state}`)]), [
    ["you", "First", []], ["agent", "Looking.", ["read:list.js:done", "picture:shots/a.png:done"]],
    ["you", "Second", ["command::failed"]], ["agent", "Fixed.", ["edit:list.js:done", "command::running", "search:*.md:done", "folder:shop:done"]]])
  const steps = parts.flatMap(part => part.steps)
  assert.equal(steps[0]!.text, "const a = 1\n") // the numbers are drawn beside it
  assert.equal(steps[2]!.text, "list.test.js failed")
  assert.deepEqual([steps[3]!.add, steps[3]!.del], [1, 1])
  assert.equal(steps[5]!.text, "")
  assert.equal(steps[6]!.text, "shots\\\nlist.js")
})
test("a long conversation starts with its last questions", () => {
  const { parts, more } = workOf(talk, folder, 1)
  assert.equal(more, true); assert.equal(parts[0]!.text, "Second")
})
test("a long text and a picture come only when asked for", () => {
  const long = "x".repeat(START + 5), messages: Message[] = [{ id: "a", type: "assistant", content: [tool("t", "shell", { command: "big" }, text(long))] }, ...talk]
  const [first] = workOf(messages, folder, 10).parts
  assert.equal(first!.steps[0]!.text.length, START); assert.equal(first!.steps[0]!.cut, true)
  assert.equal(detailOf(messages, folder, "a", "t")!.text, long)
  assert.ok(!JSON.stringify(workOf(messages, folder, 10)).includes("base64"))
  assert.equal(detailOf(messages, folder, "a1", "t2")!.picture, "data:image/png;base64,AAAA")
  assert.equal(detailOf(messages, folder, "a1", "gone"), undefined)
})
test("a search says how much it found", () => {
  const found = (name: string, answer: string) => { const step = workOf([{ id: "a", type: "assistant", content: [tool("t", name, { pattern: "x" }, text(answer))] }], folder, 1).parts[0]!.steps[0]!; return [step.found, step.text] }
  assert.deepEqual(found("grep", "Found 2 matches\nD:\\shop\\a.js:\n  Line 1: x\n\n  Line 2: x"), [2, "a.js:\n  Line 1: x\n  Line 2: x"])
  assert.deepEqual(found("glob", "D:\\shop\\a.js\nD:\\shop\\b.js"), [2, "a.js\nb.js"])
  assert.deepEqual(found("grep", "No matches found"), [0, ""])
})
test("only the way to the project is cut from a path", () => {
  assert.equal(shorten("D:/shop/a.js D:\\shop\\b.js D:\\other\\c.js", "D:\\shop\\"), "a.js b.js D:\\other\\c.js")
  assert.equal(shorten("a", ""), "a")
})
test("the Work tab is on and complete until someone changes it", () => {
  assert.equal(normalize(undefined).work, true); assert.equal(normalize({ work: true }).chatPictures, false); assert.equal(normalize({ workSize: "huge" }).workSize, defaults.workSize)
  assert.deepEqual([normalize({ work: false }).work, normalize({ workReads: false }).workReads, normalize({ workSize: "most" }).workSize], [false, false, "most"])
})
