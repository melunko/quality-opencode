import assert from "node:assert/strict"
import { test } from "node:test"
import { draw, tiles } from "../gui/strand.ts"
import { layout, plan, type Branch, type Commit, type Plan, type Tree } from "../gui/tree.ts"

const commit = (hash: string, when: number, ...parents: string[]): Commit => ({ hash, parents, when, subject: `Commit ${hash} says what it is about`, sent: true, files: 1, add: 1, del: 0, names: ["a.ts"] })
const branch = (name: string, tip: string): Branch => ({ name, tip, remote: false, commits: 1, files: 1, add: 1, del: 0 })
const full = { here: 132, main: 66, tip: 92, commit: 34 }, small = { here: 58, main: 38, tip: 44, commit: 24 }
const at = (tree: Tree, key: string) => tree.nodes.find(node => node.key === key)!
const rows = (tree: Tree) => tree.nodes.map(node => node.key).join(" ")

// main: a b m d, "old" (c) joined at m, "other" from b, "mine" in use from d
const commits = [commit("a", 1), commit("b", 2, "a"), commit("c", 3, "a"), commit("m", 4, "b", "c"), commit("x", 5, "b"), commit("d", 6, "m"), commit("y", 5.5, "d"), commit("z", 8, "y")]
const branches = [branch("main", "d"), branch("mine", "z"), branch("other", "x")]
/** Nothing covers the words: neither other words, nor ornaments, nor (where words stand beside their points) strands. */
function clean(map: Plan, width: number) {
  const places = [...map.places.values()]
  for (const { label } of places) { assert.ok(label.w >= 60 && label.left >= 0 && label.left + label.w <= width, `words within ${width}`); assert.ok(label.top >= 0 && label.top + label.h <= map.height) }
  for (const one of places) for (const other of places) {
    const { label } = one
    if (one !== other && !map.tight) assert.ok(!(Math.abs(other.x - Math.max(label.left, Math.min(label.left + label.w, other.x))) < other.size / 2 - 6 && Math.abs(other.y - Math.max(label.top, Math.min(label.top + label.h, other.y))) < other.size / 2 - 6), "an ornament on words")
    if (one !== other) assert.ok(label.top + label.h <= other.label.top || other.label.top + other.label.h <= label.top || label.left + label.w <= other.label.left || other.label.left + other.label.w <= label.left, "words on words")
  }
  if (!map.tight) for (const { label } of places) for (const { spots } of map.strands) for (const [x, y] of spots) assert.ok(!(x > label.left && x < label.left + label.w && y > label.top && y < label.top + label.h), "a strand on words")
}

test("the oldest is at the top and the branch in use ends at the bottom", () => {
  const tree = layout(commits, branches, "mine", "main")
  assert.equal(rows(tree), "a b c m x d y z")
  assert.deepEqual([at(tree, "a").lane, at(tree, "b").lane, at(tree, "m").lane, at(tree, "d").lane], [0, 0, 0, 0])
  assert.ok(at(tree, "z").here && at(tree, "z").lane > 0 && at(tree, "x").lane < 0)
  assert.deepEqual(tree.nodes.filter(node => node.tips.length).map(node => node.tips[0]!.name), ["other", "main", "mine"])
})
test("a joined branch leaves to the side and comes back", () => {
  const tree = layout(commits, branches, "mine", "main"), c = at(tree, "c")
  assert.ok(c.joined && c.opens && c.lane !== 0 && at(tree, "m").joins)
  assert.ok(tree.edges.some(edge => edge.from === at(tree, "a") && edge.to === c && !edge.bendLast) && tree.edges.some(edge => edge.from === c && edge.to === at(tree, "m") && edge.bendLast))
})
test("the main branch in use ends at the bottom too", () => {
  const tree = layout(commits.slice(0, 6), [branch("main", "d"), branch("other", "x")], "main", "main")
  assert.ok(tree.nodes.at(-1)!.here && tree.nodes.at(-1)!.lane === 0)
})
test("a branch without commits of its own hangs from where it was made", () => {
  const tree = layout(commits.slice(0, 6), [branch("main", "d"), branch("new", "d")], "new", "main"), end = tree.nodes.at(-1)!
  assert.equal(end.key, "end:new"); assert.ok(end.here && end.lane > 0 && !end.commit)
  assert.equal(at(tree, "d").tips.map(item => item.name).join(), "main")
  assert.ok(tree.edges.some(edge => edge.from === at(tree, "d") && edge.to === end))
})
test("an old branch beyond what is shown, no commits, and a single commit", () => {
  const old = layout(commits, [...branches, branch("ancient", "gone")], "mine", "main")
  assert.equal(old.nodes[0]!.key, "end:ancient")
  assert.deepEqual(layout([], [], "main", "main"), { nodes: [], edges: [] })
  assert.equal(layout(commits, branches, undefined, "main").nodes.some(node => node.here), false)
  for (const width of [900, 640, 480, 360, 280]) clean(plan(layout(commits.slice(0, 1), [branch("main", "a")], "main", "main"), width, full, small), width)
})
test("words are never covered, in any width", () => {
  const many = [...commits, commit("p", 7, "a"), commit("q", 7.1, "b"), commit("r", 7.2, "d")]
  for (const width of [1200, 900, 640, 480, 360, 280]) {
    clean(plan(layout(commits, branches, "mine", "main"), width, full, small), width)
    clean(plan(layout(many, [...branches, branch("p", "p"), branch("q", "q"), branch("r", "r")], "mine", "main"), width, full, small), width)
  }
})
test("a long history is drawn in parts the app can draw", () => {
  const long = Array.from({ length: 300 }, (_, at) => commit(`c${at}`, at, ...(at ? [`c${at - 1}`] : []))), tree = layout(long, [branch("main", "c299")], "main", "main")
  assert.equal(tree.nodes.length, 300)
  const map = plan(tree, 640, full, small)
  for (const line of ["pearls", "stars", "clouds", "candy", "yarn", "chain", "comic", "orbit", "neon", "pixels", "kelp", "zodiac", "thorns", "layers", "checks", ""]) {
    const parts = tiles(map.strands.flatMap(({ spots }) => draw(line ? { line, on: "#ff0000", off: "#00ff00" } : undefined, spots, true, "accent")), 960, 1440)
    assert.equal(parts.reduce((sum, part) => sum + part.h, 0), 480, line)
    for (const { shapes, h } of parts) { assert.ok(shapes.length <= 2048); for (const shape of shapes) for (const [, y] of shape.points ?? []) assert.ok(y! > -200 && y! < h + 200) }
  }
})
test("ornaments hang freely in a panel of the usual width, words stand in a column in a narrow one", () => {
  const tree = layout(commits, branches, "mine", "main")
  assert.deepEqual([900, 640, 480, 320].map(width => plan(tree, width, full, small).tight), [false, false, true, true])
})
