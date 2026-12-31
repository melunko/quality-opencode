import { after } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { findGit, GitProblem, repository } from "../src/git.ts"

export const place = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "quality-git-")))
after(() => rmSync(place, { recursive: true, force: true, maxRetries: 5 }))
// Nothing of the person's own git setup may change what happens here
writeFileSync(path.join(place, "config"), "[user]\n\tname = Test\n\temail = test@example.test\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n[protocol \"file\"]\n\tallow = always\n")
Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(place, "config"), GIT_CONFIG_NOSYSTEM: "1" })
export const program = (await findGit(place))!

let count = 0
/** A new project with a history of its own; `remote` gives it a stand-in for GitHub. */
export function project(options: { trunk?: string; remote?: boolean } = {}) {
  const folder = path.join(place, `p${++count}`); mkdirSync(folder)
  const git = (...args: string[]) => execFileSync(program, args, { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
  const write = (name: string, text: string) => writeFileSync(path.join(folder, name), text), text = (name: string) => readFileSync(path.join(folder, name), "utf8")
  let clock = 1_790_000_000
  const commit = (subject: string, name = `${subject}.txt`, content = subject) => { write(name, content); git("add", "-A"); const at = `${clock += 3600} +0000`; execFileSync(program, ["commit", "-qm", subject], { cwd: folder, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } }); return git("rev-parse", "HEAD") }
  git("init", "-q", "-b", options.trunk ?? "main"); commit("one"); commit("two")
  if (options.remote) { git("init", "-q", "--bare", `${folder}.git`); git("remote", "add", "origin", `${folder}.git`); git("push", "-qu", "origin", options.trunk ?? "main") }
  const { state, act, look } = repository(program, folder)
  return { folder, git, write, text, commit, state, act, look }
}
/** Somebody else's copy of the same project. */
export function elsewhere(folder: string) {
  const copy = path.join(place, `p${++count}`), git = (...args: string[]) => execFileSync(program, args, { cwd: copy, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  execFileSync(program, ["clone", "-q", `${folder}.git`, copy], { stdio: "ignore" })
  return { git, push: (name: string, content: string) => { writeFileSync(path.join(copy, name), content); git("add", "-A"); git("commit", "-qm", `theirs ${name}`); git("push", "-q") } }
}
export const problem = (name: string) => (error: unknown) => { assert.ok(error instanceof GitProblem, String(error)); assert.equal(error.problem, name, error.message); return true }
