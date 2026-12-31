import { execFile } from "node:child_process"
import { open, stat } from "node:fs/promises"
import path from "node:path"

export interface Commit { hash: string; parents: string[]; /** Seconds. */ when: number; subject: string; /** The remote has it too. */ sent: boolean; files: number; add: number; del: number; names: string[] }
export interface Branch { name: string; tip: string; /** Seconds; when it was made here. */ made?: number; /** A copy is on the remote. */ remote: boolean; /** What it has beyond the main branch. */ commits: number; files: number; add: number; del: number }
/** Something that was undone and can come back. */
export interface Undone { ref: string; kind: "commit" | "sent" | "branch"; name: string; subject: string; when: number }
export interface State {
  /** The branch in use; none while git stands on a single commit. */
  branch?: string
  /** The commit git stands on, when that is no branch. */
  at?: string
  trunk?: string
  remote?: string
  /** Commits to send and commits to fetch. */
  ahead: number
  behind: number
  /** The branch in use is on the remote. */
  tracked: boolean
  changes: { count: number; names: string[] }
  commits: Commit[]
  /** There are older commits than these. */
  more: boolean
  branches: Branch[]
  /** Names of the branches there was no room for, the latest first. */
  others: string[]
  undone?: Undone
}
/** Why nothing could be shown or done. The window has a sentence for each. */
export type Problem = "noGit" | "noRepo" | "unsafe" | "unfinished" | "dirty" | "detached" | "nothing" | "noRemote" | "newer" | "conflict" | "offline" | "login" | "identity" | "busy" | "exists" | "badName" | "elsewhere" | "gone" | "trunk" | "loose" | "shallow" | "slow" | "failed"
export class GitProblem extends Error { constructor(readonly problem: Problem, detail = "") { super(detail) } }
export type Action = "commit" | "send" | "fetch" | "create" | "switch" | "undo" | "drop" | "restore"

const KEPT = "refs/quality/undone/", WEEK = 7 * 86400
/** How many other branches are drawn beside the main one and the one in use. */
const DRAWN = 4

/**
 * Where git is, with its full path: by its bare name Windows would first run a git.exe that lies in the project.
 * For the same reason places inside the project and relative ones do not count.
 */
export async function findGit(project: string, env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): Promise<string | undefined> {
  const windows = platform === "win32", at = windows ? path.win32 : path.posix, file = windows ? "git.exe" : "git"
  const inside = (folder: string) => { const way = at.relative(at.resolve(project), at.resolve(folder)); return way === "" || !way.startsWith("..") && !at.isAbsolute(way) }
  const usual = windows ? [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && at.join(env.LOCALAPPDATA, "Programs")].filter(Boolean).map(folder => at.join(folder!, "Git", "cmd")) : ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"]
  const listed = (env.PATH ?? env.Path ?? "").split(at.delimiter).map(folder => folder.replace(/^"|"$/g, ""))
  for (const folder of [...listed, ...usual]) if (at.isAbsolute(folder) && !inside(folder) && await stat(at.join(folder, file)).then(found => found.isFile(), () => false)) return at.join(folder, file)
  return undefined
}

