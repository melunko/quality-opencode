import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { repository } from "../src/git.ts"
import { elsewhere, place, problem, program, project } from "./repo.ts"

test("a project without commits gets its first one", async () => {
  const folder = path.join(place, "empty"); mkdirSync(folder); execFileSync(program, ["init", "-q"], { cwd: folder }); writeFileSync(path.join(folder, "a.txt"), "a")
  const { state, act } = repository(program, folder)
  assert.deepEqual(await state(), { branch: "main", trunk: "main", ahead: 0, behind: 0, tracked: false, changes: { count: 1, names: ["a.txt"] }, commits: [], more: false, branches: [], others: [] })
  await act("commit", "# first"); assert.equal((await state()).commits[0]!.subject, "# first")
  await act("undo"); const undone = await state(); assert.equal(undone.commits.length, 0); assert.equal(undone.changes.count, 1)
  await act("restore"); assert.equal((await state()).commits[0]!.subject, "# first"); assert.equal((await state()).changes.count, 0)
})
test("a folder without git and an unfinished merge are named", async () => {
  const bare = mkdtempSync(path.join(os.tmpdir(), "quality-none-"))
  try { await assert.rejects(repository(program, bare).state(), problem("noRepo")) } finally { rmSync(bare, { recursive: true }) }
  const { git, commit, act, text } = project()
  git("switch", "-qc", "side"); commit("theirs", "one.txt", "theirs"); git("switch", "-q", "main"); commit("ours", "one.txt", "ours"); assert.throws(() => git("merge", "side"))
  const before = text("one.txt")
  for (const action of ["commit", "undo", "switch", "drop", "fetch", "create"] as const) await assert.rejects(act(action, "side"), problem("unfinished"))
  assert.equal(text("one.txt"), before)
})
test("sending works for a new branch, says why it did not, and never overwrites", async () => {
  const { git, commit, act, state, folder } = project({ remote: true })
  await act("create", "Nowa lista"); commit("mine"); await act("send")
  let now = await state(); assert.deepEqual([now.branch, now.ahead, now.tracked], ["Nowa-lista", 0, true]); assert.ok(now.commits.every(item => item.sent))
  await act("switch", "main"); commit("ours", "x.txt"); const other = elsewhere(folder); other.push("y.txt", "y")
  await assert.rejects(act("send"), problem("newer")); assert.match(git("ls-remote", "origin", "main"), new RegExp(other.git("rev-parse", "HEAD").trim()), "their commit is still there")
  git("remote", "set-url", "origin", path.join(place, "nowhere.git")); await assert.rejects(act("send"), problem("offline"))
  await assert.rejects(project().act("send"), problem("noRemote"))
})
test("fetching takes new commits, joins both sides, and leaves everything alone when they clash", async () => {
  const { git, commit, act, state, look, folder, text, write } = project({ remote: true }), other = elsewhere(folder)
  other.push("a.txt", "a"); await look(); assert.equal((await state()).behind, 1)
  write("draft.txt", "mine"); await act("fetch"); assert.equal(text("a.txt"), "a"); assert.equal(text("draft.txt"), "mine", "what is not committed stays")
  other.push("b.txt", "b"); await act("commit", "draft"); await act("fetch"); assert.equal(text("b.txt"), "b"); assert.equal((await state()).behind, 0)
  other.git("pull", "-q"); other.push("one.txt", "theirs"); const mine = commit("ours", "one.txt", "ours"); write("late.txt", "x"); await assert.rejects(act("fetch"), problem("dirty")); await act("commit", "late"); void mine
  const head = git("rev-parse", "HEAD"); await assert.rejects(act("fetch"), problem("conflict"))
  assert.equal(git("rev-parse", "HEAD"), head); assert.equal(text("one.txt"), "ours"); assert.equal(git("status", "--porcelain"), "")
})
test("switching stops before changes that are not committed", async () => {
  const { act, write, text, state } = project()
  await act("create", "side"); await assert.rejects(act("create", "side"), problem("exists")); await assert.rejects(act("create", " .. "), problem("badName"))
  write("one.txt", "changed"); await assert.rejects(act("switch", "main"), problem("dirty")); assert.equal(text("one.txt"), "changed"); assert.equal((await state()).branch, "side")
  await assert.rejects(act("switch", "--detach"), problem("badName"))
})
test("a branch that follows main is sent under its own name", async () => {
  const { git, commit, act } = project({ remote: true }), main = git("rev-parse", "HEAD")
  git("switch", "-qc", "feature", "--track", "origin/main"); const mine = commit("mine"); await act("send")
  assert.match(git("ls-remote", "origin", "refs/heads/main"), new RegExp(main)); assert.match(git("ls-remote", "origin", "refs/heads/feature"), new RegExp(mine))
  const { git: other, commit: more, act: fork, folder } = project({ remote: true }), before = other("rev-parse", "HEAD")
  other("init", "-q", "--bare", `${folder}-fork.git`); other("remote", "add", "fork", `${folder}-fork.git`); other("config", "remote.pushDefault", "fork"); const sent = more("ours"); await fork("send")
  assert.match(other("ls-remote", "origin", "main"), new RegExp(before)); assert.match(other("ls-remote", "fork", "main"), new RegExp(sent)); assert.equal(other("config", "branch.main.remote"), "origin")
})
test("a clash from a stash is never committed with its markers", async () => {
  const { git, commit, act, write } = project()
  write("one.txt", "mine"); git("stash", "-q"); commit("theirs", "one.txt", "theirs"); assert.throws(() => git("stash", "pop")); const head = git("rev-parse", "HEAD")
  await assert.rejects(act("commit", "all"), problem("unfinished")); assert.equal(git("rev-parse", "HEAD"), head)
})
test("commits that belong to no branch are not left behind", async () => {
  const { git, commit, act, state } = project()
  git("switch", "-q", "--detach"); await act("switch", "main"); git("switch", "-q", "--detach"); const loose = commit("loose")
  await assert.rejects(act("switch", "main"), problem("loose")); await act("create", "saved"); await act("switch", "main"); assert.equal(git("rev-parse", "saved"), loose); assert.equal((await state()).branch, "main")
})
test("a copy with half a history does not undo its oldest commit", async () => {
  const { folder } = project({ remote: true }), copy = path.join(place, "shallow")
  execFileSync(program, ["clone", "-q", "--depth", "1", pathToFileURL(`${folder}.git`).href, copy], { stdio: "ignore" })
  await assert.rejects(repository(program, copy).act("undo"), problem("shallow"))
})
test("a tag called like a branch confuses nobody", async () => {
  const { git, commit, act, state } = project({ remote: true })
  git("branch", "v1"); git("tag", "v1"); git("tag", "main"); await act("switch", "v1"); const mine = commit("mine"); let now = await state()
  assert.deepEqual([now.branch, now.trunk, now.branches.map(item => item.name).sort()], ["v1", "main", ["main", "v1"]])
  await act("send"); now = await state(); assert.deepEqual([now.ahead, now.tracked], [0, true]); assert.match(git("ls-remote", "origin", "refs/heads/v1"), new RegExp(mine))
})
