import test from "node:test"
import assert from "node:assert/strict"
import { changedPaths, clip, clipStart, elapsed, openSteps, panelWidth, parseSteps, pictureBytes, readTurn, recentPictures, remind, thousands, trail, visibleSteps, type Message, type Pace, type Step } from "../src/live.ts"

const tool = (id: string, name: string, status: string, input: unknown, content: unknown[] = []) => ({ type: "tool", id, name, state: { status, input, content } })
const answer = (...content: unknown[]) => ({ id: "m", type: "assistant", time: { created: 1 }, content }) as Message
const picture = { type: "file", mime: "image/png", name: "C:\\work\\tab1.png", uri: "data:image/png;base64," }
const list = (...states: Step["state"][]) => ({
  steps: states.map((state, index) => ({ title: `Step ${index + 1}`, state })),
  todos: states.map((state, index) => ({ content: `Step ${index + 1}`, status: { done: "completed", active: "in_progress", pending: "pending" }[state] })),
})

test("a turn is read as steps, actions and pictures", () => {
  const turn = readTurn([answer(
    tool("1", "read", "completed", { path: "C:\\work\\tab1.png" }, [{ type: "text", text: "ok" }, picture]),
    tool("2", "todowrite", "completed", list("done", "active")),
    tool("3", "read", "completed", { path: "src/a.ts" }), tool("4", "read", "completed", { path: "src/b.ts" }),
    tool("5", "shell", "error", { command: "npm test" }),
    tool("6", "shell", "completed", { command: "python -c \"\nimport os\nprint(1)\"" }),
    tool("7", "patch", "completed", { patchText: "*** Begin Patch\n*** Update File: src/a.ts\n@@\n*** Add File: b.ts\n+x\n*** End Patch" }),
    tool("8", "write", "streaming", ""),
  )], true)
  assert.deepEqual(turn.steps, list("done", "active").steps)
  assert.deepEqual(turn.pictures, [{ id: "m/1/1", name: "tab1.png", path: "C:\\work\\tab1.png", message: "m", part: "1", index: 1 }])
  assert.deepEqual(trail(turn.actions, 9), [
    { verb: "look", what: ["tab1.png"], state: "done" }, { verb: "read", what: ["a.ts", "b.ts"], state: "done" },
    { verb: "run", what: ["npm test"], state: "failed" }, { verb: "run", what: ["python"], state: "done" },
    { verb: "change", what: ["a.ts, b.ts"], state: "done" }, { verb: "write", what: [], state: "running" },
  ])
  assert.equal(turn.mood, undefined)
})
test("a call that was cut off by the user is not shown as running", () => {
  assert.equal(readTurn([answer(tool("1", "shell", "running", { command: "npm test" }))], false).actions[0]!.state, "failed")
})
test("lists from models are read with care", () => {
  assert.equal(parseSteps(undefined), undefined)
  assert.equal(parseSteps({ todos: "all" }), undefined)
  assert.equal(parseSteps({ todos: [null, { content: " " }] }), undefined)
  assert.deepEqual(parseSteps({ todos: [{ content: "Add  the\nprices", status: "doing" }, { content: "Old idea", status: "cancelled" }] }), [{ title: "Add the prices", state: "pending" }])
})
test("only an unfinished list is carried over to the next message", () => {
  const open = answer(tool("1", "todowrite", "completed", list("done", "pending"))), closed = answer(tool("2", "todowrite", "completed", list("done", "done")))
  assert.deepEqual(openSteps([closed, open]), list("done", "pending").steps)
  assert.equal(openSteps([open, closed]), undefined)
  const dropped = answer(tool("3", "todowrite", "completed", { todos: [{ content: "Step 1", status: "cancelled" }] }))
  assert.equal(openSteps([open, dropped]), undefined)
  assert.deepEqual(readTurn([open, dropped], true).steps, [])
})
test("the active step stays in view in a long list", () => {
  const steps = list("done", "done", "done", "done", "active", "pending", "pending", "pending").steps
  const { before, shown, after } = visibleSteps(steps, 5)
  assert.ok(shown.some(step => step.state === "active"))
  assert.equal(before + shown.length + after, steps.length)
  assert.deepEqual(visibleSteps(steps, 8), { before: 0, shown: steps, after: 0 })
})
test("a picture is taken from the complete message only", () => {
  const wanted = readTurn([answer(tool("1", "read", "completed", { path: "tab1.png" }, [picture]))], true).pictures[0]!
  assert.equal(pictureBytes(answer(tool("1", "read", "completed", {}, [picture])), wanted), undefined)
  assert.deepEqual([...pictureBytes(answer(tool("1", "read", "completed", {}, [{ ...picture, uri: "data:image/png;base64,AQID" }])), wanted)!], [1, 2, 3])
})
test("short texts for narrow windows", () => {
  assert.equal(clip("zażółć gęślą", 7), "zażółć…")
  assert.equal(elapsed(59_900), "59 s")
  assert.equal(elapsed(125_000), "2:05")
})
test("the model is reminded when its list is missing or stands still, but not by a command the user can read", () => {
  const pace = new Map<string, Pace>()
  const calls = (...tools: string[]) => tools.map(tool => remind(pace, "s", tool) ? "!" : ".").join("")
  assert.equal(calls("read", "shell", "write", "write", "read", "read", "read"), "..!....") // once, then it may go on without
  assert.equal(calls("todowrite", "write", "write", "shell", "grep", "read", "read"), "....!..")
  assert.equal(calls("todowrite", "write", "write", "todowrite", "read", "read"), "......")
})
test("the latest pictures come from both sides, oldest first, each file once", () => {
  const sent = { id: "u", type: "user", time: { created: 1 }, files: [{ data: "aGk=", mime: "image/png", name: "mine.png" }, { data: "", mime: "text/plain", name: "a.txt" }] } as Message
  const looked = (id: string, name: string) => ({ ...answer(tool("1", "read", "completed", {}, [{ ...picture, name }])), id }) as Message
  const names = (messages: Message[], count = 3) => recentPictures(messages, count).map(item => item.name)
  assert.deepEqual(names([looked("a", "one.png"), sent, looked("b", "two.png")]), ["one.png", "mine.png", "two.png"])
  assert.deepEqual(names([looked("a", "one.png"), looked("b", "two.png"), looked("c", "one.png")]), ["two.png", "one.png"])
  assert.deepEqual(names([looked("a", "one.png"), sent, looked("b", "two.png")], 1), ["two.png"])
  assert.equal(Buffer.from(pictureBytes(sent, recentPictures([sent], 1)[0]!)!).toString(), "hi")
})
test("without git the changed files come from the agent's edits", () => {
  const messages = [answer(
    tool("1", "write", "completed", { path: "C:\\work\\src\\a.ts" }), tool("2", "edit", "completed", { filePath: "b.ts" }), tool("3", "edit", "error", { path: "c.ts" }),
    tool("4", "read", "completed", { path: "d.ts" }), tool("5", "patch", "completed", { patchText: "*** Update File: src/a.ts\n*** Add File: e.ts" }),
  )]
  assert.deepEqual(changedPaths(messages, "c:/work"), ["e.ts", "src/a.ts", "b.ts"])
  assert.equal(clipStart("src/components/button.ts", 10), "…button.ts"); assert.equal(clipStart("a.ts", 10), "a.ts")
})
test("the side panel grows with the window and leaves most of it to the conversation", () => {
  assert.deepEqual([121, 150, 200, 400].map(panelWidth), [42, 45, 60, 80])
  assert.deepEqual([9_440, 99_960, 128_000].map(tokens => thousands(tokens, "en")), ["9.4", "100", "128"]); assert.equal(thousands(12_700, "pl"), "12,7")
})
