/**
 * A prompt to copy often has a log or a command in a block of its own. Models fence both blocks with three backticks,
 * so the inner one ends the outer one and the prompt falls into pieces. Asked for four (prompts.ts), DeepSeek still
 * did it in 3 of 9 answers. This gives the outer block its fourth backtick while the answer comes in.
 */
/** Blocks of words. What a block of code holds is no block of its own. */
const words = /^(text|txt|plain|plaintext|markdown|md|prompt)?$/i
const fence = /^(\s*)(`{3,})([^`]*)$/

/** Takes an answer piece by piece and gives it back; only what may be a fence waits for the end of its line. */
export function wholeBlocks(): { push: (text: string) => string; end: () => string } {
  let rest = "", before = "", started = false
  /** The open block: how many backticks end it, whether it got one more, and whether a block inside it is open. */
  let open: { ticks: number; wider: boolean; inner: boolean } | undefined
  /** A fence that opens an inner block or ends the outer one: the line below it tells. */
  let waiting = ""
  const wider = (line: string) => line.replace(/`{3,}/, "````")
  const settle = (next: string) => {
    const line = waiting
    waiting = ""
    if (!line) return ""
    if (next.trim()) { open!.inner = true; return line }
    open = undefined
    return wider(line)
  }
  const read = (line: string): string => {
    const out = settle(line), found = fence.exec(line.trimEnd()), last = before
    before = line
    if (!found) return out + line
    const ticks = found[2]!.length, info = found[3]!.trim()
    if (!open) {
      const wide = ticks === 3 && words.test(info)
      open = { ticks, wider: wide, inner: false }
      return out + (wide ? wider(line) : line)
    }
    if (!open.wider) { if (!info && ticks >= open.ticks) open = undefined; return out + line }
    if (open.inner) { if (!info) open.inner = false; return out + line }
    if (info) { open.inner = true; return out + line }
    if (ticks === 3 && (!last.trim() || last.trimEnd().endsWith(":"))) { waiting = line; return out }
    open = undefined
    return out + wider(line)
  }
  return {
    push(text) {
      let out = ""
      rest += text
      for (let at = rest.indexOf("\n"); at >= 0; at = rest.indexOf("\n")) {
        const line = rest.slice(0, at + 1)
        rest = rest.slice(at + 1)
        if (started) { before += line; out += line; started = false } else out += read(line)
      }
      if (rest && (started || !/^\s*(`{0,2}|`{3,}[^`]*)$/.test(rest))) {
        if (!started) { out += settle(rest); before = "" }
        before += rest; out += rest; rest = ""; started = true
      }
      return out
    },
    end() {
      const line = rest
      rest = ""
      return (line ? read(line) : "") + settle("")
    },
  }
}

interface Chunk { choices?: { delta?: { content?: string | null; tool_calls?: unknown }; finish_reason?: string | null }[] }
/** The same for an answer in the format of chat completions. What needs no change passes as it came. */
export function whole(answer: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder(), encoder = new TextEncoder(), blocks = wholeBlocks()
  let rest = "", last: Chunk = {}
  return answer.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, out) {
      const send = (event: string) => out.enqueue(encoder.encode(event))
      rest += decoder.decode(bytes, { stream: true })
      const events = rest.split(/(?<=\n\r?\n)/)
      rest = /\n\r?\n$/.test(rest) ? "" : events.pop() ?? ""
      for (const event of events) {
        const data = /^data:(.*)$/m.exec(event)?.[1]?.trim()
        let chunk: Chunk | undefined
        try { chunk = JSON.parse(data ?? "") as Chunk } catch { /* a comment, or the end */ }
        const choice = chunk?.choices?.[0], said = choice?.delta?.content
        if (chunk && choice) last = chunk
        let text = said ? blocks.push(said) : ""
        if (choice?.finish_reason || choice?.delta?.tool_calls || data === "[DONE]") {
          const left = blocks.end()
          if (said) text += left
          else if (left) send(`data: ${JSON.stringify({ ...last, usage: undefined, choices: [{ index: 0, delta: { role: "assistant", content: left }, finish_reason: null }] })}\n\n`)
        }
        if (said && text !== said) send(`data: ${JSON.stringify({ ...chunk, choices: [{ ...choice, delta: { ...choice!.delta, content: text } }] })}\n\n`)
        else send(event)
      }
    },
    flush(out) {
      const left = blocks.end()
      if (left) out.enqueue(encoder.encode(`data: ${JSON.stringify({ ...last, usage: undefined, choices: [{ index: 0, delta: { content: left }, finish_reason: null }] })}\n\n`))
      if (rest) out.enqueue(encoder.encode(rest))
    },
  }))
}
