import test from "node:test"
import assert from "node:assert/strict"
import { dialogWidth, findModel } from "../src/dialogs.ts"

const providers = [{ id: "nano-gpt", name: "NanoGPT" }, { id: "openrouter", name: "OpenRouter" }]
const models = [
  { providerID: "nano-gpt", id: "arnict/flash-uncensored", name: "Flash Uncensored (FP8)" }, { providerID: "nano-gpt", id: "arnict/flash-uncensored:thinking", name: "Flash Uncensored (FP8) Thinking" },
  { providerID: "nano-gpt", id: "TEE/flash", name: "Flash TEE" }, { providerID: "nano-gpt", id: "flash", name: "Plain Flash" },
  { providerID: "nano-gpt", id: "deep/flash", name: "Deep-Flash" }, { providerID: "openrouter", id: "deep/flash", name: "Deep Flash (new)" },
  { providerID: "nano-gpt", id: "old/flash-1", name: "Old", status: "deprecated" },
]
test("a model is found by its ID, with a provider in front and by its page address", () => {
  const query = (text: string) => findModel(text, models, providers)?.query
  for (const text of ["arnict/flash-uncensored", "  Arnict/Flash-Uncensored\n", "nano-gpt/arnict/flash-uncensored", "https://nano-gpt.com/models/arnict/flash-uncensored/?ref=x#top"]) assert.equal(query(text), "Flash Uncensored (FP8) NanoGPT")
  assert.equal(query("arnict/flash-uncensored:thinking"), "Flash Uncensored (FP8) Thinking NanoGPT")
  assert.equal(query("tee/flash"), "Flash TEE NanoGPT") // the longest ID wins over "flash"
})
test("a model of several providers shows them all unless one is named", () => {
  assert.deepEqual(findModel("deep/flash", models, providers), { id: "deep/flash", query: "Deep Flash", rows: ["Deep-Flash NanoGPT", "Deep Flash (new) OpenRouter"] })
  assert.equal(findModel("openrouter/deep/flash", models, providers)?.query, "Deep Flash (new) OpenRouter")
})
test("ordinary words, unknown and retired models are left alone", () => {
  for (const text of ["", "/", "flash unc", "Flash Uncensored (FP8) NanoGPT", "arnict/flash-unc", "old/flash-1"]) assert.equal(findModel(text, models, providers), undefined, text)
})
test("a dialog follows the window only when it is told to", () => {
  assert.equal(dialogWidth(60, 200, true), 198); assert.equal(dialogWidth(60, 200, false), 60); assert.equal(dialogWidth(88, 50, false), 48)
})
