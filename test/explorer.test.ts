import test from "node:test"
import assert from "node:assert/strict"
import { nameStep } from "../src/explorer.ts"

const program = "C:\\Users\\Łucja\\npm\\opencode.exe", there = () => true, gone = () => false
test("the name is registered once and repaired when its program is gone", () => {
  assert.equal(nameStep(undefined, program, true, false, gone), "write")
  for (const garbled of ["?ucja", "Lucja", "\uFFFDucja", "Łucja"]) assert.equal(nameStep(`C:\\Users\\${garbled}\\npm\\OpenCode.exe`, program, true, false, gone), undefined, garbled)
  assert.equal(nameStep("C:\\Users\\Anna\\npm\\opencode.exe", program, true, false, gone), "write")
  assert.equal(nameStep("C:\\old\\opencode.exe", program, true, false, gone), "write")
})
test("another program keeps its entry until the user asks", () => {
  assert.equal(nameStep("C:\\Desktop App\\OpenCode.exe", program, true, false, there), undefined)
  assert.equal(nameStep("C:\\Desktop App\\OpenCode.exe", program, true, true, there), "write")
  assert.equal(nameStep("C:\\Desktop App\\OpenCode.exe", program, false, true, there), undefined)
  assert.equal(nameStep(program, program, false, true, there), "remove")
})
test("a copy that runs from source registers nothing", () => { assert.equal(nameStep(undefined, "C:\\bun\\bun.exe", true, true, gone), undefined) })
