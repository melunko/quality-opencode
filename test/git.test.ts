import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { branchName, findGit, meaning, repository, total } from "../src/git.ts"
import { elsewhere, place, program, project } from "./repo.ts"

test("git is taken from a full path outside the project, never from the project itself", async () => {
  const folder = path.join(place, "planted"), good = path.join(place, "good"), file = process.platform === "win32" ? "git.exe" : "git"
  for (const at of [folder, path.join(folder, "bin"), good]) { mkdirSync(at); writeFileSync(path.join(at, file), "") }
  const PATH = [".", "bin", folder, path.join(folder, "bin"), good].join(path.delimiter)
  assert.equal(await findGit(folder, { PATH }), path.join(good, file))
  assert.equal(await findGit(folder, { PATH: ["", ".", folder].join(path.delimiter) }, process.platform === "win32" ? "win32" : "none"), process.platform === "win32" ? undefined : "/usr/bin/git")
})
test("a name of a branch can be typed like a title", () => {
  for (const [typed, name] of [["Szybsza lista zdjęć", "Szybsza-lista-zdjec"], ["Żółta łódź!", "Zolta-lodz"], ["  -rf / ..x.lock ", "rf/x"], ["a//b..c~1^{}", "a/b.c-1"], ["@{-1}", "1"], ["🙂", "🙂"], ["  ", ""], ["..", ""]]) assert.equal(branchName(typed!), name)
})
test("git's words turn into a reason", () => {
  for (const [text, reason] of [["fatal: Unable to create 'x/.git/index.lock': File exists.", "busy"], ["! [rejected] main -> main (fetch first)", "newer"], ["fatal: Authentication failed for 'https://github.com/a/b'", "login"], ["fatal: unable to access 'https://x/': Could not resolve host: x", "offline"],
    ["error: Your local changes to the following files would be overwritten by merge", "dirty"], ["fatal: cannot lock ref 'refs/heads/a/b': 'refs/heads/a' exists; cannot create", "exists"], ["fatal: 'x' is already used by worktree at 'y'", "elsewhere"], ["remote: Repository not found.", "login"], ["hook said no", "failed"]]) assert.equal(meaning(text!), reason, text)
  assert.deepEqual(total("3\t1\ta.txt\n-\t-\tpicture.png\n"), { files: 2, add: 3, del: 1, names: ["a.txt", "picture.png"] })
})
test("the state tells branches, numbers and what waits", async () => {
  const { git, write, commit, state } = project({ remote: true })
  git("switch", "-qc", "side"); commit("side one"); commit("side two", "two.txt", "a\nb\n"); git("switch", "-q", "main"); git("merge", "-q", "--no-ff", "-m", "joined", "side"); git("branch", "-D", "side")
  git("switch", "-qc", "list"); commit("faster"); write("new ż.txt", "x"); write("one.txt", "changed")
  const now = await state()
  assert.deepEqual([now.branch, now.trunk, now.remote, now.ahead, now.behind, now.tracked, now.more], ["list", "main", "origin", 4, 0, false, false])
  assert.deepEqual(now.changes, { count: 2, names: ["one.txt", "new ż.txt"] })
  assert.deepEqual(now.commits.map(item => item.subject).sort(), ["faster", "joined", "one", "side one", "side two", "two"])
  assert.deepEqual(now.commits.filter(item => item.sent).map(item => item.subject), ["two", "one"])
  const joined = now.commits.find(item => item.subject === "joined")!
  assert.equal(joined.parents.length, 2); assert.deepEqual([joined.files, joined.add, joined.del], [2, 3, 1])
  const { made, tip, ...list } = now.branches.find(item => item.name === "list")!
  assert.deepEqual(list, { name: "list", remote: false, commits: 1, files: 1, add: 1, del: 0 }); assert.ok(made! > 1_700_000_000 && tip)
})
test("git standing on an old commit says on which one", async () => {
  const { git, commit, state } = project(); commit("x"); git("checkout", "-q", "--detach", "HEAD~1")
  const now = await state(), at = now.commits.find(item => item.hash === now.at)
  assert.equal(now.branch, undefined); assert.notEqual(at?.subject, "x"); assert.ok(at)
})
test("the main branch may have any name", async () => {
  for (const trunk of ["master", "produkcja"]) {
    const { git, commit, state } = project({ trunk }); await new Promise(done => setTimeout(done, trunk === "produkcja" ? 1100 : 0)); git("switch", "-qc", "a-branch"); commit("x")
    assert.equal((await state()).trunk, trunk)
  }
  const { git, folder } = project({ trunk: "wydanie", remote: true }); git("push", "-q", "origin", "wydanie:main")
  const { git: copied } = elsewhere(folder); copied("remote", "set-head", "origin", "wydanie"); copied("branch", "-f", "wydanie", "origin/wydanie")
  assert.equal((await repository(program, copied("rev-parse", "--show-toplevel").trim()).state()).trunk, "wydanie", "the remote's own word counts most")
})
test("a long history comes in parts and an old branch in use is still there", async () => {
  const { git, commit, state } = project()
  git("switch", "-qc", "old"); commit("forgotten"); git("switch", "-q", "main")
  const steps = Array.from({ length: 130 }, (_, at) => `commit refs/heads/main\ncommitter T <t@example.test> ${1_791_000_000 + at * 60} +0000\ndata 5\nn${String(at).padStart(4, "0")}\n${at ? "" : `from ${git("rev-parse", "main")}\n`}M 644 inline n.txt\ndata 4\n${String(at).padStart(4, "0")}\n`).join("")
  execFileSync(program, ["fast-import", "--quiet"], { cwd: git("rev-parse", "--show-toplevel"), input: steps }); git("reset", "-q", "--hard"); git("switch", "-q", "old")
  const some = await state(60), all = await state(200)
  assert.equal(some.commits.length, 61); assert.equal(some.more, true); assert.ok(some.commits.some(item => item.subject === "forgotten"))
  assert.equal(all.commits.length, 133); assert.equal(all.more, false)
})
test("of many branches the latest are drawn, and any other on demand", async () => {
  const { git, commit, state } = project()
  for (let at = 0; at < 12; at++) { git("switch", "-qc", `b${at}`, "main"); commit(`w${at}`) }
  git("switch", "-q", "main")
  const now = await state(), asked = await state(60, "b0")
  assert.deepEqual(now.branches.map(item => item.name).sort(), ["b10", "b11", "b8", "b9", "main"]); assert.equal(now.others.length, 8); assert.equal(now.others[0], "b7")
  assert.ok(asked.branches.some(item => item.name === "b0")); assert.ok(!asked.others.includes("b0"))
})
