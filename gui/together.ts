import ui from "@opencode/ui"

/** What a mod says about itself to the others. The search entries go along, so that settings search finds them on any mod's turn. */
interface Mod { id: string; name: string; order: number; entries: { id: string; title: string }[] }
/** Which mod the shared page shows; the latest one counts. */
interface Turn { id: string; target?: string; at: number }
interface Page { id: string; name: () => string; hint: () => string; icon: IconName; order: number; entries: () => { id: string; title: string }[]; render: (view: View, props: SettingsPageProps) => UiNode | null | undefined }

const MODS = "reip.mods", TURNS = "reip.turns"

/**
 * One settings page for all of Reip's mods, with a tab for each. This file is the same in every one of them.
 * The app gives a page to one mod only, so the page belongs to the mod whose tab is open and moves when another tab is picked.
 */
export function together(ctx: WindowContext, page: Page) {
  const { Contracts, Layout, I18n } = ctx.services
  let listed: Contribution | undefined, turn: Contribution | undefined, own: { key: string; handle: Contribution } | undefined, answered = 0
  const mods = () => Contracts.List<Mod>(MODS).sort((a, b) => a.order - b.order)
  const latest = () => Contracts.List<Turn>(TURNS).sort((a, b) => a.at - b.at).at(-1)

  function list() {
    const before = listed
    listed = Contracts.Register<Mod>(MODS, { id: page.id, name: page.name(), order: page.order, entries: page.entries() })
    before?.Withdraw()
  }
  function open(id = page.id, target?: string) {
    const before = turn
    turn = Contracts.Register<Turn>(TURNS, { id, at: (latest()?.at ?? 0) + 1, ...(target ? { target } : {}) })
    before?.Withdraw()
    settle()
  }
  /** Takes the page or gives it up. */
  function settle() {
    const all = mods(), wish = latest(), shown = all.find(mod => mod.id === wish?.id) ?? all[0]
    if (shown?.id !== page.id) { own?.handle.Withdraw(); own = undefined; return }
    const title = all.length < 2 ? page.name() : I18n.Locale().id.startsWith("pl") ? "Mody Reip" : "Reip mods"
    const entries = all.flatMap(mod => mod.entries.map(entry => mod.id === page.id ? entry : { id: `${mod.id}/${entry.id}`, title: entry.title, description: mod.name }))
    const key = JSON.stringify([title, page.hint(), entries])
    if (own?.key !== key) {
      own?.handle.Withdraw()
      own = { key, handle: ctx.AddSettingsPage({ id: "main", title, description: page.hint(), icon: all.length < 2 ? page.icon : "cube", entries, render: (view, props) => {
        const [other, target] = props.target?.split("/") ?? []
        if (target && other) task.defer(() => open(other, target))
        const tabs = mods()
        return ui.col({ w: "full", gap: 24 }, [
          tabs.length > 1 ? ui.row({ w: "full", wrap: true, gap: 6 }, tabs.map(mod => ui.button({ key: `reip-tab-${mod.id}`, text: mod.name, size: "normal", variant: mod.id === page.id ? "contrast" : "neutral", pressed: mod.id === page.id, onPress: view.Handler(() => { if (mod.id !== page.id) open(mod.id) }) }))) : null,
          page.render(view, props),
        ])
      } }) }
    }
    if (wish && wish.id === page.id && wish.at > answered) { answered = wish.at; Layout.OpenSettings(wish.target ? `main#${wish.target}` : "main"); if (all.length > 1) task.delay(0.05, () => Layout.Focus(`reip-tab-${page.id}`)) } // the app would leave the keyboard in its search field
  }
  list(); settle()
  Contracts.RegistryChanged(MODS).Connect(settle)
  Contracts.RegistryChanged(TURNS).Connect(settle)
  I18n.Changed.Connect(() => { list(); settle() })
  return (target?: string) => open(page.id, target)
}
