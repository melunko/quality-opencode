import test from "node:test"
import assert from "node:assert/strict"
import { addAsk, askAgent } from "../src/ask.ts"

test("Ask is an agent beside Build and Plan that may only ask", () => {
  const agents = new Map<string, any>()
  addAsk({ update: (id: string, change: (agent: object) => void) => { const agent = { permissions: [{ action: "*", resource: "*", effect: "allow" }] }; change(agent); agents.set(id, agent) } } as never)
  const { name, mode, permissions } = agents.get(askAgent)
  assert.deepEqual({ name, mode }, { name: "Ask", mode: "primary" })
  assert.deepEqual(permissions.map(({ action, effect }: any) => [action, effect]), [["*", "deny"], ["question", "allow"]])
})
