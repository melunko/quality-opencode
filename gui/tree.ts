export interface Commit { hash: string; parents: string[]; when: number; subject: string; sent: boolean; files: number; add: number; del: number; names: string[] }
export interface Branch { name: string; tip: string; made?: number; remote: boolean; commits: number; files: number; add: number; del: number }
/** One point of the tree: a commit, or the end of a branch that has none of its own there. */
export interface Node {
  key: string
  commit?: Commit
  row: number
  /** 0 is the main branch; others stand right of it (positive) or left. */
  lane: number
  /** Branches that end here. */
  tips: Branch[]
  /** The end of the branch in use. */
  here: boolean
  /** Two branches come together. */
  joins: boolean
  /** The first commit of a branch. */
  opens: boolean
  /** Belongs to a branch that has been joined into another. */
  joined: boolean
}
/** A strand between two points, or from above the oldest one. `bendLast` keeps it beside until the end. */
export interface Edge { from?: Node; to: Node; bendLast: boolean; on: boolean; faint: boolean }
export interface Tree { nodes: Node[]; edges: Edge[] }

const right = [1, 2, -1, 3, -2, 4, -3, 5, -4, 6, -5, 7, -6], left = [-1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7]

/** Oldest first; the branch in use comes last, so its end is at the bottom. */
export function layout(commits: Commit[], branches: Branch[], head?: string, trunk?: string): Tree {
  const by = new Map(commits.map(commit => [commit.hash, commit])), lane = new Map<string, number>(), joined = new Set<string>()
  const current = branches.find(item => item.name === head), main = branches.find(item => item.name === trunk) ?? current
  /** Back along first parents, as far as no lane is taken. */
  const chain = (hash?: string) => { const list: string[] = []; for (let at = hash; at && by.has(at) && !lane.has(at); at = by.get(at)!.parents[0]) list.push(at); return list }
  for (const hash of chain(main?.tip)) lane.set(hash, 0)
  const own = new Set(current === main ? [] : chain(current?.tip))

  // A commit never comes before its parents, whatever the clocks said
  const order: string[] = [], seen = new Set<string>()
  const emit = (first: string) => { const stack = [first]; while (stack.length) { const at = stack.at(-1)!, wait = seen.has(at) ? [] : by.get(at)!.parents.filter(parent => by.has(parent) && !seen.has(parent)); if (wait.length) stack.push(...wait.reverse()); else { stack.pop(); if (!seen.has(at)) { seen.add(at); order.push(at) } } } }
  const old = [...commits].sort((a, b) => a.when - b.when).map(commit => commit.hash)
  for (const hash of old) if (!own.has(hash) && hash !== current?.tip) emit(hash)
  for (const hash of old) emit(hash)
  const row = new Map(order.map((hash, at) => [hash, at])), last = order.length

  const taken = new Map<number, [number, number][]>()
  const reserve = (sides: number[], top: number, low: number) => { const free = sides.find(side => !(taken.get(side) ?? []).some(([a, b]) => a < low && b > top)) ?? sides.at(-1)!; taken.set(free, [...taken.get(free) ?? [], [top, low]]); return free }
  const put = (list: string[], sides: number[], low: number) => { if (!list.length) return; const free = reserve(sides, row.get(by.get(list.at(-1)!)!.parents[0] ?? "") ?? -1, low); for (const hash of list) lane.set(hash, free) }
  const tip = current && by.has(current.tip) ? current.tip : undefined
  /** The end of the branch in use hangs below its last commit when that point is somebody else's too, or not the last one. */
  const hangs = !!current && (!tip || row.get(tip) !== last - 1 || current !== main && !own.size || branches.some(item => item !== current && item.tip === tip))
  put(order.filter(hash => own.has(hash)).reverse(), right, last)
  // From the newest, so that a branch joined into a joined one finds its parent placed
  for (const hash of [...order].reverse()) for (const parent of by.get(hash)!.parents.slice(1)) { const side = chain(parent); for (const at of side) joined.add(at); put(side, right, row.get(hash)!) }
  for (const item of branches) if (item !== main && item !== current) { const list = chain(item.tip); put(list, left, list.length ? row.get(list[0]!)! + .5 : 0) }
  for (const hash of order) if (!lane.has(hash)) put(chain(hash), left, last) // reachable only through a part of the history that is not shown

  const nodes = order.map((hash, at): Node => {
    const commit = by.get(hash)!, first = commit.parents[0]
    return { key: hash, commit, row: at, lane: lane.get(hash)!, tips: branches.filter(item => item.tip === hash && !(hangs && item === current)), here: !hangs && hash === tip, joins: commit.parents.length > 1, opens: !!first && by.has(first) && lane.get(first) !== lane.get(hash), joined: joined.has(hash) }
  })
  const node = new Map(nodes.map(item => [item.key, item])), edges: Edge[] = []
  for (const item of nodes) {
    const parents = item.commit!.parents
    parents.forEach((parent, at) => { const from = node.get(parent); if (from) edges.push({ from, to: item, bendLast: at > 0, on: own.has(item.key), faint: at > 0 || item.joined }) })
    if (parents.length && !node.has(parents[0]!)) edges.push({ to: item, bendLast: false, on: own.has(item.key), faint: item.joined })
  }
  const loose = (branch: Branch, here: boolean) => {
    const from = node.get(branch.tip), side = from && (branch === main || own.has(branch.tip)) ? from.lane : reserve(here ? right : left, from?.row ?? -1, here ? last : .5)
    const end: Node = { key: `end:${branch.name}`, row: nodes.length, lane: side, tips: [branch], here, joins: false, opens: false, joined: false }
    edges.push({ ...(from ? { from } : {}), to: end, bendLast: false, on: here && branch !== main, faint: false })
    return end
  }
  // An old branch whose commits are further back than what is shown
  for (const item of branches) if (item !== current && !by.has(item.tip)) nodes.unshift(loose(item, false))
  if (current && hangs) nodes.push(loose(current, true))
  nodes.forEach((item, at) => { item.row = at })
  return { nodes, edges }
}

