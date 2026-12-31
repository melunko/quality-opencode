import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, rmSync } from "node:fs"
import path from "node:path"
import { problem, project } from "./repo.ts"

test("an unsent commit comes apart and can come back", async () => {
  const { git, commit, act, state, text, write } = project({ remote: true }), tip = commit("wrong", "one.txt", "new text")
  await act("undo")
  let now = await state(); assert.equal(now.commits[0]!.subject, "two"); assert.deepEqual(now.changes.names, ["one.txt"]); assert.equal(text("one.txt"), "new text")
  assert.deepEqual([now.undone?.kind, now.undone?.name, now.undone?.subject], ["commit", "main", "wrong"])
  write("later.txt", "typed since"); assert.equal(await act("restore"), undefined); now = await state()
  assert.equal(git("rev-parse", "HEAD"), tip); assert.equal(now.undone, undefined); assert.deepEqual(now.changes.names, ["later.txt"], "newer work stays")
  await act("undo"); commit("other"); assert.equal(await act("restore"), "main-2", "the branch went on, so it comes back beside it"); assert.equal(git("rev-parse", "main-2"), tip)
})
test("a sent commit gets its opposite, and that can be taken back", async () => {
  const { git, commit, act, state, text, write } = project({ remote: true }), tip = commit("sent", "one.txt", "new"); await act("send")
  write("x.txt", "x"); await assert.rejects(act("undo"), problem("dirty")); rmSync(path.join(git("rev-parse", "--show-toplevel"), "x.txt"))
  await act("undo"); assert.equal(text("one.txt"), "one"); assert.equal(git("rev-parse", "HEAD^"), tip); assert.equal((await state()).ahead, 1)
  await act("restore"); assert.equal(git("rev-parse", "HEAD"), tip); assert.equal(text("one.txt"), "new")
})
test("a joined branch comes apart as a whole", async () => {
  const { git, commit, act } = project(); await act("create", "side"); commit("s"); await act("switch", "main"); commit("m"); git("merge", "-q", "--no-ff", "-m", "joined", "side"); const tip = git("rev-parse", "HEAD")
  await act("undo"); assert.equal(git("log", "-1", "--format=%s"), "m"); assert.equal(git("status", "--porcelain"), ""); await act("restore"); assert.equal(git("rev-parse", "HEAD"), tip)
})
test("a branch goes away and comes back with everything it had", async () => {
  const { git, commit, act, state, write, folder } = project({ remote: true })
  await act("create", "side"); const tip = commit("s"); await act("send"); write("x.txt", "x")
  await assert.rejects(act("drop", "side"), problem("dirty")); assert.equal((await state()).branch, "side"); rmSync(path.join(folder, "x.txt"))
  await act("drop", "side"); let now = await state(); assert.equal(now.branch, "main"); assert.ok(!now.branches.some(item => item.name === "side")); assert.ok(!existsSync(path.join(folder, "s.txt")))
  assert.match(git("ls-remote", "origin", "side"), new RegExp(tip), "the copy on the remote stays"); assert.equal(now.undone?.kind, "branch")
  assert.equal(await act("restore"), "side"); now = await state(); assert.equal(git("rev-parse", "side"), tip); assert.equal(now.branches.find(item => item.name === "side")!.remote, true)
  await assert.rejects(act("drop", "main"), problem("trunk")); await assert.rejects(act("drop", "nobody"), problem("gone")); await assert.rejects(act("restore"), problem("gone"))
})