/** What git's own words mean. */
export function meaning(text: string): Problem {
  const known: [RegExp, Problem][] = [
    [/not a git repository \(/i, "noRepo"], [/'refs\/heads\/[^']+' exists/i, "exists"], [/dubious ownership/i, "unsafe"], [/index\.lock|cannot lock ref|unable to create .*\.lock/i, "busy"],
    [/tell me who you are|empty ident|auto-detect email/i, "identity"], [/nothing to commit|nothing added to commit/i, "nothing"],
    [/would be overwritten|local changes|please commit|not uptodate|contains modified/i, "dirty"],
    [/non-fast-forward|fetch first|tip of your current branch is behind|stale info/i, "newer"],
    [/authentication failed|could not read (username|password)|permission denied \(|access denied|permission to .* denied|terminal prompts disabled|http basic|repository not found|error: 40[13]/i, "login"],
    [/could not resolve host|unable to access|could not read from remote|connection|timed out|does not appear to be a git repository|unreachable/i, "offline"],
    [/conflict|could not (apply|revert)/i, "conflict"], [/already exists/i, "exists"], [/already (checked out|used by worktree)|checked out at/i, "elsewhere"], [/not a valid (branch|ref)|invalid (branch|reference|refspec)/i, "badName"],
  ]
  return known.find(([pattern]) => pattern.test(text))?.[1] ?? "failed"
}
/** A name git takes, made of whatever was typed. */
export function branchName(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[łŁ]/g, letter => letter === "ł" ? "l" : "L").replace(/[\s~^:?*[\]\\@{}"'<>|;&$`!()%#,\x00-\x1f\x7f]+/g, "-")
    .replace(/\.{2,}/g, ".").replace(/\/{2,}/g, "/").replace(/-{2,}/g, "-").split("/").map(part => part.replace(/^[-.]+|[-.]+$/g, "").replace(/\.lock$/i, "")).filter(Boolean).join("/").slice(0, 80).replace(/[-./]+$/, "")
}
/** Sums up `--numstat`. */
export function total(text: string) {
  const rows = text.split("\n").map(line => line.trim().split("\t")).filter(row => row.length > 2)
  const sum = (column: number) => rows.reduce((all, row) => all + (Number(row[column]) || 0), 0)
  return { files: rows.length, add: sum(0), del: sum(1), names: rows.slice(0, 5).map(row => row.slice(2).join("\t")) }
}
const lines = (text: string) => text.split("\n").filter(Boolean)

/** Git in one folder. Reading takes no locks, so it never gets in the way of an agent that uses git at the same time. */
export function repository(program: string, folder: string) {
  let root = folder
  const run = (args: string[], options: { seconds?: number; quiet?: boolean; write?: boolean } = {}) => new Promise<string>((done, fail) => {
    // Its messages are read, so they have to be English. Nobody can answer a question here; a window of git's own login helper may still open, except for a look in the background.
    const env = { ...process.env, LC_ALL: "C", LANGUAGE: "C", GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", ...(options.write ? {} : { GIT_OPTIONAL_LOCKS: "0" }), ...(options.quiet ? { GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "" } : {}) }
    execFile(program, ["-c", "core.quotepath=false", "-c", "color.ui=false", ...args], { cwd: root, windowsHide: true, maxBuffer: 1 << 27, timeout: (options.seconds ?? 30) * 1000, env }, (error, out, words) => {
      if (!error) return done(out)
      const said = `${words}\n${out}`.trim()
      fail(new GitProblem(error.killed ? /^(push|fetch)$/.test(args[0]!) ? "offline" : "slow" : meaning(said), lines(words.trim() || error.message).slice(-3).join("\n").slice(0, 400)))
    }).stdin?.end()
  })
  const write = (...args: string[]) => run(args, { write: true, seconds: 300 }) // a commit may run the project's own checks first
  const maybe = (...args: string[]) => run(args).then(text => text.trim(), () => "")
  const exists = (...args: string[]) => run(args).then(() => true, () => false)

  const enter = async () => { root = path.resolve((await run(["rev-parse", "--show-toplevel"])).trim() || folder) }
  // Full names everywhere: git's own short ones change when a tag is called like a branch.
  const current = async () => (await maybe("symbolic-ref", "-q", "HEAD")).replace(/^refs\/heads\//, "") || undefined
  const clean = async () => { if (await maybe("status", "--porcelain")) throw new GitProblem("dirty") }
  /** A merge or a rebase somebody began: a commit now would take half of it in. */
  const settled = async () => {
    const files = lines(await run(["rev-parse", ...["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "BISECT_LOG"].flatMap(name => ["--git-path", name])]))
    for (const file of files) if (await stat(path.resolve(root, file)).then(() => true, () => false)) throw new GitProblem("unfinished")
    if (await maybe("ls-files", "-u")) throw new GitProblem("unfinished") // a clash without a merge, for example from a stash; a commit would keep its markers
  }
  async function remoteOf(branch?: string) {
    const all = lines(await maybe("remote")), own = branch ? await maybe("config", `branch.${branch}.remote`) : ""
    return all.includes(own) ? own : all.includes("origin") ? "origin" : all[0]
  }
  /** When a branch was made: the first line of its log. A clone or an old branch may have none. */
  async function made(branch: string) {
    try {
      const file = await open(path.resolve(root, (await run(["rev-parse", "--git-path", `logs/refs/heads/${branch}`])).trim()))
      try { const first = (await file.read(Buffer.alloc(1024), 0, 1024, 0)).buffer.toString("utf8").split("\n")[0]!; return Number(/> (\d+) [+-]\d{4}/.exec(first)?.[1]) || undefined } finally { await file.close() }
    } catch { return undefined }
  }
  /** The main branch: what the remote calls so, else a usual name, else the oldest one. */
  async function trunkOf(names: string[], remote?: string) {
    if (names.length < 2) return names[0]
    const known = [remote ? (await maybe("symbolic-ref", "-q", `refs/remotes/${remote}/HEAD`)).slice(`refs/remotes/${remote}/`.length) : "", "main", "master", await maybe("config", "init.defaultBranch"), "trunk", "develop"]
    const usual = known.find(name => name && names.includes(name))
    if (usual) return usual
    const ages = await Promise.all(names.slice(0, 50).map(async name => ({ name, at: await made(name) ?? Infinity })))
    return ages.sort((a, b) => a.at - b.at)[0]!.name
  }
  const heads = async () => lines(await run(["for-each-ref", "refs/heads", "--sort=-committerdate", "--format=%(refname:lstrip=2)%09%(objectname)%09%(upstream)%09%(upstream:track)"])).map(line => { const [name, tip, upstream, track] = line.split("\t"); return { name: name!, tip: tip!, upstream: !!upstream && !/gone/.test(track ?? "") } })
  /** No remote branch has it, so nobody else can have built on it. */
  const unsent = async (commit: string) => !!await maybe("rev-list", "-1", commit, "--not", "--remotes")

  /** @param count how many commits; @param wanted a branch to draw although there are more recent ones. */
  async function state(count = 60, wanted?: string): Promise<State> {
    await enter()
    const [status, branches, head] = await Promise.all([run(["status", "--porcelain=v2", "-z", "--no-renames", "--untracked-files=all"]), heads(), current()])
    const files = status.split("\0").filter(line => /^[12?u] /.test(line)).map(line => line[0] === "?" ? line.slice(2) : line.split(" ").slice(line[0] === "u" ? 10 : 8).join(" "))
    const here = branches.find(item => item.name === head), remote = await remoteOf(head), changes = { count: files.length, names: files.slice(0, 40) }
    const born = await exists("rev-parse", "-q", "--verify", "HEAD")
    if (!born) return { ...(head ? { branch: head, trunk: head } : {}), ...(remote ? { remote } : {}), ahead: 0, behind: 0, tracked: false, changes, commits: [], more: false, branches: [], others: [], ...await latest() }
    const trunk = await trunkOf(branches.map(item => item.name), remote)
    const rest = branches.filter(item => item.name !== head && item.name !== trunk), drawn = [...rest.filter(item => item.name === wanted), ...rest.filter(item => item.name !== wanted)].slice(0, DRAWN)
    const base = trunk ? `refs/heads/${trunk}` : "HEAD", main = [...new Set([base, "HEAD"])], beside = drawn.map(item => `refs/heads/${item.name}`)
    // The main branch, the one in use and the others are read one by one, or a busy one would leave no room for the rest.
    const log = (limit: number, ...what: string[]) => run(["log", `-${limit}`, "--date-order", "--no-renames", "--diff-merges=first-parent", "--numstat", "--format=%x01%H%x09%P%x09%ct%x09%s", ...what, "--"])
    const [first, own, other, waiting, counts] = await Promise.all([
      log(count + 1, base), head !== trunk ? log(count, "HEAD", "--not", base) : "", beside.length ? log(count, ...beside, "--not", ...main) : "",
      maybe("rev-list", "--max-count=2000", ...main, ...beside, "--not", "--remotes"),
      here?.upstream ? maybe("rev-list", "--left-right", "--count", "HEAD...@{upstream}") : maybe("rev-list", "--count", "HEAD", "--not", "--remotes"),
    ])
    const fresh = new Set(waiting.split("\n")), read = (text: string) => text.split("\x01").slice(1).map((block): Commit => {
      const [title, ...numbers] = block.split("\n"), [hash, parents, when, ...subject] = title!.split("\t")
      return { hash: hash!, parents: parents ? parents.split(" ") : [], when: Number(when), subject: subject.join("\t").slice(0, 300), sent: !fresh.has(hash!), ...total(numbers.join("\n")) }
    })
    const mine = read(first), commits = [...mine.slice(0, count), ...read(own), ...read(other)].sort((a, b) => b.when - a.when), [ahead, behind] = counts.split(/\s+/).map(Number)
    const shown = branches.filter(item => item === here || item.name === trunk || drawn.includes(item))
    return {
      ...(head ? { branch: head } : { at: await maybe("rev-parse", "HEAD") }), ...(trunk ? { trunk } : {}), ...(remote ? { remote } : {}), ahead: ahead || 0, behind: behind || 0, tracked: !!here?.upstream, changes, commits, more: mine.length > count,
      branches: await Promise.all(shown.map(async ({ name, tip, upstream }) => {
        const beyond = trunk && name !== trunk ? await Promise.all([maybe("rev-list", "--count", `refs/heads/${trunk}..refs/heads/${name}`), maybe("diff", "--no-renames", "--numstat", `refs/heads/${trunk}...refs/heads/${name}`)]) : ["0", ""]
        const { names: _, ...sum } = total(beyond[1]!), at = await made(name)
        return { name, tip, ...(at ? { made: at } : {}), remote: upstream, commits: Number(beyond[0]) || 0, ...sum }
      })),
      others: rest.filter(item => !drawn.includes(item)).map(item => item.name), ...await latest(),
    }
  }

  // Whatever is undone keeps a hidden name, so git never throws it away: refs/quality/undone/<time>/<kind>/<branch>.
  const keep = (kind: Undone["kind"], branch: string, commit: string) => write("update-ref", `${KEPT}${Date.now()}/${kind}/${branch}`, commit)
  async function latest(): Promise<{ undone?: Undone }> {
    const [ref, subject] = (await maybe("for-each-ref", KEPT, "--sort=-refname", "--count=1", "--format=%(refname)%09%(subject)")).split("\t")
    const [, time, kind, name] = /^refs\/quality\/undone\/(\d+)\/(commit|sent|branch)\/(.+)$/.exec(ref ?? "") ?? []
    const when = Math.floor(Number(time) / 1000)
    return name && Date.now() / 1000 - when < WEEK ? { undone: { ref: ref!, kind: kind as Undone["kind"], name, subject: subject ?? "", when } } : {}
  }
  /** Makes a branch; a taken name gets a number. */
  async function branchAt(name: string, commit: string) {
    let free = name
    for (let number = 2; await exists("show-ref", "--verify", "-q", `refs/heads/${free}`); number++) free = `${name}-${number}`
    await write("branch", "--no-track", free, commit)
    const remote = await remoteOf()
    if (free === name && remote && await exists("show-ref", "--verify", "-q", `refs/remotes/${remote}/${name}`)) await write("branch", `--set-upstream-to=${remote}/${name}`, name)
    return free
  }

  /** Asks the remote what is new. In the background nothing may pop up, and a failure is no news. */
  async function look() {
    await enter()
    const remote = await remoteOf(await current())
    if (remote) await run(["fetch", "--no-auto-gc", remote], { quiet: true, write: true, seconds: 30 })
  }
  const actions: Record<Action, (name: string) => Promise<string | void>> = {
    async commit(message) {
      if (!message.trim()) throw new GitProblem("nothing")
      if (!await current()) throw new GitProblem("detached")
      await write("add", "-A")
      await write("commit", "-m", message.trim())
    },
    async send() {
      const branch = await current(), remote = await remoteOf(branch)
      if (!branch) throw new GitProblem("detached")
      if (!remote) throw new GitProblem("noRemote")
      // Always to the branch of the same name: one made from origin/main follows main, and must not end up in it. Who sends to a copy of their own has set that up.
      const own = await maybe("config", `branch.${branch}.pushRemote`) || await maybe("config", "remote.pushDefault"), to = lines(await maybe("remote")).includes(own) ? own : remote
      await write("push", "--no-force", ...(to === remote || !await exists("rev-parse", "-q", "--verify", "@{upstream}") ? ["-u"] : []), to, `refs/heads/${branch}:refs/heads/${branch}`)
    },
    async fetch() {
      const branch = await current(), remote = await remoteOf(branch)
      if (!branch) throw new GitProblem("detached")
      if (!remote) throw new GitProblem("noRemote")
      await write("fetch", "--no-auto-gc", remote)
      if (await exists("merge-base", "--is-ancestor", "HEAD", "@{upstream}")) return void await write("merge", "--no-autostash", "--ff-only", "@{upstream}")
      await clean() // so that a merge that does not work out can be taken back completely
      try { await write("merge", "--no-autostash", "--no-edit", "@{upstream}") }
      catch (error) { if (await exists("rev-parse", "-q", "--verify", "MERGE_HEAD")) { await write("merge", "--abort"); throw new GitProblem("conflict") } throw error }
    },
    async create(typed) {
      const name = branchName(typed)
      if (!name) throw new GitProblem("badName")
      await write("switch", "--no-track", "-c", name)
      return name
    },
    async switch(name) {
      await clean()
      if (!await current() && await maybe("rev-list", "-1", "HEAD", "--not", "--branches", "--remotes", "--tags")) throw new GitProblem("loose") // nothing would lead back to it
      await write("switch", "--no-guess", name)
    },
    async undo() {
      const branch = await current()
      if (!branch) throw new GitProblem("detached")
      const [tip, ...parents] = (await run(["rev-list", "--parents", "-1", "HEAD"])).trim().split(" ")
      if (!parents.length && await maybe("rev-parse", "--is-shallow-repository") === "true") throw new GitProblem("shallow") // only looks like the first one: its opposite would delete every file
      if (!await unsent("HEAD")) { // others may have it, so it stays and gets its opposite
        await clean()
        await keep("sent", branch, tip!)
        try { await write("revert", "--no-edit", ...(parents.length > 1 ? ["-m", "1"] : []), "HEAD") }
        catch (error) { if (await exists("rev-parse", "-q", "--verify", "REVERT_HEAD")) await write("revert", "--abort"); throw error }
      } else if (parents.length > 1) { await clean(); await keep("commit", branch, tip!); await write("reset", "--keep", "HEAD^1") }
      else { await keep("commit", branch, tip!); await (parents.length ? write("reset", "--soft", "HEAD^") : write("update-ref", "-d", "HEAD")) }
    },
    async drop(name) {
      const trunk = await trunkOf((await heads()).map(item => item.name), await remoteOf(await current()))
      if (name === trunk || !trunk) throw new GitProblem("trunk")
      const tip = await maybe("rev-parse", "-q", "--verify", `refs/heads/${name}`)
      if (!tip) throw new GitProblem("gone")
      if (await current() === name) { await clean(); await write("switch", "--no-guess", trunk) }
      await keep("branch", name, tip)
      await write("branch", "-D", "--", name)
    },
    async restore() {
      const { undone } = await latest()
      if (!undone) throw new GitProblem("gone")
      const { ref, kind, name } = undone, kept = (await run(["rev-parse", ref])).trim(), [, ...parents] = (await run(["rev-list", "--parents", "-1", kept])).trim().split(" ")
      const head = await maybe("rev-parse", "-q", "--verify", "HEAD"), same = await current() === name
      let made: string | undefined
      if (kind === "commit" && same && head === (parents[0] ?? "")) { // nothing happened since
        if (parents.length > 1) { await clean(); await write("reset", "--keep", kept) } else await write("reset", "--soft", kept)
      } else if (kind === "sent" && same && await maybe("rev-parse", "-q", "--verify", "HEAD^1") === kept && await unsent("HEAD")) { await clean(); await write("reset", "--keep", kept) }
      else made = await branchAt(name, kept)
      await write("update-ref", "-d", ref)
      return made
    },
  }
  let line: Promise<unknown> = Promise.resolve()
  /** One after another, never two at once. The answer is the name of a branch that was made. */
  function act(action: Action, name = "") {
    const work = line.then(async () => {
      await enter()
      if (action === "switch" || action === "drop") if (!name || name.startsWith("-")) throw new GitProblem("badName")
      if (action !== "send") await settled()
      return await actions[action](name) ?? undefined
    })
    line = work.catch(() => {})
    return work
  }
  return { state, act, look }
}