export interface Sizes { here: number; main: number; tip: number; commit: number }
export interface Label { left: number; top: number; w: number; h: number; align: "start" | "end"; /** Lines for the subject. */ lines: number }
export interface Place { x: number; y: number; size: number; label: Label }
/** From x, y to tx, ty. The app stops a program that computes for a quarter of a second, so the way between is worked out only when it is looked at. */
export interface Strand { edge: Edge; x: number; y: number; tx: number; ty: number; readonly spots: Spot[] }
export interface Plan { tight: boolean; height: number; places: Map<Node, Place>; strands: Strand[] }
/** x, y and direction. */
export type Spot = [x: number, y: number, angle: number]

/** Points one apart along a strand that leaves straight down, bends over and arrives straight down. */
export function strand(x: number, y: number, tx: number, ty: number, bendLast: boolean): Spot[] {
  const bend = x === tx ? 0 : Math.min(ty - y, 96), from = bendLast ? ty - bend : y, spots: Spot[] = [], down = Math.PI / 2
  for (let at = y; at < from; at++) spots.push([x, at, down])
  if (bend) {
    const steps = Math.ceil((bend + Math.abs(tx - x)) / 5); let ax = x, ay = from, rest = 0
    for (let step = 1; step <= steps; step++) {
      const t = step / steps, u = 1 - t, bx = u * u * u * x + 3 * u * u * t * x + 3 * u * t * t * tx + t * t * t * tx, by = from + bend * (3 * u * u * t * .72 + 3 * u * t * t * .28 + t * t * t)
      const far = Math.hypot(bx - ax, by - ay), angle = Math.atan2(by - ay, bx - ax)
      for (; rest < far; rest++) spots.push([ax + (bx - ax) * rest / far, ay + (by - ay) * rest / far, angle])
      rest -= far; ax = bx; ay = by
    }
  }
  for (let at = from + bend; at <= ty; at++) spots.push([tx, at, down])
  return spots
}

