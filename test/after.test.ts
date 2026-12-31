import test from "node:test"
import assert from "node:assert/strict"
import os from "node:os"
import { build, offerFor } from "../src/after.ts"
import { defaults } from "../src/settings.ts"

const plan = `# Plan\n\n${Array.from({ length: 12 }, (_, index) => `${index + 1}. Zrób konkretną rzecz numer ${index + 1}`).join("\n")}`
function conversation(answer: object, info: object = {}) {
  const calls: [string, any][] = []
  const last = { id: "a1", type: "assistant", agent: "build", model: { providerID: "p", id: "m" }, content: [{ type: "text", text: "Gotowe." }], ...answer }
  const messages: object[] = [{ id: "u1", type: "user", text: "Zrób to" }, last]
  const record = (name: string, result?: unknown) => async (input: unknown) => { calls.push([name, input]); return result }
  const session = {
    get: async () => ({ location: { directory: os.tmpdir() }, model: { providerID: "p", id: "m" }, ...info }), context: async () => messages, form: { list: async () => [] },
    switchAgent: record("switchAgent"), prompt: record("prompt"), create: record("create", { id: "new" }),
  } as never
  return { session, calls, messages }
}
const edit = { type: "tool", name: "edit", id: "t", state: { status: "completed", input: {} } }
test("what is offered depends on the turn", async () => {
  const steps = async (answer: object, failed = false, change = {}) => (await offerFor(conversation(answer).session, { ...defaults, ...change }, "s", failed))?.steps
  assert.deepEqual((await steps({ content: [edit, { type: "text", text: "Zmienione." }] }))!.slice(0, 2), ["see", "test"])
  assert.deepEqual(await steps({ content: [{ type: "text", text: "Mam to zrobić?" }] }), ["doIt", "simpler"])
  assert.deepEqual(await steps({ agent: "ask", content: [{ type: "text", text: "Mam to zrobić?" }] }), ["simpler"], "Ask mode can do nothing")
  assert.deepEqual(await steps({}, true), ["again", "why"])
  assert.equal(await steps({}, false, { next: "off" }), undefined)
  assert.equal(await offerFor(conversation({}, { parentID: "p" }).session, defaults, "s", false), undefined, "not in a helper's conversation")
})
test("a finished plan is offered for building, also when next steps are off", async () => {
  const answer = { agent: "plan", content: [{ type: "text", text: plan }] }
  assert.equal((await offerFor(conversation(answer).session, { ...defaults, next: "off" }, "s", false))!.plan, true)
  assert.equal((await offerFor(conversation(answer).session, { ...defaults, plan: false }, "s", false))!.plan, false)
})
test("an approved plan is built here or in a new conversation, and never after the conversation moved on", async () => {
  const texts = { here: "Wykonaj", fresh: "Wykonaj ten plan." }, answer = { agent: "plan", content: [{ type: "text", text: plan }] }
  const here = conversation(answer)
  assert.equal(await build(here.session, { sessionID: "s", messageID: "a1", fresh: false }, texts), "s")
  assert.deepEqual(here.calls.map(([name]) => name), ["switchAgent", "prompt"])
  const fresh = conversation(answer)
  assert.equal(await build(fresh.session, { sessionID: "s", messageID: "a1", fresh: true }, texts), "new")
  assert.equal(fresh.calls[1]![1].text, `Wykonaj ten plan.\n\n${plan}`)
  const moved = conversation(answer); moved.messages.push({ id: "u2", type: "user", text: "Czekaj" })
  assert.equal(await build(moved.session, { sessionID: "s", messageID: "a1", fresh: false }, texts), undefined)
  assert.equal(moved.calls.length, 0)
})
