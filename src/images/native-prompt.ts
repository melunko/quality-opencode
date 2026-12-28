import { getOwner } from "solid-js"
import type { TextareaRenderable } from "@opentui/core"
import type { Prompt } from "./rich-prompt.ts"

export interface NativePrompt {
  readonly current: Prompt
  readonly focused: boolean
  readonly mode: string
  set(prompt: Prompt): void
  reset(): void
}
export interface NativeClipboard {
  read(): Promise<{ mime: string; data: string } | undefined>
  write(text: string): Promise<unknown>
}

/** OpenCode 2.1.1 compatibility boundary. Public slots do not yet expose draft files.
 * Read the inherited PromptRef/Clipboard contexts by shape, never minified names.
 * Only the focused native prompt whose text matches the renderer may be changed. */
export function nativeContexts(): object[] {
  const values = new Set<object>()
  for (let owner = getOwner(); owner; owner = owner.owner) {
    if (!owner.context) continue
    for (const key of Reflect.ownKeys(owner.context)) {
      const value = owner.context[key as keyof typeof owner.context]
      if (value && typeof value === "object") values.add(value)
    }
  }
  return [...values]
}

export function nativePrompt(values: Iterable<object>, input: TextareaRenderable): NativePrompt | undefined {
  for (const value of values) {
    const ref = value as { current?: NativePrompt; set?: unknown }
    if (typeof ref.set !== "function") continue
    const prompt = ref.current
    if (prompt && typeof prompt.set === "function" && typeof prompt.reset === "function" && prompt.focused
      && prompt.mode === "normal" && prompt.current?.text === input.plainText && Array.isArray(prompt.current.pasted)) return prompt
  }
}

export function nativeClipboard(values: Iterable<object>): NativeClipboard | undefined {
  for (const value of values) {
    const clipboard = value as NativeClipboard
    if (typeof clipboard.read === "function" && typeof clipboard.write === "function") return clipboard
  }
}

/** Keep native edit history when replacing/rehydrating attachment state. */
export function setPrompt(ref: NativePrompt, input: TextareaRenderable, prompt: Prompt, replace: boolean) {
  const original = input.setText
  input.setText = text => { if (replace) input.editBuffer.replaceText(text) }
  try { ref.set(clonePrompt(prompt)) } finally { input.setText = original }
}

export function clonePrompt(prompt: Prompt): Prompt { return JSON.parse(JSON.stringify(prompt)) }
