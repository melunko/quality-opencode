import test from "node:test"
import assert from "node:assert/strict"
import { addNotes, type Now, type Sent } from "../src/notes.ts"
import { defaults } from "../src/settings.ts"
import { openSteps, parseSteps, type Message, type Step } from "../src/steps.ts"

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
/** What goes to the model: u is the user, p the program, a letter a call, "say" an answer with words, and every call has its result. */
const sent = (...turns: string[]): Sent[] => turns.flatMap((turn): Sent[] => turn === "u" || turn === "p" ? [{ id: turn, role: "user", content: [{ type: "text", text: "hi" }] }]
  : [{ role: "assistant", content: [{ type: "reasoning", text: "hm" }, ...turn.startsWith("say") ? [{ type: "text", text: "Found it." }] : [], { type: "tool-call", name: turn.replace("say ", ""), input: turn === "todowrite" ? list("done", "pending") : {} }] }, { role: "tool", content: [{ type: "tool-result", result: { type: "text", value: "ok" } } as never] }])
const times = (count: number, turn = "read") => Array<string>(count).fill(turn)
/** The notes in a conversation: which step each stands before, and its words. */
function notes(turns: string[], settings: Partial<typeof defaults> = {}, now: Partial<Now> = {}) {
  const messages = sent(...turns), show = addNotes(messages, { ...defaults, ask: "off", ...settings }, { people: new Set(["u"]), question: true, steps: false, mute: false, working: true, ...now })
  const found = messages.filter(({ role }) => role !== "assistant").flatMap((message, step) => { const text = /<system-update>[^]*<\/system-update>/.exec(JSON.stringify(message))?.[0]; return text ? [{ step, text }] : [] })
  return { messages, show, steps: found.map(({ step }) => step), last: found.find(({ step }) => step === turns.length - 1)?.text ?? "" }
}
test("a silent model gets a note every few steps, and one that talks gets none", () => {
  assert.deepEqual(notes(["u", ...times(13)]).steps, [0, 5, 6, 10, 11]); assert.match(notes(["u", ...times(5)]).last, /5 steps\. Together with/); assert.doesNotMatch(notes(["u", ...times(5)]).last, /list/)
  assert.match(notes(["u", "todowrite", ...times(4)]).last, /todowrite list/)
  assert.deepEqual(notes(["u", ...times(20, "say read")]).steps, [0]); assert.deepEqual(notes(["u", ...times(4), "question", ...times(4)]).steps, [0]); assert.deepEqual(notes(["u", ...times(9)], { notes: false }).steps, [])
})
test("a mute model writes a note with every call, and some of them are shown", () => {
  const next = (count: number, first = "u") => notes([first, ...times(count)], {}, { mute: true })
  assert.deepEqual(Array.from({ length: 5 }, (_, count) => next(count).show), [true, false, true, true, true]); assert.match(next(0).last, /`a_note` of your first/); assert.match(next(2).last, /`a_note` of your next/)
  assert.ok(!notes(["u"], { notes: false }, { mute: true }).show); assert.ok(!notes(["u"]).show); assert.ok(!next(0, "p").show)
})
test("the question belongs before the first change, and only after a message of the user", () => {
  const asks = (...turns: string[]) => /question tool/.test(notes(turns, { ask: "balanced" }).last)
  assert.match(notes(["u"], { ask: "balanced" }).last, /question tool.*what you are going to do/); assert.ok(asks("u", "say read")); assert.doesNotMatch(notes(["u", "say read"], { ask: "balanced" }).last, /going to do/)
  for (const turn of [["u", "say edit"], ["u", "say read", "question"], ["u", ...times(6, "say read")], ["p"], ["u", "say read", "p"]]) assert.ok(!asks(...turn), turn.join())
  assert.equal(notes(["u"], { ask: "off", notes: false }).last, ""); assert.doesNotMatch(notes(["u"], { ask: "balanced" }, { question: false }).last, /question/); assert.notEqual(notes(["u"], { ask: "always" }).last, notes(["u"], { ask: "balanced" }).last)
})
test("at the start the agent hears about the list and about attached files, and only then", () => {
  assert.match(notes(["u"], {}, { steps: true }).last, /todowrite as soon as/); assert.doesNotMatch(notes(["u", "say read"], {}, { steps: true }).last, /todowrite/)
  for (const last of [notes(["u"], { live: false }, { steps: true }).last, notes(["u"]).last, notes(["p"], {}, { steps: true }).last]) assert.doesNotMatch(last, /todowrite/)
  const says = (text: string) => { const messages: Sent[] = [{ id: "u", role: "user", content: [{ type: "text", text }] }]; addNotes(messages, defaults, { people: new Set(["u"]), question: true, steps: true, mute: true, working: true }); return messages[0]!.content.at(-1)!.text! }
  assert.match(says("It crashes\nAttached file: `C:\\my logs\\a (1).txt`\nAttached file: `b.txt`"), /attached `C:\\my logs\\a \(1\)\.txt`, `b\.txt`\. Look/)
  assert.doesNotMatch(says("What does Attached file: `x` mean?"), /user attached/)
})
test("every request starts with exactly the words of the one before, so nothing is paid for twice and no thought is lost", () => {
  const turns = ["u", ...times(7), "say edit", "read", "p", "read", "u", "read", "todowrite", ...times(8), "question", "read"]
  for (const mute of [true, false]) for (let step = 1; step < turns.length; step++) {
    const before = notes(turns.slice(0, step), { ask: "balanced" }, { mute, steps: true }).messages, after = notes(turns.slice(0, step + 1), { ask: "balanced" }, { mute, steps: true }).messages
    assert.deepEqual(after.slice(0, before.length), before, `step ${step}`)
  }
  const work = notes(turns, { ask: "balanced" }).messages, summary = notes(turns, { ask: "balanced" }, { working: false }).messages
  assert.deepEqual(summary.slice(0, -1), work.slice(0, -1))
})
test("a note goes after the results of a step, whatever they are", () => {
  for (const [result, wanted] of [[{ type: "json", value: { a: 1 } }, "text"], [{ type: "error", value: "no" }, "error"], [{ type: "content", value: [{ type: "file" }] }, "content"]] as const) {
    const messages = [...sent("u"), { role: "assistant", content: [{ type: "tool-call", name: "a" }, { type: "tool-call", name: "b" }] }, { role: "tool", content: [{ type: "tool-result" }] }, { role: "tool", content: [{ type: "tool-result", result }] }] as Sent[]
    addNotes(messages, defaults, { people: new Set(["u"]), question: true, steps: true, mute: false, working: true })
    assert.doesNotMatch(JSON.stringify(messages[2]), /system-update/); assert.match(JSON.stringify(messages[3]), /system-update/); assert.equal((messages[3]!.content[0] as unknown as { result: { type: string } }).result.type, wanted)
  }
})