export const TAG = 26, LINE = 19, KIND = 17
const EDGE = 16, AIR = 12
/** Where everything goes in a panel this wide: beside each other where there is room, else all words in one column. */
export function plan(tree: Tree, width: number, sizes: Sizes, small: Sizes): Plan {
  const lanes = tree.nodes.map(node => node.lane), low = Math.min(0, ...lanes), high = Math.max(0, ...lanes), span = high - low
  // As far apart as the words allow
  for (const apart of width < 440 ? [] : low === high ? [0] : [190, 150, 120, 95]) {
    if (span * apart + 380 > width) continue
    const wide = arrange(tree, sizes, lane => low === high ? Math.round(width * .4) : Math.round(width / 2 + (lane - (low + high) / 2) * apart), width)
    if ([...wide.places.values()].every(({ label }) => label.w >= 150)) return wide
  }
  const gap = Math.max(12, Math.min(30, (width - 230) / Math.max(1, span)))
  return arrange(tree, small, lane => Math.round(small.here / 2 + 6 + (lane - low) * gap), width, small.here / 2 + 6 + span * gap)
}
/** @param column where the lanes end, when all words stand right of them. */
function arrange({ nodes, edges }: Tree, sizes: Sizes, across: (lane: number) => number, width: number, column?: number): Plan {
  const size = (node: Node) => node.here ? sizes.here : node.tips.length ? node.lane === 0 ? sizes.main : sizes.tip : sizes.commit
  const places = new Map<Node, Place>(), fits = column === undefined ? 20 : (width - column - 50) / 7.6
  let y = 0, before = 0
  for (const node of nodes) {
    const lines = !node.commit ? 0 : node.commit.subject.length > fits ? 2 : 1, h = (node.tips.length + (node.opens && node.joined ? 1 : 0)) * TAG + lines * LINE + KIND, half = Math.max(h, size(node)) / 2
    y += before ? before + half + (node.here && column === undefined ? 40 : 16) : half + 34
    before = half
    places.set(node, { x: across(node.lane), y: Math.round(y), size: size(node), label: { left: 0, top: Math.round(y - h / 2), w: 0, h, align: "start", lines } })
  }
  const strands = edges.map((edge): Strand => {
    const to = places.get(edge.to)!, from = edge.from && places.get(edge.from)!, ty = to.y - (edge.to.tips.length ? to.size * .3 : 0)
    const [x, y] = from ? [from.x, from.y + (edge.from!.tips.length ? from.size * .3 : 0)] : [to.x, Math.max(0, to.y - 90)]
    let spots: Spot[] | undefined
    return { edge, x, y, tx: to.x, ty, get spots() { return spots ??= strand(x, y, to.x, ty, edge.bendLast) } }
  })
  for (const [, place] of places) {
    const { x, size: big, label } = place, clear = big / 2 + 10
    if (column !== undefined) { label.left = Math.round(Math.max(column + sizes.commit / 2, x + big / 2) + AIR); label.w = Math.max(60, width - label.left - EDGE); continue }
    // Words never lie on a strand: each side ends where the first one passes at their height
    let from = EDGE, to = width - EDGE
    const high = label.top - 6, low = label.top + label.h + 6, passes = (at: number) => { if (at > x + clear) to = Math.min(to, at - AIR); else if (at < x - clear) from = Math.max(from, at + AIR) }
    for (const strand of strands) {
      if (strand.y > low || strand.ty < high) continue
      if (strand.x === strand.tx) passes(strand.x)
      else for (const [at, y] of strand.spots) if (y >= high && y <= low) passes(at)
    }
    const onRight = to - (x + big / 2 + AIR), onLeft = x - big / 2 - AIR - from
    label.align = onLeft > onRight * 1.15 && onRight < 250 ? "end" : "start"
    label.w = Math.round(Math.min(260, Math.max(onRight, label.align === "end" ? onLeft : 0)))
    if (label.align === "end") label.w = Math.round(Math.min(260, onLeft))
    label.left = Math.round(label.align === "end" ? x - big / 2 - AIR - label.w : x + big / 2 + AIR)
  }
  return { tight: column !== undefined, height: Math.round(y + before + 24), places, strands }
}
