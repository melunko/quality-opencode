import type { Plugin } from "@opencode/plugin/tui"
import { createSignal, For, Show } from "solid-js"

export interface Action { label: string; hint?: string; primary?: boolean; run: () => void }
const accent = (context: Plugin.Context) => context.theme.text.action?.primary?.base ?? context.theme.text.base
export function Button(props: { context: Plugin.Context; action: Action }) {
  const [hovered, setHovered] = createSignal(false)
  const raised = () => props.context.theme.background?.raised
  return (
    <box paddingX={1} flexShrink={0} backgroundColor={hovered() ? raised()?.max ?? raised()?.high : raised()?.high}
      onMouseOver={() => setHovered(true)} onMouseOut={() => setHovered(false)} onMouseDown={event => { event.stopPropagation(); event.preventDefault(); props.action.run() }}>
      <text fg={props.action.primary || hovered() ? accent(props.context) : props.context.theme.text.base} wrapMode="none">
        {props.action.label}<Show when={props.action.hint}><span style={{ fg: props.context.theme.text.muted }}> {props.action.hint}</span></Show>
      </text>
    </box>
  )
}
/** A quiet row of choices above the message field. */
export function ChoiceRow(props: { context: Plugin.Context; title: string; actions: Action[] }) {
  return (
    <box flexDirection="row" flexWrap="wrap" columnGap={1} paddingX={2} paddingBottom={1}>
      <text fg={props.context.theme.text.muted}>{props.title}</text>
      <For each={props.actions}>{action => <Button context={props.context} action={action} />}</For>
    </box>
  )
}
export function PlanCard(props: { context: Plugin.Context; title: string; question: string; actions: Action[] }) {
  return (
    <box flexDirection="column" border={["left"]} borderColor={accent(props.context)} backgroundColor={props.context.theme.background?.raised?.base} paddingX={2} paddingY={1} marginBottom={1} gap={1}>
      <text fg={props.context.theme.text.base}><b>{props.title}</b> <span style={{ fg: props.context.theme.text.muted }}>{props.question}</span></text>
      <box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1}><For each={props.actions}>{action => <Button context={props.context} action={action} />}</For></box>
    </box>
  )
}
export interface Picture { label: string; open?: () => void; remove: () => void }
/** One chip per picture in the message: the name enlarges it, the cross removes it. */
export function Pictures(props: { context: Plugin.Context; title: string; pictures: Picture[]; extra?: Action }) {
  return (
    <box flexDirection="row" flexWrap="wrap" columnGap={1} paddingX={2} paddingBottom={1}>
      <text fg={props.context.theme.text.muted}>{props.title}</text>
      <For each={props.pictures}>{picture => (
        <box flexDirection="row" flexShrink={0}>
          <Button context={props.context} action={{ label: picture.label, run: () => picture.open?.() }} />
          <Button context={props.context} action={{ label: "×", run: picture.remove }} />
        </box>
      )}</For>
      <Show when={props.extra}>{extra => <Button context={props.context} action={extra()} />}</Show>
    </box>
  )
}
export function Warning(props: { context: Plugin.Context; text: string }) {
  const color = () => props.context.theme.text.feedback?.warning?.base ?? accent(props.context)
  return <box paddingX={2} paddingBottom={1}><text fg={color()}>▲ {props.text}</text></box>
}
export interface Card { title: string; hint: string; run: () => void }
export function Cards(props: { context: Plugin.Context; cards: Card[]; footer: string; columns: number }) {
  const [hovered, setHovered] = createSignal(-1)
  const raised = () => props.context.theme.background?.raised
  return (
    <box flexDirection="column" alignItems="center" gap={1} paddingTop={1}>
      <box flexDirection="row" flexWrap="wrap" justifyContent="center" columnGap={2} rowGap={1}>
        <For each={props.cards}>{(card, index) => (
          <box width={props.columns} height={2} flexDirection="column" paddingX={1} border={["left"]} borderColor={hovered() === index() ? accent(props.context) : props.context.theme.text.muted}
            backgroundColor={hovered() === index() ? raised()?.high : raised()?.base} onMouseOver={() => setHovered(index())} onMouseOut={() => setHovered(-1)}
            onMouseDown={event => { event.stopPropagation(); event.preventDefault(); card.run() }}>
            <text fg={props.context.theme.text.base} wrapMode="none"><b>{card.title}</b></text>
            <text fg={props.context.theme.text.muted} wrapMode="none">{card.hint}</text>
          </box>
        )}</For>
      </box>
      <text fg={props.context.theme.text.muted}>{props.footer}</text>
    </box>
  )
}
