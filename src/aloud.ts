/**
 * DeepSeek cannot say anything while it calls a tool: through common gateways 1 of 2,800 steps had words beside the call,
 * however often it was asked. It fills in the fields of a call without fail, though. So it gets a field for a note, and
 * this turns the note back into words of the model, which the window shows between the calls.
 */
import { noteField } from "./prompts.ts"

/** OpenCode's own tools ignore a field they do not know. A tool of an MCP server may refuse it, and what `question` and `todowrite` carry is on the screen anyway. */
const tools = ["read", "grep", "glob", "shell", "edit", "write", "patch", "execute", "websearch"]
interface Tool { description: string; input: { type?: unknown; required?: readonly string[]; properties?: Record<string, unknown> } }

/**
 * Gives every call a note. The field comes first, so that it is there before a long file, and it is required, because an
 * optional one stays empty. Its name comes first too: Venice makes the model fill in the fields in alphabetical order.
 */
export function addField(offered: Record<string, Tool>): void {
  for (const name of tools) {
    const tool = offered[name]
    if (tool?.input.properties) offered[name] = { ...tool, input: { ...tool.input, required: ["a_note", ...tool.input.required ?? []], properties: { a_note: noteField, ...tool.input.properties } } }
  }
}

interface Chunk { choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; function?: { arguments?: string } }[] }; finish_reason?: string | null }[] }
const complete = /^\s*\{\s*"a_note"\s*:\s*("(?:[^"\\]|\\.)*")/, other = /^\s*\{\s*("(?!a_note")[^"]*"|\})/
/** Passes the answer of a model on as it comes, with the note of its first call in front of that call as words. Only for the format of chat completions. */
export function aloud(answer: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder(), encoder = new TextEncoder()
  let rest = "", input = "", done = false
  /** The number of the first call. Not every gateway counts from 0. */
  let first: number | undefined
  /** The beginning of the call, which waits until its note is complete. */
  let held: string[] = []
  return answer.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, out) {
      const send = (event: string) => out.enqueue(encoder.encode(event))
      rest += decoder.decode(bytes, { stream: true })
      const events = rest.split(/(?<=\n\r?\n)/)
      rest = /\n\r?\n$/.test(rest) ? "" : events.pop() ?? ""
      for (const event of events) {
        let chunk: Chunk | undefined
        if (!done) try { chunk = JSON.parse(/^data:(.*)$/m.exec(event)?.[1] ?? "") as Chunk } catch { /* a comment, or the end */ }
        const { delta, finish_reason: end } = chunk?.choices?.[0] ?? {}
        if (delta?.content?.trim()) done = true // it can speak after all
        for (const { index = 0, function: part } of delta?.tool_calls ?? []) if (index === (first ??= index)) input += part?.arguments ?? ""
        const note = done ? undefined : complete.exec(input)?.[1]
        if (note) {
          done = true
          let content = ""
          try { content = (JSON.parse(note) as string).trim() } catch { /* badly escaped: the call goes on without its note */ }
          if (content) send(`data: ${JSON.stringify({ ...chunk, usage: undefined, choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] })}\n\n`)
        }
        if (end || other.test(input)) done = true
        if (!done && (held.length || delta?.tool_calls)) { held.push(event); continue }
        for (const waiting of held) send(waiting)
        held = []
        send(event)
      }
    },
    flush(out) { for (const event of [...held, rest]) if (event) out.enqueue(encoder.encode(event)) },
  }))
}
