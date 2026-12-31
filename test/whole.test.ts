import test from "node:test"
import assert from "node:assert/strict"
import { whole, wholeBlocks } from "../src/whole.ts"

const pass = (text: string, size: number) => { const blocks = wholeBlocks(); let out = ""; for (let at = 0; at < text.length; at += size) out += blocks.push(text.slice(at, at + size)); return out + blocks.end() }
const same = (text: string, wanted = text) => { for (const size of [1, 2, 3, 5, 9999]) assert.equal(pass(text, size), wanted, `in pieces of ${size}`) }
const f = "```"

test("a prompt with a log and a command in it stays in one piece", () => {
  const inside = `Go on.\n\n${f}\nUncaught x\n  at y\n${f}\n\nRules:\n${f}powershell\nbuild\n${f}\n- After a change:\n  ${f}\n  build\n  ${f}\n- Ask.\n\nNext: fix it.\n`
  same(`Here:\n\n${f}text\n${inside}${f}\n\nDone.\n`, `Here:\n\n\`${f}text\n${inside}\`${f}\n\nDone.\n`)
  same(`${f}\n${inside}${f}`, `\`${f}\n${inside}\`${f}`)
  same(`${f}\nLog:\n${f}\nx\n${f}\n${f}\n`, `\`${f}\nLog:\n${f}\nx\n${f}\n\`${f}\n`)
})
test("blocks beside each other stay apart", () => {
  same(`${f}\none\n${f}\nand\n${f}\ntwo\n${f}\n\nend`, `\`${f}\none\n\`${f}\nand\n\`${f}\ntwo\n\`${f}\n\nend`)
  same(`${f}\na:\n${f}\n\nnow\n`, `\`${f}\na:\n\`${f}\n\nnow\n`)
  same(`Run:\n${f}sh\nls\n${f}\nThen:\n${f}js\nx:\n\n${f}\nyes\n`)
})
test("what is fenced well, and words with backticks, pass unchanged", () => {
  same(`\`${f}markdown\n${f}\nx\n${f}\n\`${f}\nUse \`a\` and ${f}b${f}.\n\n  \nlast \`\``)
  same(""); same("\n\n"); same("no end")
})
test("in a stream nothing gets lost, also in front of a call and without an end", async () => {
  const event = (delta: object, finish: string | null = null) => `data: ${JSON.stringify({ id: "x", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  const run = async (text: string) => {
    const bytes = new TextEncoder().encode(text)
    return new Response(whole(new ReadableStream({ start(control) { for (let at = 0; at < bytes.length; at += 7) control.enqueue(bytes.slice(at, at + 7)); control.close() } }))).text()
  }
  const said = (text: string) => [...text.matchAll(/^data: (\{.*)$/gm)].map(([, json]) => JSON.parse(json!).choices[0]?.delta?.content ?? "").join("")
  const plain = event({ role: "assistant", content: "Zażółć" }) + event({ reasoning: "x" }) + event({ content: " gęślą.\n" }) + event({}, "stop") + "data: [DONE]\n\n"
  assert.equal(await run(plain), plain)
  const parts = [f + "te", "xt\nLog:\n" + f, "\nx\n", f + "\nend\n", f].map(content => event({ content })).join(""), wanted = `\`${f}text\nLog:\n${f}\nx\n${f}\nend\n\`${f}`
  for (const tail of [event({}, "stop") + "data: [DONE]\n\n", event({ tool_calls: [{ index: 0 }] }), "data: [DONE]\n\n", ""]) assert.equal(said(await run(parts + tail)), wanted)
  const out = await run(parts + event({ tool_calls: [{ index: 0 }] }))
  assert.ok(out.lastIndexOf('"content"') < out.indexOf("tool_calls"))
})
