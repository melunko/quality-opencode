import test from "node:test"
import assert from "node:assert/strict"
import { openSteps, parseSteps, remind, type Message, type Pace, type Step } from "../src/steps.ts"

const tool = (id: string, name: string, status: string, input: unknown, content: unknown[] = []) => ({ type: "tool", id, name, state: { status, input, content } })
const answer = (...content: unknown[]) => ({ id: "m", type: "assistant", time: { created: 1 }, content }) as Message
const list = (...states: Step["state"][]) => ({
  steps: states.map((state, index) => ({ title: `Step ${index + 1}`, state })),
  todos: states.map((state, index) => ({ content: `Step ${index + 1}`, status: { done: "completed", active: "in_progress", pending: "pending" }[state] })),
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
})
test("the model is reminded when its list is missing or stands still, but not by a command the user can read", () => {
  const pace = new Map<string, Pace>()
  const calls = (...tools: string[]) => tools.map(tool => remind(pace, "s", tool) ? "!" : ".").join("")
  assert.equal(calls("read", "shell", "write", "write", "read", "read", "read"), "..!....") // once, then it may go on without
  assert.equal(calls("todowrite", "write", "write", "shell", "grep", "read", "read"), "....!..")
  assert.equal(calls("todowrite", "write", "write", "todowrite", "read", "read"), "......")
})
